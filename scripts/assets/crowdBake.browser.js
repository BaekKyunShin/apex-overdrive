// 브라우저에서 실행되는 관중 임포스터 굽기(scripts/assets/crowd.mjs가 띄운 페이지에서 불린다).
// 실사 인물 스캔(뼈대 있는 glTF)을 자세(앉음·박수·일어섬·환호)로 구부린 뒤, 정면 ±70° 몇 방향에서 정사영으로 그려
//  - 색: 바탕색(빛 없음), 알파 = 덮임 정도
//  - 노멀: 사람 기준 공간 노멀(팔면체 2채널) + 윗옷 표시(B 0~1: 게임에서 옷 색을 바꿀 곳)
// 를 만든다. 초고해상으로 그린 뒤 줄여서(초표본화) 가장자리를 부드럽게 한다.
// 사람 기준 공간: +Z = 앞(트랙 쪽), +Y = 위, +X = 그 사람의 왼쪽(보는 사람의 오른쪽).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const renderer = new THREE.WebGLRenderer({ antialias: false, alpha: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.setSize(64, 64);
renderer.toneMapping = THREE.NoToneMapping;
document.body.appendChild(renderer.domElement);

const srgb = (c) => {
  const v = Math.min(1, Math.max(0, c));
  return v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055;
};

function octEncode(x, y, z) {
  const l1 = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1;
  let u = x / l1;
  let v = y / l1;
  if (z < 0) {
    const ou = u;
    u = (1 - Math.abs(v)) * (ou >= 0 ? 1 : -1);
    v = (1 - Math.abs(ou)) * (v >= 0 ? 1 : -1);
  }
  return [u, v];
}

function toBase64(bytes) {
  let s = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) s += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  return btoa(s);
}

function replaceOnce(src, find, code) {
  const out = src.replace(find, code);
  if (out === src) throw new Error(`셰이더 치환 실패: ${find}`);
  return out;
}

/**
 * 뼈대 종류별 역할 → 뼈 이름(정규화: 소문자, Sketchfab이 붙인 끝 번호 제거). L/R은 그 사람 기준 왼쪽/오른쪽.
 * rp = Renderpeople, mixamo = Mixamo 호환(in3D), smpl = SMPL 계열(in3D).
 */
const RIGS = {
  rp: {
    test: 'upperarm_l',
    pelvis: 'hip', spine0: 'spine_01', spine1: 'spine_02', spine2: 'spine_03', neck: 'neck', head: 'head', headEnd: 'head_end',
    clavL: 'shoulder_l', armL: 'upperarm_l', foreL: 'lowerarm_l', handL: 'hand_l', fingerL: 'middle_01_l',
    clavR: 'shoulder_r', armR: 'upperarm_r', foreR: 'lowerarm_r', handR: 'hand_r', fingerR: 'middle_01_r',
    thighL: 'upperleg_l', shinL: 'lowerleg_l', footL: 'foot_l', toeL: 'ball_l',
    thighR: 'upperleg_r', shinR: 'lowerleg_r', footR: 'foot_r', toeR: 'ball_r',
  },
  mixamo: {
    test: 'leftupleg',
    pelvis: 'hips', spine0: 'spine', spine1: 'spine1', spine2: 'spine2', neck: 'neck', head: 'head', headEnd: 'head_end',
    clavL: 'leftshoulder', armL: 'leftarm', foreL: 'leftforearm', handL: 'lefthand', fingerL: 'lefthandmiddle1',
    clavR: 'rightshoulder', armR: 'rightarm', foreR: 'rightforearm', handR: 'righthand', fingerR: 'righthandmiddle1',
    thighL: 'leftupleg', shinL: 'leftleg', footL: 'leftfoot', toeL: 'lefttoebase',
    thighR: 'rightupleg', shinR: 'rightleg', footR: 'rightfoot', toeR: 'righttoebase',
  },
  smpl: {
    test: 'left_collar',
    pelvis: 'pelvis', spine0: 'spine1', spine1: 'spine2', spine2: 'spine3', neck: 'neck', head: 'head', headEnd: 'head_end',
    clavL: 'left_collar', armL: 'left_shoulder', foreL: 'left_elbow', handL: 'left_wrist', fingerL: 'left_wrist_end',
    clavR: 'right_collar', armR: 'right_shoulder', foreR: 'right_elbow', handR: 'right_wrist', fingerR: 'right_wrist_end',
    thighL: 'left_hip', shinL: 'left_knee', footL: 'left_ankle', toeL: 'left_ankle_end',
    thighR: 'right_hip', shinR: 'right_knee', footR: 'right_ankle', toeR: 'right_ankle_end',
  },
};

