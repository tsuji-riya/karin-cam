// 手の検出結果を、腕・手・指のボーンの回転に変換する。
// 座標系はVRM 1.0のTポーズ: +X=アバターの左、+Y=上、+Z=カメラ側。
import { Matrix4, Quaternion, Vector3 } from 'three';

const FINGERS = { Thumb: 1, Index: 5, Middle: 9, Ring: 13, Little: 17 };
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const FORWARD = new Vector3(0, 0, 1);

// along: 指先方向、toIndex: 小指から人差し指への方向
function basis(along, toIndex) {
  const x = along.clone().normalize();
  const z = toIndex.clone().addScaledVector(x, -toIndex.dot(x)).normalize();
  return new Matrix4().makeBasis(x, z.clone().cross(x), z);
}

function orientation(side, along, toIndex) {
  const rest = basis(new Vector3(side, 0, 0), FORWARD);
  return new Quaternion().setFromRotationMatrix(basis(along, toIndex).multiply(rest.transpose()));
}

// カメラを原点とした手首の位置（m、+Y上、+Z手前）。
// 実寸のランドマークが画面上で何ピクセルに映るかから、距離を逆算する。
export function wristPosition(landmarks, world, width, height, fov, faceDepth) {
  const focal = height / 2 / Math.tan((fov * Math.PI) / 360);
  const mean = (list, axis) => list.reduce((sum, p) => sum + p[axis], 0) / list.length;
  const [cx, cy, wx, wy, wz] = [
    mean(landmarks, 'x'), mean(landmarks, 'y'), mean(world, 'x'), mean(world, 'y'), mean(world, 'z'),
  ];
  let dot = 0;
  let norm = 0;
  world.forEach((w, i) => {
    dot += (landmarks[i].x - cx) * width * (w.x - wx) + (landmarks[i].y - cy) * height * (w.y - wy);
    norm += (w.x - wx) ** 2 + (w.y - wy) ** 2;
  });
  const estimated = (focal * norm) / Math.max(dot, 1e-9) + world[0].z - wz;
  // 手の大きさには個人差があるので、腕の届く範囲で、顔にめり込まない距離に収める。
  const depth = clamp(estimated, faceDepth - 0.5, faceDepth - 0.16);
  return [
    ((landmarks[0].x - 0.5) * width * depth) / focal,
    ((0.5 - landmarks[0].y) * height * depth) / focal,
    -depth,
  ];
}

// 肩から手首の目標位置へ届く、上腕と前腕の方向を求める。
export function armDirections(side, shoulder, target, upperLength, lowerLength, handDirection) {
  const toTarget = target.clone().sub(shoulder);
  const reach = upperLength + lowerLength;
  const distance = Math.min(reach * 0.999, Math.max(Math.abs(upperLength - lowerLength) + reach * 0.05, toTarget.length()));
  toTarget.normalize();
  const elbowOut = new Vector3(side * 0.4, -1, -0.3).normalize();
  // 前腕は手とほぼ同じ向きなので、手首から手と逆方向へ伸ばした先を肘の手がかりにする。
  if (handDirection) {
    elbowOut.add(target.clone().addScaledVector(handDirection, -lowerLength).sub(shoulder).normalize());
  }
  elbowOut.addScaledVector(toTarget, -elbowOut.dot(toTarget)).normalize();
  const cos = (upperLength ** 2 + distance ** 2 - lowerLength ** 2) / (2 * upperLength * distance);
  const upper = toTarget.clone().multiplyScalar(cos).addScaledVector(elbowOut, Math.sqrt(Math.max(0, 1 - cos ** 2)));
  const lower = toTarget.multiplyScalar(distance).addScaledVector(upper, -upperLength).normalize();
  return { upper, lower };
}

// side: 左手=1、右手=-1。戻り値はボーン名（left/rightを除く）ごとのローカル回転。
// arm.thumb: Tポーズでの親指の3つの骨の向き（付け根から順）。
export function handPose(side, landmarks, arm) {
  const points = landmarks.map((p) => new Vector3(p.x, -p.y, -p.z));
  const between = (from, to) => points[to].clone().sub(points[from]);
  const toIndex = between(17, 5);
  const hand = orientation(side, between(0, 9), toIndex);

  const { upper, lower } = armDirections(side, arm.shoulder, arm.target, arm.upperLength, arm.lowerLength, between(0, 9).normalize());
  const rest = new Vector3(side, 0, 0);
  const upperArm = new Quaternion().setFromUnitVectors(rest, upper);
  // 手首だけがねじれて見えないよう、ひねりの半分を前腕に分ける。
  const lowerArm = new Quaternion().setFromUnitVectors(rest, lower).slerp(orientation(side, lower, toIndex), 0.5);

  const pose = {
    UpperArm: upperArm,
    LowerArm: upperArm.clone().invert().multiply(lowerArm),
    Hand: lowerArm.clone().invert().multiply(hand),
  };
  const toLocal = hand.clone().invert();
  const local = (from, to) => between(from, to).normalize().applyQuaternion(toLocal);
  const bend = (a, b, c) => Math.min(between(a, b).angleTo(between(b, c)), 1.7);
  const rotate = (x, y, z, angle) => new Quaternion().setFromAxisAngle(new Vector3(x, y, z), angle);
  for (const [finger, start] of Object.entries(FINGERS)) {
    if (finger === 'Thumb') {
      // 親指は曲がる軸がモデルごとに違うので、各関節を実際の向きに直接合わせる。
      const parent = new Quaternion();
      ['Metacarpal', 'Proximal', 'Distal'].forEach((joint, i) => {
        const direction = local(start + i, start + i + 1).applyQuaternion(parent.clone().invert());
        const rotation = new Quaternion().setFromUnitVectors(arm.thumb[i], direction);
        pose[`Thumb${joint}`] = rotation;
        parent.multiply(rotation);
      });
      continue;
    }
    const direction = local(start, start + 1);
    const curl = clamp(Math.atan2(-direction.y, side * direction.x), -0.4, 1.7);
    const spread = clamp(Math.asin(clamp(direction.z, -1, 1)), -0.35, 0.35);
    pose[`${finger}Proximal`] = rotate(0, 0, -side, curl).multiply(rotate(0, -side, 0, spread));
    pose[`${finger}Intermediate`] = rotate(0, 0, -side, bend(start, start + 1, start + 2));
    pose[`${finger}Distal`] = rotate(0, 0, -side, bend(start + 1, start + 2, start + 3));
  }
  return pose;
}
