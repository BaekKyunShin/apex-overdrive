import {
  BoxGeometry,
  BufferGeometry,
  CircleGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Quaternion,
  Vector3,
  type Material,
} from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Conditions } from '../../../data/conditions';
import { CITY_OVERPASS } from '../../../data/tracks/city';
import type { TrackDef } from '../../../data/tracks/types';
import type { Track } from '../../../sim/track/track';
import type { QualitySettings } from '../../core/quality';
import { buildTerrainGeometry, buildWater, createPavementMaterial } from '../terrain';
import { buildingInstances, createBuildingMaterial } from './buildingMaterial';
import { planCity, type CityPlan, type LampSpot } from './cityPlan';
import { buildVenue } from './venue';
import { planStreetProps } from './propsPlan';
import { buildStreetProps } from './streetProps';

export interface Scenery {
  group: Group;
  /** 반사맵에 같이 구울 주변 실루엣(원점 기준). */
  bakeProps: Group;
  lamps: readonly LampSpot[];
  plan: CityPlan;
  applyConditions(c: Conditions): void;
  dispose(): void;
}

const m4 = new Matrix4();
const q = new Quaternion();
const v = new Vector3();
const sc = new Vector3();
const SHOW_SIMPLE_TREES = false;
const UP = new Vector3(0, 1, 0);

function placed(geo: BufferGeometry, x: number, y: number, z: number, yaw: number): BufferGeometry {
  q.setFromAxisAngle(UP, yaw);
  m4.compose(v.set(x, y, z), q, sc.set(1, 1, 1));
  return geo.applyMatrix4(m4);
}

function merge(parts: BufferGeometry[]): BufferGeometry {
  const clean = parts.map((g) => {
    const n = g.index ? g.toNonIndexed() : g;
    n.deleteAttribute('uv');
    return n;
  });
  const m = mergeGeometries(clean, false);
  if (!m) throw new Error('city: 지오메트리 병합 실패');
  m.computeBoundingSphere();
  return m;
}