/** 윗옷 부위(몸통·팔). 골반은 색이 윗옷과 비슷할 때만 윗옷으로 친다(셔츠 밑단). 머리·목·손·다리는 아님. */
const TOP_ROLES = ['spine0', 'spine1', 'spine2', 'clavL', 'clavR', 'armL', 'armR', 'foreL', 'foreR'];

const norm = (name) => name.toLowerCase().replace(/_\d+$/, '');

function findRig(bones) {
  const names = bones.map((b) => norm(b.name));
  const has = (token) => names.some((n) => n === token || n.endsWith('_' + token));
  for (const [kind, rig] of Object.entries(RIGS)) {
    if (!has(rig.test)) continue;
    const roles = {};
    for (const [role, token] of Object.entries(rig)) {
      if (role === 'test') continue;
      const i = names.findIndex((n) => n === token || n.endsWith('_' + token));
      if (i >= 0) roles[role] = bones[i];
    }
    return { kind, roles };
  }
  return null;
}

/** 역할별 방향을 잴 끝 관절(그 뼈 → 이 뼈 방향). */
const AIM_CHILD = {
  spine0: 'spine1', spine1: 'spine2', spine2: 'neck', neck: 'head', head: 'headEnd',
  clavL: 'armL', armL: 'foreL', foreL: 'handL', handL: 'fingerL',
  clavR: 'armR', armR: 'foreR', foreR: 'handR', handR: 'fingerR',
  thighL: 'shinL', shinL: 'footL', footL: 'toeL',
  thighR: 'shinR', shinR: 'footR', footR: 'toeR',
};
/** 부모부터 자식 순서(조준 순서). */
const AIM_ORDER = ['spine0', 'spine1', 'spine2', 'neck', 'head', 'clavL', 'clavR', 'armL', 'armR', 'foreL', 'foreR', 'handL', 'handR', 'thighL', 'thighR', 'shinL', 'shinR', 'footL', 'footR'];

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _pq = new THREE.Quaternion();

function worldPos(o, out) {
  return o.getWorldPosition(out);
}

/**
 * 뼈를 사람 기준 공간의 목표 방향으로 돌린다(최소 회전). 같은 부모 아래 비틀림 뼈(이름에 twist)도 같이 돌린다.
 * frame: 사람 기준 공간 → 월드 회전(쿼터니언).
 */
function aimBone(bone, child, target, frame, twins) {
  bone.updateWorldMatrix(true, false);
  child.updateWorldMatrix(true, false);
  const p = worldPos(bone, _a.clone());
  const c = worldPos(child, _b.clone());
  const cur = c.sub(p);
  if (cur.lengthSq() < 1e-10) return;
  cur.normalize();
  const want = target.clone().normalize().applyQuaternion(frame);
  const delta = new THREE.Quaternion().setFromUnitVectors(cur, want);
  for (const b of [bone, ...twins]) {
    // 월드 회전 delta를 부모 공간으로: local' = parentWorld⁻¹ · delta · parentWorld · local
    b.parent.getWorldQuaternion(_pq);
    _q.copy(_pq).invert().multiply(delta).multiply(_pq);
    b.quaternion.premultiply(_q);
    b.updateWorldMatrix(false, true);
  }
}

/** 이름에 twist가 든 형제 뼈(같은 부모, 같은 부위 이름)를 찾는다(Renderpeople은 비틀림 뼈가 형제일 수 있다). */
function twinsOf(bone) {
  const base = norm(bone.name).replace(/^.*?(upperarm|lowerarm|upperleg|lowerleg)/, '$1');
  const part = base.match(/(upperarm|lowerarm|upperleg|lowerleg)_([lr])$/);
  if (!part || !bone.parent) return [];
  return bone.parent.children.filter((s) => s !== bone && s.isBone && new RegExp(`${part[1]}_twist_${part[2]}$`).test(norm(s.name)));
}

const v3 = (x, y, z) => new THREE.Vector3(x, y, z);

/**
 * 자세: 역할 → 사람 기준 목표 방향(왼쪽 기준, 오른쪽은 x를 뒤집는다). seat = 앉은 자세(그리기 틀이 다르다).
 * 방향은 다음 관절 쪽(예: 허벅지 = 엉덩이 → 무릎).
 */
const SIT_LEGS = {
  thighL: v3(0.16, -0.1, 1),
  shinL: v3(0.03, -1, 0.1),
  footL: v3(0.1, -0.45, 1),
};
const STAND_LEGS = {
  thighL: v3(0.06, -1, 0.02),
  shinL: v3(0.04, -1, -0.03),
  footL: v3(0.12, -0.35, 1),
};
// 목·머리는 조준하지 않는다(뼈대마다 머리 끝 관절 방향이 달라 고개가 젖혀진다) — 척추를 따라간다.
const TORSO_UP = { spine0: v3(0, 1, -0.02), spine1: v3(0, 1, 0.02), spine2: v3(0, 1, 0.06) };
const TORSO_LEAN = { spine0: v3(0, 1, 0.08), spine1: v3(0, 1, 0.14), spine2: v3(0, 1, 0.16) };

