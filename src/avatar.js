import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { VRMLoaderPlugin, VRMUtils } from '@pixiv/three-vrm';
import { BACKGROUNDS, backgroundAt } from './backgrounds.js';
import { Ear } from './ear.js';
import { expressions, facePosition, headAngles } from './face.js';
import { OneEuro } from './filter.js';
import { handPose, wristPosition } from './hand.js';
import { Voice } from './voice.js';

const FOV = 43; // 一般的なノートPC内蔵カメラの縦画角（度）
const HUMAN_ARM = 0.56; // 肩から手首までの平均（m）。アバターとの縮尺合わせに使う
const SMOOTHING = 0.04; // 秒。検出結果の間を埋める
const AWAY_AFTER = 3000; // ms。顔がこの時間見つからなければ離席とみなし、アバターを消す
const FADE = 0.8; // 秒。離席・復帰時に消える／現れるまでの時間
const VOICE_MOUTH = 0.5; // 声だけで開く口の上限。これより大きい開きは顔の検出で決まる
const HAND_HOLD = 300; // ms。一瞬の検出漏れで腕を下ろさない
const HEAD_SHARE = { head: 0.65, neck: 0.35 };
const SIDES = { left: 1, right: -1 };
const REST = new THREE.Quaternion();
const FINGER_BONES = [
  'ThumbMetacarpal', 'ThumbProximal', 'ThumbDistal',
  ...['Index', 'Middle', 'Ring', 'Little'].flatMap((f) => [`${f}Proximal`, `${f}Intermediate`, `${f}Distal`]),
];

// 検出中に届いた画像は捨て、常に新しい画像を検出する。
function startDetector(name, onResult) {
  const worker = new Worker('detector.js', { name });
  let busy = false;
  return new Promise((resolve, reject) => {
    worker.onerror = (event) => reject(new Error(`${name}: ${event.message}`));
    worker.onmessage = ({ data }) => {
      if (data.failed) return reject(new Error(`${name}: ${data.failed}`));
      if (data === 'ready') {
        return resolve((image) => {
          if (busy) return;
          busy = true;
          worker.postMessage(image);
        });
      }
      busy = false;
      if (data.result) onResult(data.result, data.width, data.height);
    };
  });
}

// 左右の判定。両手が同じ側と判定されたら、確信度の低い方を反対側とみなす。
function assignSides({ handedness }) {
  const found = {};
  handedness
    .map(([h], index) => ({ index, side: h.categoryName.toLowerCase(), score: h.score }))
    .sort((a, b) => b.score - a.score)
    .forEach(({ index, side }) => (found[side in found ? (side === 'left' ? 'right' : 'left') : side] = index));
  return found;
}

// ポップアップで選んだ背景。通話中の変更も、「自動」での時間帯の変化も反映する。
async function loadBackdrop() {
  const backdrop = new OffscreenCanvas(1280, 720);
  let choice;
  let shown;
  const paint = () => {
    const id = backgroundAt(choice, new Date().getHours());
    if (id !== shown) BACKGROUNDS[(shown = id)].draw(backdrop.getContext('2d'));
  };
  chrome.storage.onChanged.addListener(({ background }) => {
    if (!background) return;
    choice = background.newValue;
    paint();
  });
  choice = (await chrome.storage.local.get('background')).background;
  paint();
  setInterval(paint, 60_000);
  return backdrop;
}

