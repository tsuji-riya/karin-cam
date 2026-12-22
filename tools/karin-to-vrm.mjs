// 「カリン」のFBXとテクスチャから、VRM 1.0ファイルを組み立てる（Unity不要）。
// 使い方: node tools/karin-to-vrm.mjs <Karin_v1.11フォルダ>   要ffmpeg
// 出力の assets/karin.vrm は規約により再配布禁止。
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Color, Matrix4, Vector3 } from 'three';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';

const source = process.argv[2];
if (!source) throw new Error('Karin_v1.11フォルダのパスを指定してください');
const CM = 0.01;

const EXPRESSIONS = {
  aa: ['VRC.v_aa'], ih: ['VRC.v_ih'], ou: ['VRC.v_ou'], ee: ['VRC.v_E'], oh: ['VRC.v_oh'],
  blink: ['blink'], blinkLeft: ['blink_L'], blinkRight: ['blink_R'],
  happy: ['kuchi_smile_1', 'mayu_smile'],
};
// 元の袖は指まで隠れる長さなので、手の動きが見えるよう手首までに縮める（cm、体の中心からの距離）。
const SLEEVE = { mesh: 'pullover', from: 30, oldEnd: 55, newEnd: 47 };
const USED_MORPHS = new Set(Object.values(EXPRESSIONS).flat());

// プレハブで常に100%のシェイプキー。体が服を突き抜けないように縮める。
// kisekae_ElbowとLowerArmは除く。袖口から見える腕まで消えてしまうため。
const BAKED = {
  body_2: ['kisekae_Shoulder', 'kisekae_UpperArm', 'kisekae_Chest 2', 'kisekae_Foot', 'kisekae_Toe'],
};

// 色と影の強さは、同梱のlilToonマテリアルの値
const MATERIALS = {
  Karin_Face: { image: 'Karin_Face', outline: [0.76, 0.49, 0.56], outlineMask: 'mask/Karin_Face_OutlineMask' },
  Karin_Alpha: { image: 'Karin_Alpha', blend: true },
  Karin_Body: { image: 'Karin_Body', shade: [0.94, 0.77, 0.77], strength: 0.35, outline: [0.76, 0.49, 0.56], outlineMask: 'mask/Karin_Body_OutlineMask' },
  Karin_Hair: { image: 'Karin_Hair', shade: [0.72, 0.65, 0.84], strength: 0.4, doubleSided: true, outline: [0.51, 0.42, 0.46], outlineMask: 'mask/Karin_Hair_OutlineMask' },
  Karin_Hair_Transparent: { image: 'Karin_Hair', alphaMask: 'mask/Karin_Hair_Clipping', blend: true, shade: [0.72, 0.65, 0.84], strength: 0.4 },
  Karin_Costume: { image: 'Karin_Costume', shade: [0.59, 0.6, 0.75], strength: 0.5, doubleSided: true, outline: [0.56, 0.48, 0.51] },
};

const FINGERS = ['Index', 'Middle', 'Ring', 'Little'];
const HUMANOID = {
  hips: 'Hips', spine: 'Spine', chest: 'Chest', neck: 'Neck', head: 'Head', leftEye: 'LeftEye', rightEye: 'RightEye',
};
for (const [side, Side] of [['left', 'Left'], ['right', 'Right']]) {
  for (const part of ['Shoulder', 'UpperArm', 'LowerArm', 'Hand', 'UpperLeg', 'LowerLeg', 'Foot']) HUMANOID[side + part] = Side + part;
  HUMANOID[`${side}Toes`] = `${Side}ToeBase`;
  // VRM 1.0では親指の付け根から順にMetacarpal, Proximal, Distal
  HUMANOID[`${side}ThumbMetacarpal`] = `${Side}ThumbProximal`;
  HUMANOID[`${side}ThumbProximal`] = `${Side}ThumbIntermediate`;
  HUMANOID[`${side}ThumbDistal`] = `${Side}ThumbDistal`;
  for (const f of FINGERS) for (const j of ['Proximal', 'Intermediate', 'Distal']) HUMANOID[side + f + j] = Side + f + j;
}