export const POSES = {
  // 앉아서 손을 허벅지 위에.
  sit: { seat: true, ...SIT_LEGS, ...TORSO_UP, clavL: v3(1, 0.0, 0), armL: v3(0.1, -1, 0.22), foreL: v3(-0.22, -0.42, 1), handL: v3(-0.12, -0.9, 0.45) },
  // 앉아서 박수: 손을 벌림 / 모음.
  clapA: { seat: true, ...SIT_LEGS, ...TORSO_LEAN, clavL: v3(1, 0.05, 0.05), armL: v3(0.32, -0.75, 0.6), foreL: v3(-0.45, 0.45, 0.8), handL: v3(-0.35, 0.6, 0.7) },
  clapB: { seat: true, ...SIT_LEGS, ...TORSO_LEAN, clavL: v3(1, 0.05, 0.08), armL: v3(0.26, -0.7, 0.7), foreL: v3(-0.78, 0.4, 0.5), handL: v3(-0.4, 0.7, 0.55) },
  // 서서 지켜봄: 팔을 내림.
  stand: { seat: false, ...STAND_LEGS, ...TORSO_UP, clavL: v3(1, 0, 0), armL: v3(0.12, -1, 0.06), foreL: v3(0.06, -1, 0.2), handL: v3(0.04, -1, 0.15) },
  // 서서 환호: 두 팔을 높이(V) / 주먹을 머리 옆으로.
  cheerA: { seat: false, ...STAND_LEGS, ...TORSO_UP, clavL: v3(1, 0.35, 0), armL: v3(0.45, 0.9, 0.1), foreL: v3(0.25, 1, 0.12), handL: v3(0.2, 1, 0.1) },
  cheerB: { seat: false, ...STAND_LEGS, ...TORSO_UP, clavL: v3(1, 0.2, 0), armL: v3(0.85, 0.3, 0.2), foreL: v3(0.1, 1, 0.15), handL: v3(0.05, 1, 0.2) },
};

function mirrorPose(pose) {
  const out = {};
  for (const [role, dir] of Object.entries(pose)) {
    if (role === 'seat') continue;
    out[role] = dir;
    if (role.endsWith('L')) out[role.slice(0, -1) + 'R'] = v3(-dir.x, dir.y, dir.z);
  }
  return out;
}

/** 모델 하나: 불러와 뼈대를 찾고, 기본 자세(바인드 포즈)로 되돌리고, 사람 기준 공간(앞 +Z, 위 +Y)·미터 단위를 잰다. */
async function loadPerson(url, height, headPitch = 0) {
  const gltf = await new GLTFLoader().loadAsync(url);
  const root = gltf.scene;
  root.updateMatrixWorld(true);
  let skinned = null;
  root.traverse((o) => {
    if (o.isSkinnedMesh && !skinned) skinned = o;
  });
  if (!skinned) throw new Error('뼈대 있는 메시가 없음');
  const skeleton = skinned.skeleton;
  // 불러온 그대로의 뼈 회전(파일의 기본 자세)을 기억해 두고 자세마다 되돌린다.
  // (skeleton.pose()는 뼈대 뿌리의 부모 변환을 무시해 Sketchfab 파일에서 자세가 망가진다.)
  const rest = skeleton.bones.map((b) => [b, b.position.clone(), b.quaternion.clone(), b.scale.clone()]);
  const reset = () => {
    for (const [b, pos, q, sc] of rest) {
      b.position.copy(pos);
      b.quaternion.copy(q);
      b.scale.copy(sc);
    }
    root.updateMatrixWorld(true);
  };
  const rig = findRig(skeleton.bones);
  if (!rig) throw new Error(`모르는 뼈대: ${skeleton.bones.slice(0, 8).map((b) => b.name).join(',')}`);
  const p = { gltf, root, skinned, skeleton, rig, reset, unit: 1, headPitch };
  // 단위: 기본 자세(서 있음) 키로 미터 배율을 정한다. height를 주면 그 키에 맞춘다(스캔 배율이 틀린 모델).
  const { frame } = personFrame(p);
  const inv = frame.clone().invert();
  const world = skinnedPositions(skinned);
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 1; i < world.length; i += 3) {
    _v.set(world[i - 1], world[i], world[i + 1]).applyQuaternion(inv);
    lo = Math.min(lo, _v.y);
    hi = Math.max(hi, _v.y);
  }
  const tall = hi - lo;
  p.unit = height ? height / tall : tall > 20 ? 0.01 : 1;
  p.restHeight = tall * p.unit;
  return p;
}