async function load() {
  const canvas = new OffscreenCanvas(1280, 720);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setSize(1280, 720, false);
  const readback = new OffscreenCanvas(1280, 720).getContext('2d', { willReadFrequently: true });

  const loader = new GLTFLoader();
  loader.register((parser) => new VRMLoaderPlugin(parser));
  const [backdrop, gltf, detectFace, detectHands] = await Promise.all([
    loadBackdrop(),
    loader.loadAsync('avatar.vrm'),
    startDetector('face', onFace),
    startDetector('hand', onHands),
  ]);

  const { vrm } = gltf.userData;
  VRMUtils.rotateVRM0(vrm);
  vrm.scene.traverse((object) => (object.frustumCulled = false));

  // VRM 0.xはモデルが後ろ向きなので、X軸とZ軸の回転が逆になる。
  const sign = vrm.meta.metaVersion === '0' ? -1 : 1;
  const toModel = (q) => new THREE.Quaternion(q.x * sign, q.y, q.z * sign, q.w);
  const bone = (name) => vrm.humanoid.getNormalizedBoneNode(name);

  const scene = new THREE.Scene();
  const light = new THREE.DirectionalLight('#ffffff', Math.PI);
  light.position.set(0.5, 1, 2);
  scene.add(vrm.scene, light);
  // 実際のカメラと同じ位置（原点）と画角で映す。
  const camera = new THREE.PerspectiveCamera(FOV, 1280 / 720, 0.05, 20);

  vrm.update(0);
  vrm.scene.updateMatrixWorld(true);
  const positionOf = (name) => bone(name).getWorldPosition(new THREE.Vector3());
  const eyes = positionOf('head').add(
    vrm.lookAt ? vrm.lookAt.offsetFromHeadBone.clone().multiply(new THREE.Vector3(sign, 1, sign)) : new THREE.Vector3(0, 0.06, 0),
  );
  const thumbDirections = (name, side) => {
    const joints = ['Metacarpal', 'Proximal', 'Distal'].map((j) => vrm.humanoid.getRawBoneNode(`${name}Thumb${j}`));
    const points = [...joints, joints[2]?.children[0]].map((node) => node?.getWorldPosition(new THREE.Vector3()));
    const fallback = new THREE.Vector3(side, 0, 1).normalize();
    return joints.map((_, i) => (points[i] && points[i + 1] ? points[i + 1].clone().sub(points[i]).normalize() : fallback));
  };
  const arms = Object.entries(SIDES).map(([name, side]) => {
    const [shoulder, elbow, wrist] = ['UpperArm', 'LowerArm', 'Hand'].map((part) => positionOf(name + part));
    const armsDown = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, -side), 1.25);
    bone(`${name}UpperArm`).quaternion.copy(toModel(armsDown));
    return {
      name, side, shoulder,
      rest: { UpperArm: armsDown },
      upperLength: shoulder.distanceTo(elbow),
      lowerLength: elbow.distanceTo(wrist),
      thumb: thumbDirections(name, side),
      bones: ['UpperArm', 'LowerArm', 'Hand', ...FINGER_BONES].filter((part) => bone(name + part)),
      filter: new OneEuro(),
      seenAt: -Infinity,
    };
  });
  const scale = (arms[0].upperLength + arms[0].lowerLength) / HUMAN_ARM;

  // カリンの耳。[根元, 先]の骨。ほかのモデルになければ何もしない。
  const ears = ['Ear_L', 'Ear_R']
    .map((name) => ({ motion: new Ear(), joints: [name, `${name}001`].map((n) => vrm.scene.getObjectByName(n)).filter(Boolean) }));
  const earTurn = new THREE.Quaternion();

  const pose = { pitch: 0, yaw: 0, roll: 0 };
  let target = {};
  let face = [0, 0, -0.75]; // カメラを原点とした顔の位置（m）
  const faceFilter = new OneEuro();
  let faceSeenAt = performance.now();
  let opacity = 0;
  const voice = new Voice();
  let voiceMouth = 0;
  const place = () => new THREE.Vector3(...face).multiplyScalar(scale).sub(eyes);
  vrm.scene.position.copy(place());
  vrm.springBoneManager?.reset();
  let last = performance.now();

  // 顔を見失った直後は何も更新せず、最後の位置とポーズを保つ。
  function onFace({ faceBlendshapes, facialTransformationMatrixes }) {
    if (!faceBlendshapes.length) return;
    const matrix = facialTransformationMatrixes[0].data;
    target = { ...headAngles(matrix), ...expressions(faceBlendshapes[0].categories) };
    const now = performance.now();
    if (now - faceSeenAt > AWAY_AFTER) faceFilter.reset();
    faceSeenAt = now;
    face = [...faceFilter.next(facePosition(matrix, FOV), now)];
  }

  function onHands(result, width, height) {
    const now = performance.now();
    const found = assignSides(result);
    for (const arm of arms) {
      const i = found[arm.name];
      if (i === undefined) continue;
      if (now - arm.seenAt > HAND_HOLD) arm.filter.reset();
      arm.seenAt = now;
      const world = result.worldLandmarks[i];
      const wrist = wristPosition(result.landmarks[i], world, width, height, FOV, -face[2]);
      const values = arm.filter.next([...wrist, ...world.flatMap((p) => [p.x, p.y, p.z])], now);
      arm.wrist = new THREE.Vector3(...values);
      arm.landmarks = world.map((_, j) => ({ x: values[3 + j * 3], y: values[4 + j * 3], z: values[5 + j * 3] }));
    }
  }

  return function render(image, volume) {
    const now = performance.now();
    const dt = Math.min((now - last) / 1000, 0.1);
    last = now;
    detectFace(image);
    detectHands(image);

    const present = now - faceSeenAt < AWAY_AFTER;
    const returned = present && opacity === 0;
    opacity = THREE.MathUtils.clamp(opacity + (present ? dt : -dt) / FADE, 0, 1);
    vrm.scene.visible = opacity > 0;
    // 戻ったときは、離席前の位置から滑らせず、今の位置に直接出す。
    const blend = returned ? 1 : 1 - Math.exp(-dt / SMOOTHING);
    for (const key in target) pose[key] = THREE.MathUtils.lerp(pose[key] ?? 0, target[key], blend);
    const { pitch, yaw, roll, ...faceValues } = pose;
    voiceMouth = THREE.MathUtils.lerp(voiceMouth, VOICE_MOUTH * voice.level(volume, dt), blend);
    faceValues.aa = Math.max(faceValues.aa ?? 0, voiceMouth);
    vrm.scene.position.lerp(place(), blend);
    for (const [name, share] of Object.entries(HEAD_SHARE)) {
      bone(name)?.rotation.set(pitch * share * sign, yaw * share, roll * share * sign, 'YXZ');
    }
    for (const arm of arms) {
      let goal = arm.rest;
      if (now - arm.seenAt < HAND_HOLD) {
        const wrist = arm.wrist.clone().multiplyScalar(scale).sub(vrm.scene.position);
        goal = handPose(arm.side, arm.landmarks, { ...arm, target: wrist });
      }
      for (const part of arm.bones) bone(arm.name + part).quaternion.slerp(toModel(goal[part] ?? REST), blend);
    }
    const manager = vrm.expressionManager;
    const splitBlink = manager?.getExpression('blinkLeft') && manager.getExpression('blinkRight');
    for (const [name, value] of Object.entries(faceValues)) {
      if (name === 'blink' && splitBlink) continue;
      manager?.setValue(name, value);
    }

    if (returned) {
      vrm.scene.updateMatrixWorld(true);
      vrm.springBoneManager?.reset();
    }
    vrm.update(dt);
    // 揺れものの計算が骨の向きを毎回上書きするので、その後に足す。
    for (const { motion, joints } of ears) {
      earTurn.setFromEuler(new THREE.Euler(...motion.next(dt)));
      for (const joint of joints) {
        joint.quaternion.multiply(earTurn);
        joint.updateMatrix(); // 揺れものの骨は自動更新が止められている
      }
    }
    renderer.render(scene, camera);
    // 3Dの材質を透かすと髪や服の裏側が見えるので、描き終えた絵ごと薄くして背景に重ねる。
    readback.globalAlpha = 1;
    readback.drawImage(backdrop, 0, 0);
    readback.globalAlpha = THREE.MathUtils.smoothstep(opacity, 0, 1);
    readback.setTransform(-1, 0, 0, 1, 1280, 0); // アバターだけ左右反転して送る
    readback.drawImage(canvas, 0, 0);
    readback.resetTransform();
    return readback.getImageData(0, 0, 1280, 720).data.buffer;
  };
}

const ready = load();
let render;
ready.then(
  (fn) => (render = fn),
  (error) => console.error('[karin-cam]', error),
);

window.addEventListener('message', ({ data, ports: [port] }) => {
  if (data !== 'karin-cam:port') return;
  port.onmessage = ({ data }) => {
    if (data === 'close') return port.close();
    let result = null; // nullなら待機画面になる
    try {
      result = render?.(data.image, data.volume) ?? null;
    } catch (error) {
      console.error('[karin-cam]', error);
    }
    port.postMessage(result, result ? [result] : []);
  };
});
