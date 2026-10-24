import {
  Box3,
  Color,
  Group,
  Float32BufferAttribute,
  Matrix4,
  type BufferGeometry,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  PlaneGeometry,
  Vector3,
  type Material,
  type MeshStandardMaterial,
  type Object3D,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import type { CarSpec } from '../../sim/vehicle/types';
import { patchMaterial } from '../core/materialPatch';
import type { BodyLights } from './bodyMaterial';
import { bodyFrame, type WheelPlacement } from './bodyGeometry';
import { contactShadowTexture, type CarModel } from './buildCar';
import { forwardYaw, fitTransform, type ForwardAxis } from './modelFit';
import { bodySpecFor } from './specs';

/** 실사 모델 한 대를 게임에 맞추는 설정. 재질 이름은 정규식 문자열. */
export interface ModelFit {
  url: string;
  /** 모델의 앞 방향. 없으면 앞·뒤 바퀴 위치로 알아낸다. */
  forward?: ForwardAxis;
  /** 바퀴 노드 이름: 앞왼쪽, 앞오른쪽, 뒤왼쪽, 뒤오른쪽(차 기준). 없으면 타이어 재질로 자동으로 찾는다. */
  wheels?: readonly [string, string, string, string];
  /** 자동 찾기용 타이어 재질 이름(정규식). 기본 tire|tyre. */
  tire?: string;
  paint?: string;
  brake?: string;
  head?: string;
}

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);

/** 페인트 반사 강조(직접 만든 차체와 같은 방식). */
const ENV_BOOST = /* glsl */ `
#if defined( USE_ENVMAP ) && defined( RE_IndirectSpecular )
  radiance *= 1.6;
  #ifdef USE_CLEARCOAT
    clearcoatRadiance *= 1.6;
  #endif
#endif
`;

function forEachMaterial(root: Object3D, fn: (m: Material, mesh: Mesh) => void): void {
  root.traverse((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of mats) fn(m, mesh);
  });
}

/**
 * 압축(meshopt 양자화) 모델은 정점 속성이 정수(정규화)로 들어 있어, 위치를 구워 넣으면 범위를 넘어 잘린다.
 * 모두 실수 배열로 바꿔 둔다.
 */
function toFloat(g: BufferGeometry): BufferGeometry {
  for (const [name, attr] of Object.entries(g.attributes)) {
    if (attr.array instanceof Float32Array && !attr.normalized && !(attr as { isInterleavedBufferAttribute?: boolean }).isInterleavedBufferAttribute) continue;
    const n = attr.count;
    const size = attr.itemSize;
    const out = new Float32Array(n * size);
    for (let i = 0; i < n; i++) {
      out[i * size] = attr.getX(i);
      if (size > 1) out[i * size + 1] = attr.getY(i);
      if (size > 2) out[i * size + 2] = attr.getZ(i);
      if (size > 3) out[i * size + 3] = attr.getW(i);
    }
    g.setAttribute(name, new Float32BufferAttribute(out, size));
  }
  return g;
}

/**
 * 그리기 횟수 줄이기: group 아래 메시들을 같은 재질·같은 속성 구성끼리 하나로 합친다(위치는 group 기준으로 굽는다).
 * 합친 메시는 group 바로 아래에 두고, 원래 노드는 지운다.
 */