/** 사람 기준 공간 → 월드 회전과 미터 배율(바인드 포즈에서). */
function personFrame(p) {
  const R = p.rig.roles;
  const pos = (role) => worldPos(R[role], new THREE.Vector3());
  const pelvis = pos('pelvis');
  const head = pos(R.headEnd ? 'headEnd' : 'head');
  const up = head.clone().sub(pelvis).normalize();
  // 앞: 발목 → 발끝 평균(수평).
  const fwd = pos('toeL').sub(pos('footL')).add(pos('toeR').sub(pos('footR')));
  fwd.addScaledVector(up, -fwd.dot(up)).normalize();
  const left = new THREE.Vector3().crossVectors(up, fwd).normalize();
  const m = new THREE.Matrix4().makeBasis(left, up, fwd);
  const frame = new THREE.Quaternion().setFromRotationMatrix(m);
  return { frame, pelvis };
}

const _v = new THREE.Vector3();

/** 지금 자세의 정점 월드 위치(CPU 스키닝). */
function skinnedPositions(mesh) {
  const pos = mesh.geometry.getAttribute('position');
  const out = new Float32Array(pos.count * 3);
  mesh.updateMatrixWorld(true);
  for (let i = 0; i < pos.count; i++) {
    mesh.getVertexPosition(i, _v);
    _v.applyMatrix4(mesh.matrixWorld);
    out[i * 3] = _v.x;
    out[i * 3 + 1] = _v.y;
    out[i * 3 + 2] = _v.z;
  }
  return out;
}

/**
 * 자세 적용: 바인드 포즈로 되돌린 뒤 역할마다 목표 방향으로 돌린다. 반환: 사람 기준 공간으로 옮기는 변환(월드 → 사람)
 * 과 그 공간의 정점(바닥 = 0, 골반 xz = 원점 + offsetZ).
 */
function applyPose(p, poseName, offsetZ) {
  p.reset();
  const { frame } = personFrame(p);
  const pose = POSES[poseName];
  const dirs = mirrorPose(pose);
  const R = p.rig.roles;
  for (const role of AIM_ORDER) {
    const t = dirs[role];
    const bone = R[role];
    const child = R[AIM_CHILD[role]];
    if (!t || !bone || !child) continue;
    aimBone(bone, child, t, frame, twinsOf(bone));
  }
  // 고개 들기(스캔 기본 자세가 고개를 숙인 모델): 목을 그 사람의 왼쪽 축 둘레로 돌린다(+ = 턱을 든다).
  if (p.headPitch && R.neck) {
    const axis = v3(1, 0, 0).applyQuaternion(frame);
    const delta = new THREE.Quaternion().setFromAxisAngle(axis, (-p.headPitch * Math.PI) / 180);
    R.neck.parent.getWorldQuaternion(_pq);
    _q.copy(_pq).invert().multiply(delta).multiply(_pq);
    R.neck.quaternion.premultiply(_q);
  }
  p.root.updateMatrixWorld(true);
  const world = skinnedPositions(p.skinned);
  // 월드 → 사람 기준: 회전 frame⁻¹, 단위(미터 추정), 바닥·골반 기준 이동.
  const inv = frame.clone().invert();
  const pelvis = worldPos(R.pelvis, new THREE.Vector3()).applyQuaternion(inv);
  const n = world.length / 3;
  const local = new Float32Array(world.length);
  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < n; i++) {
    _v.set(world[i * 3], world[i * 3 + 1], world[i * 3 + 2]).applyQuaternion(inv);
    local[i * 3] = _v.x;
    local[i * 3 + 1] = _v.y;
    local[i * 3 + 2] = _v.z;
    minY = Math.min(minY, _v.y);
    maxY = Math.max(maxY, _v.y);
  }
  const height = maxY - minY;
  const unit = p.unit;
  const toLocal = new THREE.Matrix4()
    .makeScale(unit, unit, unit)
    .premultiply(new THREE.Matrix4().makeTranslation(-pelvis.x * unit, -minY * unit, (-pelvis.z + offsetZ / unit) * unit))
    .multiply(new THREE.Matrix4().makeRotationFromQuaternion(inv));
  for (let i = 0; i < n; i++) {
    local[i * 3] = (local[i * 3] - pelvis.x) * unit;
    local[i * 3 + 1] = (local[i * 3 + 1] - minY) * unit;
    local[i * 3 + 2] = (local[i * 3 + 2] - pelvis.z) * unit + offsetZ;
  }
  return { toLocal, local, height: height * unit, seat: pose.seat };
}

