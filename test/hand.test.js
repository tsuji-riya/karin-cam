import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Vector3 } from 'three';
import { armDirections, handPose, wristPosition } from '../src/hand.js';

for (const side of [1, -1]) {
  test(`腕が目標位置に届き、肘は下を向く (${side})`, () => {
    const shoulder = new Vector3(side * 0.1, 1.2, 0);
    const target = new Vector3(side * 0.2, 1.4, 0.2);
    const { upper, lower } = armDirections(side, shoulder, target, 0.2, 0.2);
    const wrist = shoulder.clone().addScaledVector(upper, 0.2).addScaledVector(lower, 0.2);
    assert.ok(wrist.distanceTo(target) < 1e-6);
    assert.ok(upper.y < lower.y);
  });

  test(`Tポーズの伸ばした手なら、手と指は回転しない (${side})`, () => {
    // MediaPipeの座標系（Y下向き、Z奥向き）で、手のひらを下にして横へ伸ばした手
    const landmarks = Array.from({ length: 21 }, (_, i) => {
      if (i === 0) return { x: 0, y: 0, z: 0 };
      const finger = Math.floor((i - 1) / 4);
      const distance = 0.08 + 0.03 * ((i - 1) % 4);
      const spread = (2 - finger) * 0.2;
      return { x: side * distance, y: 0, z: -distance * spread };
    });
    const thumb = [[1, -0.3, 1], [1, -0.3, 0.6], [1, -0.2, 0.8]].map(([x, y, z]) => new Vector3(side * x, y, z).normalize());
    const pose = handPose(side, landmarks, {
      shoulder: new Vector3(), target: new Vector3(side, 0, 0), upperLength: 0.2, lowerLength: 0.2,
      thumb,
    });
    // 斜めに生えた親指でも、各関節をたどると実際の親指の向きになる
    const turn = pose.ThumbMetacarpal.clone().multiply(pose.ThumbProximal).multiply(pose.ThumbDistal);
    const actual = new Vector3(landmarks[4].x - landmarks[3].x, 0, landmarks[3].z - landmarks[4].z).normalize();
    assert.ok(thumb[2].clone().applyQuaternion(turn).distanceTo(actual) < 1e-6);
    assert.ok(Math.abs(pose.MiddleProximal.w) > 0.9999);
    const world = pose.UpperArm.clone().multiply(pose.LowerArm).multiply(pose.Hand);
    assert.ok(Math.abs(world.w) > 0.9999);
  });
}

test('画面上の大きさから手首の位置を復元する', () => {
  const world = Array.from({ length: 21 }, (_, i) => ({ x: (i % 5) * 0.02, y: Math.floor(i / 5) * 0.03, z: 0 }));
  const wrist = { x: 0.1, y: -0.05, depth: 0.5 };
  const [width, height, fov] = [960, 540, 43];
  const focal = height / 2 / Math.tan((fov * Math.PI) / 360);
  const landmarks = world.map((p) => ({
    x: 0.5 + ((wrist.x + p.x) * focal) / wrist.depth / width,
    y: 0.5 + ((-wrist.y + p.y) * focal) / wrist.depth / height,
  }));
  const result = wristPosition(landmarks, world, width, height, fov, 0.8);
  [wrist.x, wrist.y, -wrist.depth].forEach((value, i) => assert.ok(Math.abs(result[i] - value) < 1e-6));
});
