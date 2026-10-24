import { BufferGeometry, Float32BufferAttribute, Uint32BufferAttribute } from 'three';
import type { CarSpec } from '../../sim/vehicle/types';
import type { BodySpec, EndRound } from './bodySpec';
import { Profile } from './profile';

export interface BodyFrame {
  zRear: number;
  zFront: number;
  length: number;
  halfWidth: number;
  axleFront: number;
  axleRear: number;
  wheelY: number;
  /** 바퀴 아치 반지름(바퀴 + 틈). */
  archR: number;
}

/** 차 치수·무게 배분 → 모델 좌표의 축·끝 위치(원점 = 무게중심 아래). */
export function bodyFrame(car: CarSpec, spec: BodySpec): BodyFrame {
  const d = car.dims;
  const axleFront = d.wheelbase * (1 - car.weightFront);
  const axleRear = -d.wheelbase * car.weightFront;
  const zFront = axleFront + spec.frontOverhang;
  return {
    zRear: zFront - d.length,
    zFront,
    length: d.length,
    halfWidth: d.width / 2,
    axleFront,
    axleRear,
    wheelY: d.wheelRadius,
    archR: d.wheelRadius + spec.archGap,
  };
}

interface Profiles {
  top: Profile;
  roofEdge: Profile;
  belt: Profile;
  mid: Profile;
  bottom: Profile;
  wBody: Profile;
  wBelt: Profile;
  wRoof: Profile;
  wLow: Profile;
  crease?: Profile;
}

function makeProfiles(spec: BodySpec): Profiles {
  const p = spec.profiles;
  return {
    top: new Profile(p.top),
    roofEdge: new Profile(p.roofEdge),
    belt: new Profile(p.belt),
    mid: new Profile(p.mid),
    bottom: new Profile(p.bottom),
    wBody: new Profile(p.wBody),
    wBelt: new Profile(p.wBelt),
    wRoof: new Profile(p.wRoof),
    wLow: new Profile(p.wLow),
    crease: spec.shoulderCrease ? new Profile(spec.shoulderCrease) : undefined,
  };
}

/** 평면도 끝 둥글림 배수: 끝에서 거리 u가 radius 이상이면 1, 끝(u=0)에서 0. */
function endFactor(u: number, e: EndRound): number {
  if (u >= e.radius) return 1;
  if (u <= 0) return 0;
  const k = (e.radius - u) / e.radius;
  return Math.pow(1 - Math.pow(k, e.power), 1 / e.power);
}

/** 바퀴 아치 위 펜더 부풂(반폭 비율): 축에서 최대, 아치 1.6배 거리에서 0. */
function flareAt(z: number, f: BodyFrame, spec: BodySpec): number {
  let flare = 0;
  for (const axle of [f.axleFront, f.axleRear]) {
    const s = Math.abs(z - axle) / (f.archR * 1.6);
    if (s < 1) flare = Math.max(flare, spec.archFlare * 0.5 * (1 + Math.cos(Math.PI * s)));
  }
  return flare;
}

/** 폭 프로파일 최대치(부풂 포함)가 정확히 전폭이 되도록 맞추는 배수. */
function widthScale(f: BodyFrame, spec: BodySpec, P: Profiles): number {
  let max = 0;
  for (let i = 0; i <= 400; i++) {
    const z = f.zRear + (f.length * i) / 400;
    const t = (z - f.zRear) / f.length;
    max = Math.max(max, P.wBody.at(t) + flareAt(z, f, spec));
  }
  return f.halfWidth / max;
}

export interface WheelPlacement {
  x: number;
  y: number;
  z: number;
  radius: number;
  width: number;
  front: boolean;
}