/** 정점마다 윗옷 부위·골반 비율(스킨 가중치에서). */
function garmentWeights(p) {
  const g = p.skinned.geometry;
  const si = g.getAttribute('skinIndex');
  const sw = g.getAttribute('skinWeight');
  const bones = p.skeleton.bones;
  const roleOf = new Map();
  for (const [role, b] of Object.entries(p.rig.roles)) roleOf.set(b, role);
  // 비틀림 뼈는 주인 역할을 따른다.
  for (const b of bones) {
    if (roleOf.has(b)) continue;
    const m = norm(b.name).match(/(upperarm|lowerarm|upperleg|lowerleg)_twist_([lr])$/);
    if (m) {
      const map = { upperarm: 'arm', lowerarm: 'fore', upperleg: 'thigh', lowerleg: 'shin' };
      roleOf.set(b, map[m[1]] + m[2].toUpperCase());
    }
  }
  // 골반 부위는 기본 자세에서 고관절보다 위(허리띠 언저리)만: 셔츠 밑단은 들어오고 바지 가랑이는 빠진다.
  p.reset();
  const { frame } = personFrame(p);
  const inv = frame.clone().invert();
  const hipY = worldPos(p.rig.roles.thighL, new THREE.Vector3()).applyQuaternion(inv).y;
  const world = skinnedPositions(p.skinned);
  const band = 0.05 / p.unit;
  const top = new Float32Array(si.count);
  const pel = new Float32Array(si.count);
  for (let i = 0; i < si.count; i++) {
    for (let k = 0; k < 4; k++) {
      const w = sw.getComponent(i, k);
      if (w <= 0) continue;
      const role = roleOf.get(bones[si.getComponent(i, k)]);
      if (TOP_ROLES.includes(role)) top[i] += w;
      else if (role === 'pelvis') pel[i] += w;
    }
    const y = _v.set(world[i * 3], world[i * 3 + 1], world[i * 3 + 2]).applyQuaternion(inv).y;
    pel[i] *= THREE.MathUtils.smoothstep(y, hipY + band * 0.4, hipY + band * 1.4);
  }
  return { top, pel };
}

/** sRGB(0~1) 색이 피부색인가(YCbCr 범위, 셰이더의 skin과 같은 식을 단단하게). */
function isSkin(r, g, b) {
  const Y = 0.299 * r + 0.587 * g + 0.114 * b;
  const Cb = 0.5 - 0.168736 * r - 0.331264 * g + 0.5 * b;
  const Cr = 0.5 + 0.5 * r - 0.418688 * g - 0.081312 * b;
  return Cb > 0.29 && Cb < 0.51 && Cr > 0.53 && Cr < 0.7 && Y > 0.15;
}

/**
 * 윗옷 대표색(sRGB 0~1, 채널별 중앙값): 기본 자세에서 가슴·배 앞면(앞을 보는 면, 골반~어깨 높이)에 있고 윗옷 부위 가중치가 큰
 * 정점들의 텍스처 색 중 피부색이 아닌 것. (등·어깨 정점은 긴 머리카락이 덮고 있어 뺀다.)
 */
function topGarmentColor(p, top) {
  const map = p.skinned.material.map;
  const img = map?.image;
  if (!img) return [0.5, 0.5, 0.5];
  p.reset();
  const { frame } = personFrame(p);
  const inv = frame.clone().invert();
  const R = p.rig.roles;
  const yOf = (role) => worldPos(R[role], new THREE.Vector3()).applyQuaternion(inv).y;
  const yLo = yOf('pelvis');
  const yHi = yOf('neck');
  const center = worldPos(R.spine1, new THREE.Vector3()).applyQuaternion(inv);
  const world = skinnedPositions(p.skinned);
  const front = (i) => {
    _v.set(world[i * 3], world[i * 3 + 1], world[i * 3 + 2]).applyQuaternion(inv);
    if (_v.y < yLo || _v.y > yHi - (yHi - yLo) * 0.12) return false;
    // 몸통 가운데보다 앞쪽, 좌우로 너무 벗어나지 않음(팔 제외).
    return _v.z - center.z > 0.02 / p.unit && Math.abs(_v.x - center.x) < 0.14 / p.unit;
  };
  const cv = new OffscreenCanvas(img.width, img.height);
  const cx = cv.getContext('2d');
  cx.drawImage(img, 0, 0);
  const px = cx.getImageData(0, 0, img.width, img.height).data;
  const uv = p.skinned.geometry.getAttribute('uv');
  const rs = [];
  const gs = [];
  const bs = [];
  for (let i = 0; i < uv.count; i++) {
    if (top[i] < 0.6 || !front(i)) continue;
    let u = uv.getX(i) % 1;
    let v = uv.getY(i) % 1;
    if (u < 0) u += 1;
    if (v < 0) v += 1;
    // glTF 텍스처는 위가 v = 0(flipY 없음).
    const x = Math.min(img.width - 1, Math.floor(u * img.width));
    const y = Math.min(img.height - 1, Math.floor((map.flipY ? 1 - v : v) * img.height));
    const o = (y * img.width + x) * 4;
    const c = [px[o] / 255, px[o + 1] / 255, px[o + 2] / 255];
    if (isSkin(c[0], c[1], c[2])) continue;
    rs.push(c[0]);
    gs.push(c[1]);
    bs.push(c[2]);
  }
  if (rs.length === 0) return [0.5, 0.5, 0.5];
  const med = (a) => a.sort((x, y) => x - y)[a.length >> 1];
  return [med(rs), med(gs), med(bs)];
}