function mergeByMaterial(group: Object3D): void {
  group.updateMatrixWorld(true);
  const inv = new Matrix4().copy(group.matrixWorld).invert();
  const buckets = new Map<string, { material: Material; geos: BufferGeometry[] }>();
  const meshes: Mesh[] = [];
  group.traverse((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh || Array.isArray(mesh.material)) return;
    meshes.push(mesh);
  });
  for (const mesh of meshes) {
    const g = toFloat(mesh.geometry.clone());
    const bake = new Matrix4().multiplyMatrices(inv, mesh.matrixWorld);
    g.applyMatrix4(bake);
    // 거울상(음수 배율) 부품은 three가 그릴 때 앞면 방향을 뒤집어 주는데, 위치를 구워 넣으면 그 정보가 사라진다.
    // 삼각형 감김 순서를 직접 뒤집어 바깥면이 계속 앞면이 되게 한다.
    if (bake.determinant() < 0) {
      if (!g.index) g.setIndex(Array.from({ length: g.attributes['position']!.count }, (_, i) => i));
      const idx = g.index!;
      for (let i = 0; i < idx.count; i += 3) {
        const b = idx.getX(i + 1);
        idx.setX(i + 1, idx.getX(i + 2));
        idx.setX(i + 2, b);
      }
    }
    for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'tangent', 'color'].includes(name)) g.deleteAttribute(name);
    g.morphAttributes = {};
    const mat = mesh.material as Material;
    const key = `${mat.uuid}|${Object.keys(g.attributes).sort().join(',')}|${g.index ? 'i' : 'n'}`;
    if (!g.index) g.setIndex(Array.from({ length: g.attributes['position']!.count }, (_, i) => i));
    let b = buckets.get(key);
    if (!b) buckets.set(key, (b = { material: mat, geos: [] }));
    b.geos.push(g);
  }
  if (meshes.length <= buckets.size) return;
  for (const mesh of meshes) mesh.removeFromParent();
  // 비어 버린 묶음 노드 정리
  for (const child of [...group.children]) {
    let empty = true;
    child.traverse((o) => {
      if ((o as Mesh).isMesh) empty = false;
    });
    if (empty) child.removeFromParent();
  }
  for (const { material, geos } of buckets.values()) {
    const merged = geos.length === 1 ? geos[0]! : mergeGeometries(geos, false);
    if (!merged) continue;
    for (const g of geos) if (g !== merged) g.dispose();
    const m = new Mesh(merged, material);
    m.castShadow = true;
    m.receiveShadow = true;
    group.add(m);
  }
}


interface WheelParts {
  /** 굴러가는 부품(타이어·림·디스크). */
  spin: Object3D[];
  /** 조향만 따라가는 부품(캘리퍼). */
  fixed: Object3D[];
}

function groupBox(parts: readonly Object3D[]): Box3 {
  const box = new Box3();
  for (const p of parts) box.expandByObject(p);
  return box;
}

/** 부품 묶음의 경계상자 중심(parent 좌표). */
function groupCenter(parent: Object3D, parts: readonly Object3D[]): Vector3 {
  parent.updateMatrixWorld(true);
  return parent.worldToLocal(groupBox(parts).getCenter(new Vector3()));
}

function groupSize(parts: readonly Object3D[]): Vector3 {
  return groupBox(parts).getSize(new Vector3());
}

function namedWheels(scene: Object3D, names: readonly string[], id: string): { wheels: WheelParts[]; forward?: ForwardAxis } {
  const wheels = names.map((name) => {
    const n = scene.getObjectByName(name);
    if (!n) throw new Error(`${id}: 바퀴 노드 '${name}' 없음`);
    return { spin: [n], fixed: [] };
  });
  // 이름 순서(앞왼·앞오·뒤왼·뒤오)로 앞 방향을 알 수 있다.
  return { wheels, forward: frontFromNamed(scene, wheels) };
}

function frontFromNamed(scene: Object3D, w: WheelParts[]): ForwardAxis {
  scene.updateMatrixWorld(true);
  const c = w.map((x) => groupBox(x.spin).getCenter(new Vector3()));
  const dx = (c[0]!.x + c[1]!.x - c[2]!.x - c[3]!.x) / 2;
  const dz = (c[0]!.z + c[1]!.z - c[2]!.z - c[3]!.z) / 2;
  return Math.abs(dz) >= Math.abs(dx) ? (dz > 0 ? '+z' : '-z') : dx > 0 ? '+x' : '-x';
}

/**
 * 타이어 재질 메시 4개를 바퀴로 보고, 각 타이어 원통 안에 중심이 있는 부품을 그 바퀴에 묶는다.
 * 캘리퍼(재질 이름 calip)는 돌지 않는 부품으로 따로 둔다. 앞뒤는 불빛 재질(빨강 = 뒤)로 정한다.
 */