/** 화면용 바퀴 위치. 트레드 폭 중심이 기본이고, 타이어가 펜더 밖으로 나가면 안쪽으로 당긴다. */
export function wheelPlacements(car: CarSpec, spec: BodySpec): WheelPlacement[] {
  const f = bodyFrame(car, spec);
  const P = makeProfiles(spec);
  const ws = widthScale(f, spec, P);
  const out: WheelPlacement[] = [];
  for (const front of [true, false]) {
    const z = front ? f.axleFront : f.axleRear;
    const width = front ? spec.wheel.tireFront : spec.wheel.tireRear;
    const track = front ? car.dims.trackFront : car.dims.trackRear;
    const t = (z - f.zRear) / f.length;
    const bodyHalf = (P.wBody.at(t) + flareAt(z, f, spec)) * ws;
    const x = Math.min(track / 2, bodyHalf - width / 2 - 0.006);
    for (const side of [1, -1]) out.push({ x: side * x, y: f.wheelY, z, radius: car.dims.wheelRadius, width, front });
  }
  return out;
}

function stations(f: BodyFrame, spec: BodySpec): number[] {
  const zs: number[] = [];
  const n = 150;
  for (let i = 0; i <= n; i++) zs.push(f.zRear + (f.length * i) / n);
  // 끝 둥글림 구간은 촘촘하게(끝에서 기울기가 급하다).
  for (const [end, r, dir] of [
    [f.zFront, spec.nose.radius, -1],
    [f.zRear, spec.tail.radius, 1],
  ] as const) {
    for (let k = 1; k <= 16; k++) zs.push(end + dir * r * (1 - Math.cos((k / 16) * (Math.PI / 2))));
  }
  // 아치 원호를 따라.
  for (const axle of [f.axleFront, f.axleRear]) {
    for (let k = 0; k <= 36; k++) zs.push(axle + f.archR * Math.cos((k / 36) * Math.PI));
    zs.push(axle + f.archR + 0.003, axle - f.archR - 0.003);
  }
  zs.sort((a, b) => a - b);
  const out: number[] = [];
  for (const z of zs) {
    if (z < f.zRear - 1e-9 || z > f.zFront + 1e-9) continue;
    if (out.length && z - out[out.length - 1]! < 0.004) continue;
    out.push(z);
  }
  if (out[out.length - 1]! < f.zFront) out.push(f.zFront);
  return out;
}

type Pt = [number, number];

/** 구심(centripetal) Catmull-Rom 한 점. */
function catmull(p0: Pt, p1: Pt, p2: Pt, p3: Pt, s: number): Pt {
  const knot = (a: Pt, b: Pt) => Math.max(Math.sqrt(Math.hypot(b[0] - a[0], b[1] - a[1])), 1e-4);
  const t0 = 0;
  const t1 = t0 + knot(p0, p1);
  const t2 = t1 + knot(p1, p2);
  const t3 = t2 + knot(p2, p3);
  const t = t1 + (t2 - t1) * s;
  const lerp = (a: Pt, b: Pt, ta: number, tb: number): Pt => {
    const k = (t - ta) / (tb - ta);
    return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
  };
  const a1 = lerp(p0, p1, t0, t1);
  const a2 = lerp(p1, p2, t1, t2);
  const a3 = lerp(p2, p3, t2, t3);
  const b1 = lerp(a1, a2, t0, t2);
  const b2 = lerp(a2, a3, t1, t3);
  return lerp(b1, b2, t1, t2);
}

/** 키포인트 구간별 샘플 수(K0→K1, …, K6→K7). */
const SEGMENTS = [3, 4, 5, 4, 8, 6, 6];
export const SECTION_POINTS = SEGMENTS.reduce((a, b) => a + b, 0) + 1;
/** 단면 샘플 중 벨트(K4) 점의 번호. */
export const BELT_INDEX = SEGMENTS.slice(0, 4).reduce((a, b) => a + b, 0);