/** 미리보기(사람 확인용): 해·하늘빛으로 칠한 자세 그림. */
window.previewPoses = async function previewPoses(cfg) {
  const p = await loadPerson(cfg.url, cfg.height, cfg.headPitch);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x7f8a99);
  scene.add(new THREE.HemisphereLight(0xdde6ff, 0x554433, 1.2));
  const sun = new THREE.DirectionalLight(0xffffff, 2.2);
  sun.position.set(2, 4, 5);
  scene.add(sun);
  const holder = new THREE.Group();
  scene.add(holder);
  const std = p.skinned.material;
  const mat = new THREE.MeshStandardMaterial({ map: std.map, normalMap: std.normalMap ?? null, roughness: 0.8, side: THREE.DoubleSide });
  const W = cfg.cell;
  const H = Math.round(cfg.cell * 1.6);
  const cols = cfg.poses.length;
  const rows = cfg.views.length;
  renderer.setSize(W * cols, H * rows);
  renderer.setScissorTest(true);
  renderer.setClearColor(0x7f8a99, 1);
  const out = [];
  for (const [pi, poseName] of cfg.poses.entries()) {
    const posed = applyPose(p, poseName, 0);
    // 그릴 메시: 지금 자세를 굳힌 사본(사람 기준 공간).
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(posed.local, 3));
    g.setAttribute('uv', p.skinned.geometry.getAttribute('uv'));
    g.setIndex(p.skinned.geometry.index);
    g.computeVertexNormals();
    const mesh = new THREE.Mesh(g, mat);
    holder.clear();
    holder.add(mesh);
    out.push({ pose: poseName, height: posed.height });
    for (const [vi, deg] of cfg.views.entries()) {
      const a = (deg * Math.PI) / 180;
      const fh = posed.seat ? 1.45 : 2.3;
      const cam = new THREE.OrthographicCamera((-fh * 0.62) / 2, (fh * 0.62) / 2, fh / 2, -fh / 2, 0.1, 40);
      cam.position.set(Math.sin(a) * 10, fh / 2 - 0.05, Math.cos(a) * 10);
      cam.lookAt(0, fh / 2 - 0.05, 0);
      renderer.setViewport(pi * W, (rows - 1 - vi) * H, W, H);
      renderer.setScissor(pi * W, (rows - 1 - vi) * H, W, H);
      renderer.render(scene, cam);
    }
  }
  renderer.setScissorTest(false);
  const png = renderer.domElement.toDataURL('image/png').split(',')[1];
  return { png, rig: p.rig.kind, out, rest: p.restHeight };
};

/** 앉은 자세인가(그리기 틀 종류). */
export const isSeated = (pose) => POSES[pose].seat;

/**
 * 자세별 크기: 모든 시점에서 본 좌우 반폭(피벗 기준)과 키. 서 있는 자세는 standForward만큼 앞(트랙 쪽)에 선다
 * (앉았던 자리에서 일어나 발 위로 몸이 나온다). 피벗 = 앉은 골반(좌석 위).
 */
window.measurePerson = async function measurePerson(cfg) {
  const p = await loadPerson(cfg.url, cfg.height, cfg.headPitch);
  const out = {};
  for (const pose of cfg.poses) {
    const posed = applyPose(p, pose, isSeated(pose) ? 0 : cfg.standForward);
    let top = 0;
    const L = posed.local;
    // 시점마다 화면 가로(오른쪽 축) 범위.
    const span = cfg.views.map((deg) => {
      const a = (deg * Math.PI) / 180;
      const rx = Math.cos(a);
      const rz = -Math.sin(a);
      let lo = Infinity;
      let hi = -Infinity;
      for (let i = 0; i < L.length; i += 3) {
        const x = L[i] * rx + L[i + 2] * rz;
        lo = Math.min(lo, x);
        hi = Math.max(hi, x);
      }
      return [lo, hi];
    });
    for (let i = 1; i < L.length; i += 3) top = Math.max(top, L[i]);
    out[pose] = { span, top };
  }
  return { poses: out, rest: p.restHeight, rig: p.rig.kind };
};

/** 바탕색(빛 없음, 불투명). */
function albedoMaterial(std) {
  const m = new THREE.MeshBasicMaterial({ map: std.map ?? null, color: std.color?.clone() ?? new THREE.Color(1, 1, 1), side: THREE.DoubleSide });
  m.onBeforeCompile = (s) => {
    s.fragmentShader = replaceOnce(s.fragmentShader, '#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.a = 1.0;');
  };
  return m;
}