export function buildCityScenery(track: Track, def: TrackDef, quality: QualitySettings, seed: number): Scenery {
  const plan = planCity(track, def, CITY_OVERPASS, seed, quality.sceneryDensity);
  const group = new Group();
  group.name = 'city';
  const materials: Material[] = [];
  const geometries: BufferGeometry[] = [];
  const add = <T extends Mesh | InstancedMesh>(m: T, cast = true, receive = true): T => {
    m.castShadow = cast;
    m.receiveShadow = receive;
    group.add(m);
    geometries.push(m.geometry);
    return m;
  };

  // 보도 소품: 신호등·보도 가로등·벤치·화분·소화전·볼라드·휴지통·표지판(배치 메시 2개 + 밤 불빛 웅덩이).
  const streetProps = buildStreetProps(planStreetProps(track, def, plan, CITY_OVERPASS, seed, quality.sceneryDensity));
  group.add(streetProps.group);

  // 지면: 도로 높이를 따르는 격자. 도로·런오프 아래는 0.45m 더 낮춰 겹침을 피한다.
  const { minX, maxX, minZ, maxZ } = plan.bounds;
  const near = plan.near;
  const heightAt = (x: number, z: number): number => {
    const h = plan.groundAt(x, z);
    const cx = Math.floor((x - near.x0) / near.cell);
    const cz = Math.floor((z - near.z0) / near.cell);
    if (cx < 0 || cz < 0 || cx >= near.nx || cz >= near.nz) return h;
    const i = near.index[cz * near.nx + cx]!;
    if (i < 0) return h;
    const lat = (x - track.px[i]!) * track.lx[i]! + (z - track.pz[i]!) * track.lz[i]!;
    const inside = lat < track.wallLeft[i]! + 0.6 && lat > -(track.wallRight[i]! + 0.6);
    return inside ? h - 0.45 : h;
  };
  const pavement = createPavementMaterial();
  materials.push(pavement);
  add(new Mesh(buildTerrainGeometry(minX - 1100, minZ - 1100, maxX + 1100, maxZ + 1100, 12, heightAt), pavement), false, true);

  // 바다 + 안벽
  let seaMaxZ = -Infinity;
  for (const [, z] of plan.seaEdge) seaMaxZ = Math.max(seaMaxZ, z);
  const water = buildWater(minX - 4000, minZ - 6000, maxX + 4000, seaMaxZ + 40, -1.2);
  materials.push(water.material as Material);
  add(water, false, true);
  const concrete = new MeshStandardMaterial({ color: 0x8e9196, roughness: 0.9 });
  materials.push(concrete);
  {
    const pos: number[] = [];
    const idx: number[] = [];
    plan.seaEdge.forEach(([x, z], k) => {
      const top = Math.max(0.2, plan.groundAt(x, z + 6) + 0.05);
      pos.push(x, top, z, x, -4, z);
      if (k > 0) {
        const a = (k - 1) * 2;
        idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
      }
    });
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    const quay = new Mesh(g, new MeshStandardMaterial({ color: 0x7c7f84, roughness: 0.92, side: DoubleSide }));
    materials.push(quay.material as Material);
    add(quay, false, true);
  }

  // 건물(가까운 것 + 먼 스카이라인)
  const buildingMat = createBuildingMaterial();
  materials.push(buildingMat);
  add(buildingInstances(plan.buildings, buildingMat), true, true);
  add(buildingInstances(plan.skyline, buildingMat), false, false);

  // 가로등: 기둥+팔(금속) / 머리(발광)
  const metal = new MeshStandardMaterial({ color: 0x4a4f57, roughness: 0.45, metalness: 0.7 });
  const lampHead = new MeshStandardMaterial({ color: 0x222428, emissive: new Color(1, 0.86, 0.66), emissiveIntensity: 0, roughness: 0.4 });
  materials.push(metal, lampHead);
  {
    const pole = merge([
      new CylinderGeometry(0.1, 0.16, 9, 10).translate(0, 4.5, 0),
      new BoxGeometry(0.12, 0.12, 3.3).translate(0, 8.85, 1.6),
      new CylinderGeometry(0.22, 0.26, 0.5, 10).translate(0, 0.25, 0),
    ]);
    const head = merge([new BoxGeometry(0.42, 0.14, 0.95).translate(0, 8.76, 3.15)]);
    const poles = new InstancedMesh(pole, metal, plan.lamps.length);
    const heads = new InstancedMesh(head, lampHead, plan.lamps.length);
    plan.lamps.forEach((l, i) => {
      q.setFromAxisAngle(UP, l.yaw);
      m4.compose(v.set(l.x, l.y, l.z), q, sc.set(1, 1, 1));
      poles.setMatrixAt(i, m4);
      heads.setMatrixAt(i, m4);
    });
    poles.computeBoundingSphere();
    heads.computeBoundingSphere();
    add(poles, true, false);
    add(heads, false, false);
  }

  // 가로수: 단순 도형 나무는 실사 장면에서 장난감처럼 보여 끈다(실사 나무 모델로 바꿀 때까지).
  if (plan.trees.length && SHOW_SIMPLE_TREES) {
    const trunkMat = new MeshStandardMaterial({ color: 0x4a3626, roughness: 0.9 });
    const leafMat = new MeshStandardMaterial({ color: 0xffffff, roughness: 0.85 });
    materials.push(trunkMat, leafMat);
    const crown = mergeVertices(new IcosahedronGeometry(2.3, 2).deleteAttribute('normal').deleteAttribute('uv'));
    const cp = crown.getAttribute('position');
    for (let i = 0; i < cp.count; i++) {
      const k = 1 + 0.18 * Math.sin(cp.getX(i) * 3.1 + cp.getZ(i) * 2.3) * Math.cos(cp.getY(i) * 2.7);
      cp.setXYZ(i, cp.getX(i) * k, cp.getY(i) * k * 0.9, cp.getZ(i) * k);
    }
    crown.computeVertexNormals();
    crown.translate(0, 5.2, 0);
    const trunk = new CylinderGeometry(0.16, 0.26, 3.6, 7).translate(0, 1.8, 0);
    const trunks = new InstancedMesh(trunk, trunkMat, plan.trees.length);
    const crowns = new InstancedMesh(crown, leafMat, plan.trees.length);
    const leaf = new Color();
    plan.trees.forEach((t, i) => {
      q.setFromAxisAngle(UP, t.x * 0.37);
      m4.compose(v.set(t.x, t.y, t.z), q, sc.set(t.scale, t.scale, t.scale));
      trunks.setMatrixAt(i, m4);
      crowns.setMatrixAt(i, m4);
      leaf.setHSL(0.27 + 0.06 * Math.sin(t.z), 0.45, 0.2 + 0.06 * Math.cos(t.x));
      crowns.setColorAt(i, leaf);
    });
    trunks.computeBoundingSphere();
    crowns.computeBoundingSphere();
    add(trunks);
    add(crowns);
  }

  // 고가도로·관중석·출발 게이트·피트 건물: 실사 재질 구조물(venue.ts). 재질 하나로 그리기 3회 + 관중 인스턴싱 1회.
  const venue = buildVenue(track, def, plan, CITY_OVERPASS, seed);
  for (const m of venue.meshes) add(m, m.castShadow, m.receiveShadow);
  materials.push(...venue.materials);

  // 반사맵용 주변 실루엣(원점 둘레의 건물 고리 + 바닥)
  const bakeProps = new Group();
  const bakeWin = new MeshStandardMaterial({ color: 0x2b3038, roughness: 0.6, emissive: new Color(1, 0.82, 0.6), emissiveIntensity: 0 });
  const bakeGround = new MeshStandardMaterial({ color: 0x3a3c40, roughness: 0.95 });
  materials.push(bakeWin, bakeGround);
  {
    const boxes: BufferGeometry[] = [];
    for (let k = 0; k < 44; k++) {
      const a = (k / 44) * Math.PI * 2 + Math.sin(k * 7.1) * 0.05;
      const r = 70 + ((k * 37) % 9) * 22;
      const h = 18 + ((k * 53) % 11) * 11;
      const w = 18 + ((k * 29) % 5) * 7;
      boxes.push(placed(new BoxGeometry(w, h, w).translate(0, h / 2, 0), Math.sin(a) * r, -1, Math.cos(a) * r, a));
    }
    bakeProps.add(new Mesh(merge(boxes), bakeWin));
    const ground = new Mesh(new CircleGeometry(800, 32).rotateX(-Math.PI / 2), bakeGround);
    bakeProps.add(ground);
  }

  return {
    group,
    bakeProps,
    lamps: plan.lamps,
    plan,
    applyConditions(c: Conditions) {
      streetProps.applyConditions(c);
      lampHead.emissiveIntensity = c.streetLights * 9;
      bakeWin.emissiveIntensity = c.windowLights * 0.16;
      bakeWin.color.set(c.time === 'night' ? 0x15181d : 0x4a5160);
    },
    dispose() {
      streetProps.dispose();
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
      venue.dispose();
    },
  };
}