const SWAY = [
  { match: /^Hair/, stiffness: 0.9, drag: 0.4, gravity: 0.05, radius: 0.015 },
  { match: /^Ribbon/, stiffness: 0.9, drag: 0.4, gravity: 0.03, radius: 0.01 },
  { match: /^Ear/, stiffness: 2.5, drag: 0.5, gravity: 0, radius: 0.01 },
  { match: /^Tail/, stiffness: 0.7, drag: 0.4, gravity: 0, radius: 0.04 },
  { match: /^Skirt/, stiffness: 1.2, drag: 0.5, gravity: 0.05, radius: 0.01 },
];

// --- GLBの部品 ---
const gltf = {
  asset: { version: '2.0', generator: 'karin-to-vrm' },
  extensionsUsed: ['VRMC_vrm', 'VRMC_materials_mtoon', 'VRMC_springBone'],
  scene: 0, scenes: [{ nodes: [] }],
  nodes: [], meshes: [], skins: [], materials: [], textures: [], images: [],
  samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }],
  accessors: [], bufferViews: [], buffers: [{}],
};
const chunks = [];
let length = 0;

function addView(bytes, target) {
  const padding = (4 - (length % 4)) % 4;
  chunks.push(Buffer.alloc(padding), Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength));
  length += padding;
  gltf.bufferViews.push({ buffer: 0, byteOffset: length, byteLength: bytes.byteLength, target });
  length += bytes.byteLength;
  return gltf.bufferViews.length - 1;
}

function addAccessor(array, type, { target, bounds } = {}) {
  const size = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }[type];
  const componentType = { Float32Array: 5126, Uint16Array: 5123, Uint32Array: 5125 }[array.constructor.name];
  const accessor = { bufferView: addView(array, target), componentType, count: array.length / size, type };
  if (bounds) {
    accessor.min = Array(size).fill(Infinity);
    accessor.max = Array(size).fill(-Infinity);
    array.forEach((v, i) => {
      accessor.min[i % size] = Math.min(accessor.min[i % size], v);
      accessor.max[i % size] = Math.max(accessor.max[i % size], v);
    });
  }
  gltf.accessors.push(accessor);
  return gltf.accessors.length - 1;
}

const textureCache = new Map();
function addTexture(image, alphaMask) {
  const key = `${image}|${alphaMask}`;
  if (!textureCache.has(key)) {
    const input = (name) => ['-i', join(source, 'Textures', `${name}.png`)];
    const scale = "scale='min(2048,iw)':-1";
    const filter = alphaMask
      ? `[0]${scale},format=rgba[c];[1]${scale},format=gray[m];[c][m]alphamerge`
      : `[0]${scale}`;
    const png = execFileSync(
      'ffmpeg',
      ['-loglevel', 'error', ...input(image), ...(alphaMask ? input(alphaMask) : []), '-filter_complex', filter, '-frames:v', '1', '-f', 'image2pipe', '-c:v', 'png', '-'],
      { maxBuffer: 1 << 28 },
    );
    gltf.images.push({ bufferView: addView(png), mimeType: 'image/png', name: image });
    gltf.textures.push({ sampler: 0, source: gltf.images.length - 1 });
    textureCache.set(key, { index: gltf.textures.length - 1 });
  }
  return textureCache.get(key);
}

const linear = ([r, g, b]) => new Color().setRGB(r, g, b, 'srgb').toArray();