/** 한 정점 위치의 단면 반쪽(x ≥ 0) 샘플과 단면 매개변수 v. */
function halfSection(z: number, f: BodyFrame, spec: BodySpec, P: Profiles, ws: number): { pts: Pt[]; v: number[] } {
  const t = (z - f.zRear) / f.length;
  const ef = Math.min(endFactor(f.zFront - z, spec.nose), endFactor(z - f.zRear, spec.tail));
  let yLow = P.bottom.at(t);
  for (const axle of [f.axleFront, f.axleRear]) {
    const dz = z - axle;
    if (Math.abs(dz) < f.archR) yLow = Math.max(yLow, f.wheelY + Math.sqrt(f.archR * f.archR - dz * dz));
  }
  const arch = Math.min(1, Math.max(0, (yLow - P.bottom.at(t)) / f.archR));
  const xBody = (P.wBody.at(t) + flareAt(z, f, spec)) * ws * ef;
  const xBelt = P.wBelt.at(t) * ws * ef;
  const xRoof = P.wRoof.at(t) * ws * ef;
  // 아치 위에서는 아래 가장자리가 펜더 립이 되도록 바깥으로.
  const xLow = (P.wLow.at(t) * ws + (xBody / Math.max(ef, 1e-6) * 0.965 - P.wLow.at(t) * ws) * arch) * ef;
  const yTop = P.top.at(t);
  const yRoof = P.roofEdge.at(t);
  const y0 = yLow;
  const y2 = Math.max(P.mid.at(t), y0 + 0.05);
  const y4 = Math.max(P.belt.at(t), y2 + 0.035);
  const y1 = y0 + (y2 - y0) * 0.4;
  const y3 = y2 + (y4 - y2) * 0.7;
  const keys: Pt[] = [
    [xLow, y0],
    [xLow + (xBody - xLow) * 0.9, y1],
    [xBody, y2],
    [xBody + (xBelt - xBody) * 0.55, y3],
    [xBelt, y4],
    [xRoof, yRoof],
    [xRoof * 0.55, yRoof + (yTop - yRoof) * 0.8],
    [0, yTop],
  ];
  const before: Pt = [2 * keys[0]![0] - keys[1]![0], 2 * keys[0]![1] - keys[1]![1]];
  const after: Pt = [-keys[6]![0], keys[6]![1]];
  const ext = [before, ...keys, after];
  // 어깨 주름: K4 양옆 구간의 접선을 각 구간 방향으로 꺾어 벨트에서 모서리를 만든다.
  const crease = P.crease ? Math.min(1, Math.max(0, P.crease.at(t))) : 0;
  const k3 = keys[3]!;
  const k4 = keys[4]!;
  const k5 = keys[5]!;
  const mixPt = (a: Pt, b: Pt, w: number): Pt => [a[0] + (b[0] - a[0]) * w, a[1] + (b[1] - a[1]) * w];
  const pts: Pt[] = [];
  const v: number[] = [];
  for (let s = 0; s < SEGMENTS.length; s++) {
    const n = SEGMENTS[s]!;
    let p0 = ext[s]!;
    let p3 = ext[s + 3]!;
    if (crease > 0 && s === 3) p3 = mixPt(p3, [2 * k4[0] - k3[0], 2 * k4[1] - k3[1]], crease);
    if (crease > 0 && s === 4) p0 = mixPt(p0, [2 * k4[0] - k5[0], 2 * k4[1] - k5[1]], crease);
    for (let k = 0; k < n; k++) {
      const u = k / n;
      pts.push(catmull(p0, ext[s + 1]!, ext[s + 2]!, p3, u));
      v.push(s + u);
    }
  }
  pts.push(keys[7]!);
  v.push(7);
  return { pts, v };
}

/** z 위치의 단면 반쪽 샘플(x ≥ 0, 아래 → 지붕 중앙). 검증·부품 배치용. */
export function sectionAt(car: CarSpec, spec: BodySpec, z: number): [number, number][] {
  const f = bodyFrame(car, spec);
  const P = makeProfiles(spec);
  return halfSection(z, f, spec, P, widthScale(f, spec, P)).pts;
}

/**
 * 차체 껍데기(바닥은 열려 있고 하부 판이 따로 막는다).
 * 속성 aSurf = (z, 단면 매개변수 v 0~7, v 한 단위당 실제 길이 m) — 셰이더가 유리·필러 경계를 정확히 그리는 데 쓴다.
 */