/**
 * 사람 기준 공간(= 이 장면의 월드) 노멀 + 윗옷 표시. 알파 = 0.002 + 윗옷 표시(덮인 곳 표시를 겸한다).
 * 윗옷 표시: (윗옷 부위 + 골반 부위) × 윗옷 대표색과 닮은 정도(색조·밝기 비) × (1 − 피부색 정도).
 * 닮은 정도로 어깨에 걸친 머리카락, 조끼 밖으로 나온 흰 소매 같은 다른 천은 빠진다.
 */
function normalMaskMaterial(std, topColor) {
  const m = new THREE.MeshNormalMaterial({ normalMap: std.normalMap ?? null, side: THREE.DoubleSide });
  if (std.normalScale) m.normalScale.copy(std.normalScale);
  m.defines = { ...(m.defines ?? {}), USE_UV: '' };
  m.onBeforeCompile = (s) => {
    s.uniforms.uAlbedo = { value: std.map ?? null };
    s.uniforms.uTopColor = { value: new THREE.Vector3(...topColor) };
    s.vertexShader =
      'attribute float aTop;\nattribute float aPel;\nvarying float vTop;\nvarying float vPel;\n' +
      replaceOnce(s.vertexShader, '#include <begin_vertex>', '#include <begin_vertex>\nvTop = aTop;\nvPel = aPel;');
    s.fragmentShader =
      'uniform sampler2D uAlbedo;\nuniform vec3 uTopColor;\nvarying float vTop;\nvarying float vPel;\n' +
      replaceOnce(
        s.fragmentShader,
        /}\s*$/,
        `
  vec3 c = pow(max(texture2D(uAlbedo, vUv).rgb, vec3(0.0)), vec3(1.0 / 2.2));
  float Y = dot(c, vec3(0.299, 0.587, 0.114));
  float Cb = 0.5 - 0.168736 * c.r - 0.331264 * c.g + 0.5 * c.b;
  float Cr = 0.5 + 0.5 * c.r - 0.418688 * c.g - 0.081312 * c.b;
  float skin = smoothstep(0.27, 0.31, Cb) * (1.0 - smoothstep(0.49, 0.53, Cb)) * smoothstep(0.51, 0.55, Cr) * (1.0 - smoothstep(0.68, 0.72, Cr)) * smoothstep(0.1, 0.2, Y);
  float Ym = dot(uTopColor, vec3(0.299, 0.587, 0.114));
  float chroma = length((c - Y) - (uTopColor - Ym));
  float ratio = abs(log((Y + 0.03) / (Ym + 0.03)));
  float like = (1.0 - smoothstep(0.07, 0.15, chroma)) * (1.0 - smoothstep(0.9, 1.4, ratio));
  float mask = clamp(vTop + vPel, 0.0, 1.0) * like * (1.0 - skin);
  vec3 nW = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
  gl_FragColor = vec4(nW, 0.002 + 0.996 * mask);
}`,
      );
  };
  return m;
}

/**
 * 한 사람을 자세 × 시점마다 굽는다. 프레임마다 window.saveFrame(pose, view, colorB64, normalB64)로 넘긴다.
 * cfg.rect = { sit: {hw, y0, y1}, stand: {...} } (m), cfg.frame = [폭, 높이] px, cfg.ss = 초표본 배율.
 */