const materialIndex = new Map();
function addMaterial(name) {
  if (!materialIndex.has(name)) {
    const m = MATERIALS[name];
    if (!m) throw new Error(`未知のマテリアル: ${name}`);
    const texture = addTexture(m.image, m.alphaMask);
    const shade = (m.shade ?? [1, 1, 1]).map((c) => 1 + (c - 1) * (m.strength ?? 0));
    gltf.materials.push({
      name,
      pbrMetallicRoughness: { baseColorTexture: texture, metallicFactor: 0, roughnessFactor: 1 },
      alphaMode: m.blend ? 'BLEND' : 'OPAQUE',
      doubleSided: !!m.doubleSided,
      extensions: {
        VRMC_materials_mtoon: {
          specVersion: '1.0',
          transparentWithZWrite: !!m.alphaMask,
          shadeColorFactor: linear(shade),
          shadeMultiplyTexture: texture,
          shadingShiftFactor: 0,
          shadingToonyFactor: 0.9,
          giEqualizationFactor: 0.9,
          ...(m.outline && {
            outlineWidthMode: 'worldCoordinates',
            outlineWidthFactor: 0.0005,
            outlineColorFactor: linear(m.outline),
            outlineLightingMixFactor: 0,
            ...(m.outlineMask && { outlineWidthMultiplyTexture: addTexture(m.outlineMask) }),
          }),
        },
      },
    });
    materialIndex.set(name, gltf.materials.length - 1);
  }
  return materialIndex.get(name);
}

// --- FBXを読む ---
globalThis.window = globalThis;
globalThis.document = { createElementNS: () => ({ addEventListener() {}, removeEventListener() {} }) };
const file = readFileSync(join(source, 'FBX', 'Karin_ver1.1.1.fbx'));
const fbx = new FBXLoader().parse(file.buffer.slice(file.byteOffset, file.byteOffset + file.length), '');
fbx.updateMatrixWorld(true);

// FBXLoaderは同じボーンをメッシュごとに入れ子で複製するので、名前ごとに1つへまとめる。
const nodeIndex = new Map();
const positions = new Map();
function addBone(bone, parentIndex) {
  let index = nodeIndex.get(bone.name);
  if (index === undefined) {
    index = gltf.nodes.length;
    nodeIndex.set(bone.name, index);
    positions.set(bone.name, bone.getWorldPosition(new Vector3()).multiplyScalar(CM));
    gltf.nodes.push({
      name: bone.name,
      translation: bone.position.clone().multiplyScalar(CM).toArray(),
      rotation: bone.quaternion.toArray(),
      children: [],
    });
    (parentIndex === undefined ? gltf.scenes[0].nodes : gltf.nodes[parentIndex].children).push(index);
  }
  bone.children.filter((child) => child.isBone).forEach((child) => addBone(child, index));
}
const meshes = [];
fbx.traverse((object) => object.isSkinnedMesh && meshes.push(object));
let top;
fbx.traverse((object) => (top ??= object.isBone ? object : undefined));
addBone(top);

