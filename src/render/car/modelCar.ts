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
  /** 바퀴 노드 이름: 앞왼쪽, 앞오른쪽, 뒤왼쪽, 뒤오른쪽(차 기준). */
  wheels: readonly [string, string, string, string];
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

/** 바퀴 묶음의 실제 중심(지오메트리 경계상자 중심, 부모 좌표). */
function centerIn(parent: Object3D, node: Object3D): Vector3 {
  parent.updateMatrixWorld(true);
  const box = new Box3().setFromObject(node);
  const c = box.getCenter(new Vector3());
  return parent.worldToLocal(c);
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
  const named = fit.wheels.map((name) => {
    const n = scene.getObjectByName(name);
    if (!n) throw new Error(`${car.id}: 바퀴 노드 '${name}' 없음`);
    return n;
  });
  let forward = fit.forward;
  if (!forward) {
    // 뒷바퀴 → 앞바퀴 방향이 차의 앞
    const c = named.map((n) => centerIn(holder, n));
    const dx = (c[0]!.x + c[1]!.x - c[2]!.x - c[3]!.x) / 2;
    const dz = (c[0]!.z + c[1]!.z - c[2]!.z - c[3]!.z) / 2;
    forward = Math.abs(dz) >= Math.abs(dx) ? (dz > 0 ? '+z' : '-z') : dx > 0 ? '+x' : '-x';
  }
  holder.rotation.y = forwardYaw(forward);
  holder.updateMatrixWorld(true);

  // 회전 뒤 경계상자와 축 위치로 크기·위치 맞추기
  const box = new Box3().setFromObject(holder);
  const wheelNodes = named;
  const wheelCenters = wheelNodes.map((n) => centerIn(holder, n));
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

  // 바퀴: 차체(롤·피치) 밖의 피벗에 매단다 → 회전(x)·조향(y)·서스펜션(높이)
  const pivots: Group[] = [];
  const placements: WheelPlacement[] = [];
  root.updateMatrixWorld(true);
  wheelNodes.forEach((node, i) => {
    const c = centerIn(root, node);
    const pivot = new Group();
    pivot.position.copy(c);
    root.add(pivot);
    root.updateMatrixWorld(true);
    pivot.attach(node);
    pivots.push(pivot);
    const size = new Box3().setFromObject(node).getSize(new Vector3());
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
    if (phys.transmission > 0 || /glass|window/i.test(m.name)) {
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
  for (const p of pivots) mergeByMaterial(p);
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
    // 실사 바퀴는 스포크 모양을 몰라 흐린 원판을 쓰지 않는다(spinRate 무시, 인터페이스만 맞춤).
    updateWheels(spin, steer, drop) {
      for (let i = 0; i < 4; i++) {
        const p = pivots[i]!;
        p.rotation.set(spin[i]!, steer[i]!, 0, 'YXZ');
        p.position.y = baseY[i]! + drop[i]!;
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