export function buildBodyGeometry(car: CarSpec, spec: BodySpec): BufferGeometry {
  const f = bodyFrame(car, spec);
  const P = makeProfiles(spec);
  const ws = widthScale(f, spec, P);
  const zs = stations(f, spec);
  const half = SECTION_POINTS;
  const ring = half * 2 - 1;
  const pos = new Float32Array(zs.length * ring * 3);
  const surf = new Float32Array(zs.length * ring * 3);
  for (let r = 0; r < zs.length; r++) {
    const z = zs[r]!;
    const { pts, v } = halfSection(z, f, spec, P, ws);
    // 단면을 따라 v 한 단위당 길이(경계 두께를 m로 계산하는 데 쓴다).
    const dsdv = pts.map((_, j) => {
      const a = pts[Math.max(0, j - 1)]!;
      const b = pts[Math.min(pts.length - 1, j + 1)]!;
      const dv = v[Math.min(pts.length - 1, j + 1)]! - v[Math.max(0, j - 1)]!;
      return dv > 0 ? Math.hypot(b[0] - a[0], b[1] - a[1]) / dv : 0;
    });
    for (let j = 0; j < ring; j++) {
      // j: 0 = 오른쪽(−x) 아래 → 지붕 중앙 → 왼쪽(+x) 아래.
      const k = j < half ? j : ring - 1 - j;
      const sx = j < half ? -1 : 1;
      const p = pts[k]!;
      const o = (r * ring + j) * 3;
      pos[o] = sx * p[0];
      pos[o + 1] = p[1];
      pos[o + 2] = z;
      surf[o] = z;
      surf[o + 1] = v[k]!;
      surf[o + 2] = dsdv[k]!;
    }
  }
  const idx = new Uint32Array((zs.length - 1) * (ring - 1) * 6);
  let n = 0;
  for (let r = 0; r < zs.length - 1; r++) {
    for (let j = 0; j < ring - 1; j++) {
      const a = r * ring + j;
      const b = a + ring;
      const c = a + 1;
      const d = b + 1;
      idx[n++] = a;
      idx[n++] = b;
      idx[n++] = c;
      idx[n++] = c;
      idx[n++] = b;
      idx[n++] = d;
    }
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new Float32BufferAttribute(pos, 3));
  geo.setAttribute('aSurf', new Float32BufferAttribute(surf, 3));
  geo.setIndex(new Uint32BufferAttribute(idx, 1));
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/** 단면 키포인트 높이 등 다른 부품 배치에 쓰는 형상 조회. */
export function bodySampler(car: CarSpec, spec: BodySpec) {
  const f = bodyFrame(car, spec);
  const P = makeProfiles(spec);
  const ws = widthScale(f, spec, P);
  const tAt = (z: number) => (z - f.zRear) / f.length;
  return {
    frame: f,
    zAt: (t: number) => f.zRear + t * f.length,
    top: (z: number) => P.top.at(tAt(z)),
    belt: (z: number) => P.belt.at(tAt(z)),
    roofEdge: (z: number) => P.roofEdge.at(tAt(z)),
    bottom: (z: number) => P.bottom.at(tAt(z)),
    halfBody: (z: number) => (P.wBody.at(tAt(z)) + flareAt(z, f, spec)) * ws,
    /** 끝 둥글림을 포함한 아래 가장자리 반폭. */
    planLow: (z: number) => P.wLow.at(tAt(z)) * ws * Math.min(endFactor(f.zFront - z, spec.nose), endFactor(z - f.zRear, spec.tail)),
    /** 끝 둥글림을 포함한 평면도 반폭(최대 폭선 기준). */
    planHalf: (z: number) =>
      (P.wBody.at(tAt(z)) + flareAt(z, f, spec)) * ws * Math.min(endFactor(f.zFront - z, spec.nose), endFactor(z - f.zRear, spec.tail)),
    halfBelt: (z: number) => P.wBelt.at(tAt(z)) * ws,
    halfRoof: (z: number) => P.wRoof.at(tAt(z)) * ws,
    halfLow: (z: number) => P.wLow.at(tAt(z)) * ws,
  };
}
export type BodySampler = ReturnType<typeof bodySampler>;