const morphHome = new Map(); // シェイプキー名 -> { node, index }
for (const mesh of meshes) {
  const { attributes, morphAttributes, groups } = mesh.geometry;
  const morphs = Object.entries(mesh.morphTargetDictionary ?? {}).filter(([name]) => USED_MORPHS.has(name));
  const materials = [mesh.material].flat();
  if (mesh.name === SLEEVE.mesh) {
    const x = attributes.position.array;
    const ratio = (SLEEVE.newEnd - SLEEVE.from) / (SLEEVE.oldEnd - SLEEVE.from);
    for (let i = 0; i < x.length; i += 3) {
      const over = Math.abs(x[i]) - SLEEVE.from;
      if (over > 0) x[i] = Math.sign(x[i]) * (SLEEVE.from + over * ratio);
    }
    // 手首を曲げても袖口が手にかぶらないよう、前腕に付ける。
    const bones = mesh.skeleton.bones.map((bone) => bone.name);
    const joints = attributes.skinIndex.array;
    joints.forEach((joint, i) => {
      const [, side] = /^(?:Ribbon_hand_)?(Left|Right|L|R)(?:Hand|_\d+)$/.exec(bones[joint]) ?? [];
      if (side) joints[i] = bones.indexOf(`${side[0] === 'L' ? 'Left' : 'Right'}LowerArm`);
    });
  }
  for (const name of BAKED[mesh.name] ?? []) {
    const index = mesh.morphTargetDictionary[name];
    if (index === undefined) throw new Error(`シェイプキーがありません: ${mesh.name} ${name}`);
    morphAttributes.position[index].array.forEach((delta, i) => (attributes.position.array[i] += delta));
  }

  // 三角形ごとにばらけた頂点を、表情の変形量も含めて同じものだけまとめる。
  const seen = new Map();
  const out = { position: [], normal: [], uv: [], joints: [], weights: [], morphs: morphs.map(() => []) };
  const read = (attribute, i, scale = 1) =>
    Array.from({ length: attribute.itemSize }, (_, c) => attribute.array[i * attribute.itemSize + c] * scale);
  const vertex = (i) => {
    const uv = read(attributes.uv, i);
    const weights = read(attributes.skinWeight, i);
    const total = weights.reduce((a, b) => a + b, 0) || 1;
    const values = [
      read(attributes.position, i, CM), read(attributes.normal, i), [uv[0], 1 - uv[1]],
      read(attributes.skinIndex, i).map((joint, k) => (weights[k] ? joint : 0)), weights.map((w) => w / total),
      ...morphs.map(([, index]) => read(morphAttributes.position[index], i, CM)),
    ];
    const key = values.map((v) => v.map((x) => x.toFixed(6)).join()).join('|');
    if (!seen.has(key)) {
      seen.set(key, seen.size);
      [out.position, out.normal, out.uv, out.joints, out.weights, ...out.morphs].forEach((list, k) => list.push(...values[k]));
    }
    return seen.get(key);
  };
  const count = attributes.position.count;
  const primitives = (groups.length ? groups : [{ start: 0, count, materialIndex: 0 }]).map((group) => ({
    material: addMaterial(materials[group.materialIndex].name),
    indices: Array.from({ length: group.count }, (_, k) => vertex(group.start + k)),
  }));

  const ARRAY = { target: 34962 };
  const shared = {
    attributes: {
      POSITION: addAccessor(new Float32Array(out.position), 'VEC3', { ...ARRAY, bounds: true }),
      NORMAL: addAccessor(new Float32Array(out.normal), 'VEC3', ARRAY),
      TEXCOORD_0: addAccessor(new Float32Array(out.uv), 'VEC2', ARRAY),
      JOINTS_0: addAccessor(new Uint16Array(out.joints), 'VEC4', ARRAY),
      WEIGHTS_0: addAccessor(new Float32Array(out.weights), 'VEC4', ARRAY),
    },
    ...(morphs.length && {
      targets: out.morphs.map((m) => ({ POSITION: addAccessor(new Float32Array(m), 'VEC3', { ...ARRAY, bounds: true }) })),
    }),
  };
  gltf.meshes.push({
    name: mesh.name,
    primitives: primitives.map(({ material, indices }) => ({
      ...shared, material, indices: addAccessor(new Uint32Array(indices), 'SCALAR', { target: 34963 }),
    })),
    ...(morphs.length && { weights: morphs.map(() => 0), extras: { targetNames: morphs.map(([name]) => name) } }),
  });
  const inverse = mesh.skeleton.boneInverses.flatMap((matrix) => {
    const m = new Matrix4().multiplyMatrices(matrix, mesh.bindMatrix).toArray();
    return m.map((v, i) => (i >= 12 && i < 15 ? v * CM : v));
  });
  gltf.skins.push({
    joints: mesh.skeleton.bones.map((bone) => nodeIndex.get(bone.name)),
    inverseBindMatrices: addAccessor(new Float32Array(inverse), 'MAT4'),
  });
  const node = gltf.nodes.push({ name: `${mesh.name}_mesh`, mesh: gltf.meshes.length - 1, skin: gltf.skins.length - 1 }) - 1;
  gltf.scenes[0].nodes.push(node);
  morphs.forEach(([name], index) => morphHome.set(name, { node, index }));
}

// --- VRM拡張 ---
const need = (map, name) => {
  if (!map.has(name)) throw new Error(`FBXに見つかりません: ${name}`);
  return map.get(name);
};
const preset = Object.fromEntries(
  Object.entries(EXPRESSIONS).map(([name, shapes]) => [
    name,
    { morphTargetBinds: shapes.map((shape) => ({ ...need(morphHome, shape), weight: 1 })) },
  ]),
);
const eyes = need(positions, 'LeftEye').clone().add(need(positions, 'RightEye')).multiplyScalar(0.5);