function autoWheels(holder: Object3D, scene: Object3D, tireRe: RegExp, id: string): { wheels: WheelParts[]; forward?: ForwardAxis } {
  holder.updateMatrixWorld(true);
  const meshes: Mesh[] = [];
  scene.traverse((o) => {
    if ((o as Mesh).isMesh) meshes.push(o as Mesh);
  });
  const matName = (m: Mesh) => (Array.isArray(m.material) ? m.material.map((x) => x.name).join(' ') : m.material.name);
  // 재질 이름이나 노드 이름(부모 2단계까지)에 타이어·바퀴 표시가 있으면 바퀴 부품으로 본다.
  const nodeName = (m: Object3D) => `${m.name} ${m.parent?.name ?? ''} ${m.parent?.parent?.name ?? ''}`;
  const tires = meshes.filter((m) => tireRe.test(matName(m)) || tireRe.test(nodeName(m)));
  if (tires.length < 4) throw new Error(`${id}: 타이어 메시를 4개 못 찾음(${tires.length})`);
  // 타이어가 여럿으로 쪼개져 있으면 위치로 4묶음으로 모은다.
  const boxes = tires.map((t) => new Box3().setFromObject(t));
  const centers = boxes.map((b) => b.getCenter(new Vector3()));
  const all = new Box3();
  for (const b of boxes) all.union(b);
  const mid = all.getCenter(new Vector3());
  const sizeAll = all.getSize(new Vector3());
  const longIsZ = sizeAll.z >= sizeAll.x;
  const groups = new Map<string, number[]>();
  centers.forEach((c, i) => {
    const key = `${(longIsZ ? c.z : c.x) > (longIsZ ? mid.z : mid.x) ? 'a' : 'b'}${(longIsZ ? c.x : c.z) > (longIsZ ? mid.x : mid.z) ? 'l' : 'r'}`;
    const g = groups.get(key) ?? [];
    g.push(i);
    groups.set(key, g);
  });
  if (groups.size !== 4) throw new Error(`${id}: 바퀴 4개로 나누지 못함`);
  const wheels: WheelParts[] = [];
  for (const idx of groups.values()) {
    const box = new Box3();
    for (const i of idx) box.union(boxes[i]!);
    const c = box.getCenter(new Vector3());
    const size = box.getSize(new Vector3());
    const across = longIsZ ? 'x' : 'z';
    const r = Math.max(size.y, longIsZ ? size.z : size.x) / 2;
    const halfW = size[across] / 2;
    const spin: Object3D[] = idx.map((i) => tires[i]!);
    const fixed: Object3D[] = [];
    for (const m of meshes) {
      if (spin.includes(m)) continue;
      const b = new Box3().setFromObject(m);
      const mc = b.getCenter(new Vector3());
      const ms = b.getSize(new Vector3());
      const along = longIsZ ? mc.z - c.z : mc.x - c.x;
      const radial = Math.hypot(mc.y - c.y, along);
      const lateral = Math.abs(mc[across] - c[across]);
      if (radial > r * 0.9 || lateral > halfW + r * 0.35 || Math.max(ms.y, longIsZ ? ms.z : ms.x) > r * 2.2) continue;
      (/calip/i.test(matName(m)) ? fixed : spin).push(m);
    }
    wheels.push({ spin, fixed });
  }
  // 앞뒤: 빨간 불빛 재질이 모인 쪽이 뒤
  let forward: ForwardAxis | undefined;
  const red = meshes.filter((m) => /red|tail|brake/i.test(matName(m)) && /light|lamp|glass/i.test(matName(m)));
  if (red.length) {
    const rc = groupBox(red).getCenter(new Vector3());
    const towardRear = longIsZ ? rc.z - mid.z : rc.x - mid.x;
    forward = longIsZ ? (towardRear > 0 ? '-z' : '+z') : towardRear > 0 ? '-x' : '+x';
  }
  return { wheels, forward };
}

/** 앞 방향 단서가 없으면 바퀴 배치의 긴 축을 앞으로 본다(앞뒤는 알 수 없으니 +쪽). */
function frontFromWheels(holder: Object3D, wheels: WheelParts[]): ForwardAxis {
  const box = new Box3();
  for (const w of wheels) box.union(groupBox(w.spin));
  const s = box.getSize(new Vector3());
  void holder;
  return s.z >= s.x ? '+z' : '+x';
}