window.bakePerson = async function bakePerson(cfg) {
  const t0 = performance.now();
  const p = await loadPerson(cfg.url, cfg.height, cfg.headPitch);
  const scene = new THREE.Scene();
  const holder = new THREE.Group();
  holder.matrixAutoUpdate = false;
  scene.add(holder);
  holder.add(p.root);
  const { top, pel } = garmentWeights(p);
  const topColor = cfg.topColor ?? topGarmentColor(p, top);
  p.skinned.geometry.setAttribute('aTop', new THREE.BufferAttribute(top, 1));
  p.skinned.geometry.setAttribute('aPel', new THREE.BufferAttribute(pel, 1));
  p.skinned.frustumCulled = false;
  const std = p.skinned.material;
  const albedo = albedoMaterial(std);
  const normal = normalMaskMaterial(std, topColor);
  const [FW, FH] = cfg.frame;
  const ss = cfg.ss;
  const NW = FW * ss;
  const NH = FH * ss;
  const rt = new THREE.WebGLRenderTarget(NW, NH, { type: THREE.FloatType, depthBuffer: true });
  const buf = new Float32Array(NW * NH * 4);
  renderer.setClearColor(0x000000, 0);
  const draw = (mat, cam) => {
    p.skinned.material = mat;
    renderer.setRenderTarget(rt);
    renderer.clear();
    renderer.render(scene, cam);
    renderer.readRenderTargetPixels(rt, 0, 0, NW, NH, buf);
  };
  const stats = {};
  for (const [qi, pose] of cfg.poses.entries()) {
    holder.matrix.identity();
    holder.updateMatrixWorld(true);
    const posed = applyPose(p, pose, isSeated(pose) ? 0 : cfg.standForward);
    holder.matrix.copy(posed.toLocal);
    holder.updateMatrixWorld(true);
    const r = cfg.rect[isSeated(pose) ? 'sit' : 'stand'];
    const cy = (r.y0 + r.y1) / 2;
    const cam = new THREE.OrthographicCamera(-r.w / 2, r.w / 2, (r.y1 - r.y0) / 2, -(r.y1 - r.y0) / 2, 0.1, 60);
    for (const [vi, deg] of cfg.views.entries()) {
      // 틀 가운데 = 오른쪽 축 위 cx[vi](시점마다 다르다: 앉으면 다리가 앞으로 나와 옆에서 보면 앞쪽으로 치우친다).
      const a = (deg * Math.PI) / 180;
      const cx = r.cx[vi];
      const ox = Math.cos(a) * cx;
      const oz = -Math.sin(a) * cx;
      cam.position.set(ox + Math.sin(a) * 25, cy, oz + Math.cos(a) * 25);
      cam.lookAt(ox, cy, oz);
      cam.updateMatrixWorld(true);
      // 색(프리멀티플라이 평균) → sRGB 8비트
      draw(albedo, cam);
      const color = new Uint8Array(FW * FH * 4);
      for (let y = 0; y < FH; y++) {
        for (let x = 0; x < FW; x++) {
          let al = 0, rr = 0, gg = 0, bb = 0;
          for (let dy = 0; dy < ss; dy++) {
            const row = NH - 1 - (y * ss + dy);
            for (let dx = 0; dx < ss; dx++) {
              const i = (row * NW + x * ss + dx) * 4;
              const sa = buf[i + 3];
              al += sa;
              rr += buf[i] * sa;
              gg += buf[i + 1] * sa;
              bb += buf[i + 2] * sa;
            }
          }
          const o = (y * FW + x) * 4;
          if (al > 0) {
            color[o] = Math.round(srgb(rr / al) * 255);
            color[o + 1] = Math.round(srgb(gg / al) * 255);
            color[o + 2] = Math.round(srgb(bb / al) * 255);
          }
          color[o + 3] = Math.round(Math.min(1, al / (ss * ss)) * 255);
        }
      }
      // 노멀(사람 기준) + 옷 표시
      draw(normal, cam);
      const nrm = new Uint8Array(FW * FH * 3);
      for (let y = 0; y < FH; y++) {
        for (let x = 0; x < FW; x++) {
          let nx = 0, ny = 0, nz = 0, mk = 0, c = 0;
          for (let dy = 0; dy < ss; dy++) {
            const row = NH - 1 - (y * ss + dy);
            for (let dx = 0; dx < ss; dx++) {
              const i = (row * NW + x * ss + dx) * 4;
              if (buf[i + 3] <= 0) continue;
              const len = Math.hypot(buf[i], buf[i + 1], buf[i + 2]);
              if (len <= 0) continue;
              nx += buf[i] / len;
              ny += buf[i + 1] / len;
              nz += buf[i + 2] / len;
              mk += (buf[i + 3] - 0.002) / 0.996;
              c++;
            }
          }
          const o = (y * FW + x) * 3;
          if (c === 0) {
            nrm[o] = 128;
            nrm[o + 1] = 128;
            nrm[o + 2] = 128;
            continue;
          }
          const l = Math.hypot(nx, ny, nz) || 1;
          const [u, v] = octEncode(nx / l, ny / l, nz / l);
          nrm[o] = Math.round((u * 0.5 + 0.5) * 255);
          nrm[o + 1] = Math.round((v * 0.5 + 0.5) * 255);
          nrm[o + 2] = Math.round(Math.min(1, Math.max(0, mk / c)) * 255);
        }
      }
      await window.saveFrame(qi, vi, toBase64(color), toBase64(nrm));
    }
    stats[pose] = { height: posed.height };
  }
  rt.dispose();
  return { rig: p.rig.kind, rest: p.restHeight, stats, topColor, seconds: (performance.now() - t0) / 1000 };
};

/** 뼈대 요약(이름·부모·역할). */
window.inspectRig = async function inspectRig(url) {
  const p = await loadPerson(url);
  const roleOf = new Map(Object.entries(p.rig.roles).map(([r, b]) => [b, r]));
  return {
    kind: p.rig.kind,
    bones: p.skeleton.bones.filter((b) => !/thumb|index|middle|ring|pinky|eye|mouth|jaw|brow|lid/i.test(b.name)).map((b) => `${b.name} <- ${b.parent?.name ?? '-'} ${roleOf.get(b) ?? ''}`),
  };
};

window.bakeReady = true;