const springs = [];
const colliderNodes = [
  ['Head', [0, 0.09, 0.0], 0.085], ['Neck', [0, 0.02, 0], 0.03], ['Chest', [0, 0.07, 0], 0.06],
];
const swayOf = (name) => SWAY.find(({ match }) => match.test(name) && !name.endsWith('_root'));
const parentOf = new Map(gltf.nodes.flatMap((node, i) => (node.children ?? []).map((child) => [child, i])));
for (const [name, start] of nodeIndex) {
  const sway = swayOf(name);
  if (!sway || (parentOf.has(start) && swayOf(gltf.nodes[parentOf.get(start)].name))) continue;
  const chain = [start];
  while (gltf.nodes[chain.at(-1)].children.length) chain.push(gltf.nodes[chain.at(-1)].children[0]);
  if (!gltf.nodes[chain.at(-1)].name.endsWith('_end')) {
    // 最後のボーンも揺らすには、その先を示す点が要る。
    const tail = gltf.nodes.push({ name: `${name}_tail`, translation: gltf.nodes[chain.at(-1)].translation, children: [] }) - 1;
    gltf.nodes[chain.at(-1)].children.push(tail);
    chain.push(tail);
  }
  springs.push({
    name, colliderGroups: [0],
    joints: chain.map((node) => ({
      node, hitRadius: sway.radius, stiffness: sway.stiffness, dragForce: sway.drag, gravityPower: sway.gravity, gravityDir: [0, -1, 0],
    })),
  });
}
// 子が空の配列はglTFでは不正
gltf.nodes.forEach((node) => node.children?.length === 0 && delete node.children);

gltf.extensions = {
  VRMC_vrm: {
    specVersion: '1.0',
    meta: {
      name: 'カリン', authors: ['komado（あまとうさぎ）'], licenseUrl: 'https://vrm.dev/licenses/1.0/',
      otherLicenseUrl: 'https://komado.booth.pm/', avatarPermission: 'onlyAuthor', allowRedistribution: false, modification: 'allowModification',
    },
    humanoid: { humanBones: Object.fromEntries(Object.entries(HUMANOID).map(([bone, name]) => [bone, { node: need(nodeIndex, name) }])) },
    expressions: { preset },
    lookAt: {
      type: 'bone', offsetFromHeadBone: eyes.sub(need(positions, 'Head')).toArray(),
      ...Object.fromEntries(['HorizontalInner', 'HorizontalOuter', 'VerticalDown', 'VerticalUp'].map((k) => [`rangeMap${k}`, { inputMaxValue: 90, outputScale: 10 }])),
    },
  },
  VRMC_springBone: {
    specVersion: '1.0', springs,
    colliders: colliderNodes.map(([name, offset, radius]) => ({ node: need(nodeIndex, name), shape: { sphere: { offset, radius } } })),
    colliderGroups: [{ name: 'body', colliders: colliderNodes.map((_, i) => i) }],
  },
};

// --- 書き出し ---
const pad = (buffer, fill) => Buffer.concat([buffer, Buffer.alloc((4 - (buffer.length % 4)) % 4, fill)]);
const binary = pad(Buffer.concat(chunks), 0);
gltf.buffers[0].byteLength = binary.length;
const json = pad(Buffer.from(JSON.stringify(gltf)), ' ');
const header = (...values) => Buffer.from(new Uint32Array(values).buffer);
writeFileSync(
  new URL('../assets/karin.vrm', import.meta.url),
  Buffer.concat([
    header(0x46546c67, 2, 12 + 8 + json.length + 8 + binary.length),
    header(json.length, 0x4e4f534a), json,
    header(binary.length, 0x004e4942), binary,
  ]),
);
console.log(`assets/karin.vrm: ${(binary.length / 1e6).toFixed(1)}MB, 揺れもの ${springs.length}本, 頂点 ${gltf.meshes.reduce((n, m) => n + gltf.accessors[m.primitives[0].attributes.POSITION].count, 0)}`);