/** 회전을 마친 holder 좌표에서 앞왼쪽·앞오른쪽·뒤왼쪽·뒤오른쪽 순서로 정렬(+Z 앞, +X 왼쪽). */
function orderWheels(holder: Object3D, wheels: WheelParts[]): WheelParts[] {
  holder.updateMatrixWorld(true);
  const withC = wheels.map((w) => ({ w, c: groupCenter(holder, w.spin) }));
  withC.sort((a, b) => b.c.z - a.c.z);
  const fronts = withC.slice(0, 2).sort((a, b) => b.c.x - a.c.x);
  const rears = withC.slice(2).sort((a, b) => b.c.x - a.c.x);
  return [...fronts, ...rears].map((x) => x.w);
}

/**
 * 실사 glTF 차 → CarModel(직접 만든 차와 같은 인터페이스). 앞을 +Z로 돌리고, 길이를 스펙에 맞추고,
 * 바퀴는 회전·조향축(피벗)에 다시 매달고, 페인트·유리·불빛 재질을 게임에 맞게 손본다.
 */
export async function loadModelCar(car: CarSpec, fit: ModelFit, paint?: number): Promise<CarModel> {
  const gltf = await loader.loadAsync(fit.url);
  const scene = gltf.scene;
  const root = new Group();
  root.name = `car:${car.id}:model`;
  const body = new Group();
  root.add(body);
  const holder = new Group();
  holder.add(scene);
  holder.updateMatrixWorld(true);
  // 바퀴 찾기: 이름이 주어지면 그 노드, 아니면 타이어 재질 메시 4개와 그 원통 안의 부품(림·디스크·캘리퍼)
  const rig = fit.wheels ? namedWheels(scene, fit.wheels, car.id) : autoWheels(holder, scene, fit.tire ? new RegExp(fit.tire, 'i') : /tire|tyre/i, car.id);
  let forward = fit.forward;
  if (!forward) forward = rig.forward ?? frontFromWheels(holder, rig.wheels);
  holder.rotation.y = forwardYaw(forward);
  holder.updateMatrixWorld(true);
  // 회전 뒤 좌표로 앞왼쪽·앞오른쪽·뒤왼쪽·뒤오른쪽 순서를 다시 정한다(+Z 앞, +X 왼쪽).
  const ordered = orderWheels(holder, rig.wheels);

  // 회전 뒤 경계상자와 축 위치로 크기·위치 맞추기
  const box = new Box3().setFromObject(holder);
  const wheelCenters = ordered.map((w) => groupCenter(holder, w.spin));
  const front = (wheelCenters[0]!.z + wheelCenters[1]!.z) / 2;
  const rear = (wheelCenters[2]!.z + wheelCenters[3]!.z) / 2;
  const f = bodyFrame(car, bodySpecFor(car));
  const t = fitTransform(
    { minX: box.min.x, maxX: box.max.x, minY: box.min.y, maxY: box.max.y, minZ: box.min.z, maxZ: box.max.z },
    { front, rear },
    { length: car.dims.length, axleFront: f.axleFront, axleRear: f.axleRear },
  );
  holder.scale.setScalar(t.scale);
  holder.position.set(t.x, t.y, t.z);
  body.add(holder);
  body.updateMatrixWorld(true);

  // 바퀴: 차체(롤·피치) 밖에 조향 피벗(y) → 그 안에 회전 피벗(x). 캘리퍼는 돌지 않게 조향 피벗에 바로 붙인다.
  const pivots: Group[] = [];
  const spinners: Group[] = [];
  const placements: WheelPlacement[] = [];
  root.updateMatrixWorld(true);
  ordered.forEach((w, i) => {
    const c = groupCenter(root, w.spin);
    const steer = new Group();
    steer.position.copy(c);
    root.add(steer);
    const spin = new Group();
    steer.add(spin);
    root.updateMatrixWorld(true);
    for (const part of w.spin) spin.attach(part);
    for (const part of w.fixed) steer.attach(part);
    pivots.push(steer);
    spinners.push(spin);
    const size = groupSize(w.spin);
    placements.push({ x: c.x, y: c.y, z: c.z, radius: Math.max(size.y, size.z) / 2, width: size.x, front: i < 2 });
  });
  const baseY = pivots.map((p) => p.position.y);

  // 재질 손보기
  const paintRe = fit.paint ? new RegExp(fit.paint, 'i') : /paint|body/i;
  const brakeRe = fit.brake ? new RegExp(fit.brake, 'i') : /tail|brake|rear.?light/i;
  const headRe = fit.head ? new RegExp(fit.head, 'i') : /head.?light|projector|front.?light|drl/i;
  const brakeMats: MeshStandardMaterial[] = [];
  const headMats: MeshStandardMaterial[] = [];
  const replaced = new Map<Material, Material>();
  const materials = new Set<Material>();
  forEachMaterial(root, (m, mesh) => {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    const std = m as MeshStandardMaterial;
    if (paintRe.test(m.name) && !replaced.has(m)) {
      const p = new MeshPhysicalMaterial({
        name: m.name,
        color: paint !== undefined ? new Color(paint) : std.color?.clone() ?? new Color(0xffffff),
        metalness: 0.45,
        roughness: 0.32,
        clearcoat: 1,
        clearcoatRoughness: 0.03,
        normalMap: std.normalMap ?? null,
      });
      patchMaterial(p, { key: 'apex-model-paint', fragmentAfter: [['#include <lights_fragment_maps>', ENV_BOOST]] });
      replaced.set(m, p);
    }
    const phys = m as MeshPhysicalMaterial;
    if (phys.transmission > 0 || (/window|windshield/i.test(m.name) && !/surround|frame/i.test(m.name))) {
      // 투과(굴절) 재질은 화면을 한 번 더 그려 무거우므로 반투명 반사 유리로 바꾼다.
      phys.transmission = 0;
      phys.transparent = true;
      phys.opacity = Math.min(phys.opacity, 0.42);
      phys.roughness = 0.04;
      phys.depthWrite = false;
    }
    if (brakeRe.test(m.name)) brakeMats.push(std);
    else if (headRe.test(m.name)) headMats.push(std);
  });
  root.traverse((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh) return;
    if (Array.isArray(mesh.material)) mesh.material = mesh.material.map((m) => replaced.get(m) ?? m);
    else mesh.material = replaced.get(mesh.material) ?? mesh.material;
  });
  forEachMaterial(root, (m) => materials.add(m));
  // 차체(바퀴 뺀 나머지)와 바퀴마다 같은 재질끼리 합쳐 그리기 횟수를 줄인다.
  mergeByMaterial(holder);
  for (const p of spinners) mergeByMaterial(p);
  materials.clear();
  forEachMaterial(root, (m) => materials.add(m));
  for (const m of brakeMats) m.emissive?.set(0xff1a1a);
  for (const m of headMats) m.emissive?.set(0xf2f6ff);

  // 접지 그림자
  const shadowTex = contactShadowTexture();
  let shadowGeo: PlaneGeometry | undefined;
  let shadowMat: MeshBasicMaterial | undefined;
  if (shadowTex) {
    shadowMat = new MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, opacity: 0.82, color: 0x000000 });
    shadowGeo = new PlaneGeometry(car.dims.width + 0.45, car.dims.length + 0.5).rotateX(-Math.PI / 2);
    const shadow = new Mesh(shadowGeo, shadowMat);
    shadow.position.set(0, 0.025, (f.zFront + f.zRear) / 2);
    shadow.renderOrder = 1;
    root.add(shadow);
  }

  const exhausts = [new Vector3(0.22, 0.32, f.zRear + 0.05), new Vector3(-0.22, 0.32, f.zRear + 0.05)];
  return {
    root,
    body,
    spec: bodySpecFor(car),
    wheels: placements,
    exhausts,
    updateWheels(spin, steer, drop) {
      for (let i = 0; i < 4; i++) {
        const p = pivots[i]!;
        p.rotation.y = steer[i]!;
        p.position.y = baseY[i]! + drop[i]!;
        spinners[i]!.rotation.x = spin[i]!;
      }
    },
    setLights(l: BodyLights) {
      for (const m of brakeMats) m.emissiveIntensity = 0.5 + l.brake * 3 + l.headlights * 0.6;
      for (const m of headMats) m.emissiveIntensity = l.drl * 0.4 + l.headlights * 4;
    },
    dispose() {
      root.traverse((o) => (o as Mesh).geometry?.dispose());
      for (const m of materials) m.dispose();
      shadowGeo?.dispose();
      shadowMat?.dispose();
    },
  };
}
