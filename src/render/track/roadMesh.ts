import { BufferGeometry, Float32BufferAttribute, Uint32BufferAttribute } from 'three';
import { CURB_WIDTH, SURFACE_IDS, type SurfaceId } from '../../sim/track/surfaces';
import type { Track } from '../../sim/track/track';
import { promenadeY, wallHeightAt, type SeasideProfile } from './seaside';

/** 표면별 런오프 색(선형 공간 RGB). */
const RUNOFF_COLOR: Record<SurfaceId, [number, number, number]> = {
  asphalt: [0.05, 0.055, 0.06],
  curb: [0.6, 0.1, 0.1],
  grass: [0.07, 0.16, 0.035],
  gravel: [0.42, 0.36, 0.27],
  sand: [0.62, 0.48, 0.26],
  dirt: [0.24, 0.15, 0.08],
  snow: [0.8, 0.84, 0.9],
};

interface Ring {
  cx: number;
  cy: number;
  cz: number;
  lhx: number;
  lhz: number;
  slope: number;
  hw: number;
  s: number;
  i: number;
}

function ring(track: Track, r: number, out: Ring): Ring {
  const i = r % track.count;
  const tx = track.tx[i]!;
  const tz = track.tz[i]!;
  const h = Math.hypot(tx, tz) || 1;
  const lh = Math.hypot(track.lx[i]!, track.lz[i]!) || 1;
  out.cx = track.px[i]!;
  out.cy = track.py[i]!;
  out.cz = track.pz[i]!;
  out.lhx = tz / h;
  out.lhz = -tx / h;
  out.slope = track.ly[i]! / lh;
  out.hw = track.halfWidth[i]!;
  out.s = r * track.spacing;
  out.i = i;
  return out;
}

/** 도로 노면 높이(물리와 같은 규칙: 도로 밖은 가장자리 높이로 평평). */
function surfaceY(g: Ring, d: number): number {
  const c = d > g.hw ? g.hw : d < -g.hw ? -g.hw : d;
  return g.cy + c * g.slope;
}

/** 무뱅크 법선 n0 = n·cos b − l·sin b. */
function flatNormal(track: Track, i: number): [number, number, number] {
  const b = track.bank[i]!;
  const cb = Math.cos(b);
  const sb = Math.sin(b);
  return [track.nx[i]! * cb - track.lx[i]! * sb, track.ny[i]! * cb - track.ly[i]! * sb, track.nz[i]! * cb - track.lz[i]! * sb];
}

function stripIndices(rings: number, perRing: number): Uint32BufferAttribute {
  const quads = (rings - 1) * (perRing - 1);
  const idx = new Uint32Array(quads * 6);
  let k = 0;
  for (let r = 0; r < rings - 1; r++) {
    for (let j = 0; j < perRing - 1; j++) {
      const a = r * perRing + j;
      const b = a + 1;
      const c = a + perRing;
      const d = c + 1;
      idx[k++] = a;
      idx[k++] = c;
      idx[k++] = b;
      idx[k++] = b;
      idx[k++] = c;
      idx[k++] = d;
    }
  }
  return new Uint32BufferAttribute(idx, 1);
}

/** 실사 아스팔트 텍스처 한 장이 덮는 크기(m). */
export const ROAD_TILE = 3;

/** 도로 노면: 샘플마다 (오른쪽 끝, 중앙, 왼쪽 끝) 3개 정점. uv = (가로 m, 진행거리 m) / ROAD_TILE. */
export function buildRoadGeometry(track: Track): BufferGeometry {
  const rings = track.count + 1;
  const pos = new Float32Array(rings * 9);
  const nor = new Float32Array(rings * 9);
  const uv = new Float32Array(rings * 6);
  const road = new Float32Array(rings * 9);
  const g = {} as Ring;
  for (let r = 0; r < rings; r++) {
    ring(track, r, g);
    const lats = [-g.hw, 0, g.hw];
    for (let k = 0; k < 3; k++) {
      const d = lats[k]!;
      const v = r * 3 + k;
      pos[v * 3] = g.cx + g.lhx * d;
      pos[v * 3 + 1] = surfaceY(g, d);
      pos[v * 3 + 2] = g.cz + g.lhz * d;
      nor[v * 3] = track.nx[g.i]!;
      nor[v * 3 + 1] = track.ny[g.i]!;
      nor[v * 3 + 2] = track.nz[g.i]!;
      uv[v * 2] = d / ROAD_TILE;
      uv[v * 2 + 1] = g.s / ROAD_TILE;
      road[v * 3] = g.s;
      road[v * 3 + 1] = d;
      road[v * 3 + 2] = g.hw;
    }
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new Float32BufferAttribute(nor, 3));
  geo.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  /** 셰이더용 (진행거리 s, 횡오프셋, 반폭) m. */
  geo.setAttribute('aRoad', new Float32BufferAttribute(road, 3));
  geo.setIndex(stripIndices(rings, 3));
  geo.computeBoundingSphere();
  return geo;
}

/** 도로 가장자리 → 벽 사이 런오프(잔디·자갈 등), 좌우 각각. */
export function buildRunoffGeometry(track: Track): BufferGeometry {
  const rings = track.count + 1;
  const pos: number[] = [];
  const nor: number[] = [];
  const col: number[] = [];
  const index: number[] = [];
  const g = {} as Ring;
  let base = 0;
  for (const side of [1, -1]) {
    for (let r = 0; r < rings; r++) {
      ring(track, r, g);
      const wall = side > 0 ? track.wallLeft[g.i]! : track.wallRight[g.i]!;
      const code = side > 0 ? track.runoffLeftSurface[g.i]! : track.runoffRightSurface[g.i]!;
      const c = RUNOFF_COLOR[SURFACE_IDS[code]!];
      const n = flatNormal(track, g.i);
      for (const d of [g.hw * side, wall * side]) {
        pos.push(g.cx + g.lhx * d, surfaceY(g, d) - 0.01, g.cz + g.lhz * d);
        nor.push(n[0], n[1], n[2]);
        col.push(c[0], c[1], c[2]);
      }
    }
    for (let r = 0; r < rings - 1; r++) {
      const a = base + r * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      // 왼쪽(side>0)은 바깥쪽이 +lateral, 오른쪽은 반대라 감김 방향을 뒤집는다.
      if (side > 0) index.push(a, c, b, b, c, d);
      else index.push(a, b, c, b, d, c);
    }
    base += rings * 2;
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new Float32BufferAttribute(nor, 3));
  geo.setAttribute('color', new Float32BufferAttribute(col, 3));
  geo.setIndex(index);
  geo.computeBoundingSphere();
  return geo;
}

/** 연석: 2.5m마다 빨강/흰색이 바뀌는 띠. 바깥쪽이 살짝 높다. */
export function buildCurbGeometry(track: Track): BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  const col: number[] = [];
  const a = {} as Ring;
  const b = {} as Ring;
  for (let r = 0; r < track.count; r++) {
    ring(track, r, a);
    ring(track, r + 1, b);
    const stripe = Math.floor(a.s / 2.5) % 2 === 0;
    const c = stripe ? [0.62, 0.04, 0.04] : [0.82, 0.82, 0.82];
    for (const side of [1, -1]) {
      const has = side > 0 ? track.curbLeft[a.i]! && track.curbLeft[b.i]! : track.curbRight[a.i]! && track.curbRight[b.i]!;
      if (!has) continue;
      const quad: number[][] = [];
      for (const g of [a, b]) {
        for (const d of [g.hw * side, (g.hw + CURB_WIDTH) * side]) {
          const lift = Math.abs(d) > g.hw + 0.1 ? 0.06 : 0.015;
          quad.push([g.cx + g.lhx * d, surfaceY(g, d) + lift, g.cz + g.lhz * d]);
        }
      }
      // 정점 순서: a안, a밖, b안, b밖
      const order = side > 0 ? [0, 2, 1, 1, 2, 3] : [0, 1, 2, 1, 3, 2];
      for (const k of order) {
        pos.push(...quad[k]!);
        nor.push(track.nx[a.i]!, track.ny[a.i]!, track.nz[a.i]!);
        col.push(c[0]!, c[1]!, c[2]!);
      }
    }
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new Float32BufferAttribute(nor, 3));
  geo.setAttribute('color', new Float32BufferAttribute(col, 3));
  geo.computeBoundingSphere();
  return geo;
}

/** 광고판 한 장 길이(m): 벽 u 1. */
const BOARD = 12;

/** 쪽별 낮은 방호벽 정도(없으면 0). */
function lowAt(low: SeasideProfile | undefined, side: number, i: number): number {
  if (!low) return 0;
  return (side > 0 ? low.left : low.right)[i]!;
}

/**
 * 콘크리트 방호벽(높이 0.95m, 윗면 0.35m) — 안쪽 면과 윗면.
 * low(해안 도로)가 있으면 그 쪽 구간은 낮은 방호벽(SEASIDE_KERB)으로 부드럽게 낮추고 광고판을 뺀다(aBoard = 0, 판 한 장 단위).
 */
export function buildWallGeometry(track: Track, height = 0.95, thickness = 0.35, low?: SeasideProfile): BufferGeometry {
  const rings = track.count + 1;
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  const board: number[] = [];
  const index: number[] = [];
  const g = {} as Ring;
  const n = track.count;
  let base = 0;
  for (const side of [1, -1]) {
    for (let r = 0; r < rings; r++) {
      ring(track, r, g);
      const wall = side > 0 ? track.wallLeft[g.i]! : track.wallRight[g.i]!;
      const y = surfaceY(g, wall * side);
      const u = (g.s / BOARD) * side;
      uv.push(u, 0, u, 1, u, -1, u, -1);
      const blend = lowAt(low, side, g.i);
      const wallH = wallHeightAt(height, blend);
      // 광고판은 판 한 장(12m) 단위로: 판 가운데가 낮은 방호벽 쪽이면 그 판을 통째로 뺀다.
      const center = Math.round(((Math.floor(g.s / BOARD) + 0.5) * BOARD) / track.spacing) % n;
      const b = lowAt(low, side, center) >= 0.5 ? 0 : 1;
      board.push(b, b, b, b);
      const inner = wall * side;
      const outer = (wall + thickness) * side;
      const nx = -g.lhx * side;
      const nz = -g.lhz * side;
      // 안쪽 면 아래, 안쪽 면 위, 윗면 안, 윗면 밖
      pos.push(g.cx + g.lhx * inner, y, g.cz + g.lhz * inner);
      nor.push(nx, 0, nz);
      pos.push(g.cx + g.lhx * inner, y + wallH, g.cz + g.lhz * inner);
      nor.push(nx, 0, nz);
      pos.push(g.cx + g.lhx * inner, y + wallH, g.cz + g.lhz * inner);
      nor.push(0, 1, 0);
      pos.push(g.cx + g.lhx * outer, y + wallH, g.cz + g.lhz * outer);
      nor.push(0, 1, 0);
    }
    for (let r = 0; r < rings - 1; r++) {
      const a = base + r * 4;
      const c = a + 4;
      // 안쪽 면은 도로 쪽, 윗면은 위쪽이 앞면이 되도록 감는다.
      if (side > 0) {
        index.push(a, c, a + 1, a + 1, c, c + 1);
        index.push(a + 2, c + 2, a + 3, a + 3, c + 2, c + 3);
      } else {
        index.push(a, a + 1, c, a + 1, c + 1, c);
        index.push(a + 2, a + 3, c + 2, a + 3, c + 3, c + 2);
      }
    }
    base += rings * 4;
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new Float32BufferAttribute(nor, 3));
  /** u = 진행거리/12m(광고판 한 장), v = 안쪽 면 높이 0~1, 윗면은 −1. */
  geo.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  /** 1 = 광고판, 0 = 맨 콘크리트(해안 쪽 낮은 방호벽). */
  geo.setAttribute('aBoard', new Float32BufferAttribute(board, 1));
  geo.setIndex(index);
  geo.computeBoundingSphere();
  return geo;
}

/** 벽 위 철망 펜스 띠(벽 위 → 높이 h). u = 진행거리/4m, v = 0~1. low(해안 도로) 구간에서는 펜스가 끝난다(유리 난간이 대신 선다). */
export function buildFenceGeometry(track: Track, wallHeight = 0.95, height = 2.6, low?: SeasideProfile): BufferGeometry {
  const rings = track.count + 1;
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  const g = {} as Ring;
  let base = 0;
  for (const side of [1, -1]) {
    for (let r = 0; r < rings; r++) {
      ring(track, r, g);
      const wall = (side > 0 ? track.wallLeft[g.i]! : track.wallRight[g.i]!) + 0.15;
      const y = surfaceY(g, wall * side) + wallHeightAt(wallHeight, lowAt(low, side, g.i));
      const x = g.cx + g.lhx * wall * side;
      const z = g.cz + g.lhz * wall * side;
      pos.push(x, y, z, x, y + height, z);
      nor.push(-g.lhx * side, 0, -g.lhz * side, -g.lhx * side, 0, -g.lhz * side);
      uv.push(g.s / 4, 0, g.s / 4, 1);
    }
    for (let r = 0; r < rings - 1; r++) {
      if (lowAt(low, side, r % track.count) >= 0.5 || lowAt(low, side, (r + 1) % track.count) >= 0.5) continue;
      const a = base + r * 2;
      index.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
    base += rings * 2;
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new Float32BufferAttribute(nor, 3));
  geo.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  geo.setIndex(index);
  geo.computeBoundingSphere();
  return geo;
}

/** 유리 난간 치수(m): 유리 판 아래·위(낮은 방호벽 윗면 기준), 윗 레일·기둥 굵기, 기둥 간격, 바닥 받침 높이. */
export const RAIL = { glassBottom: 0.06, glassTop: 1.0, rail: 0.05, post: 0.05, postSpacing: 2, shoe: 0.06 } as const;

export interface RailGeometry {
  /** 유리 판(양면, 투명 재질). u = 진행거리/2m, v = 0~1. */
  glass: BufferGeometry;
  /** 금속 틀: 바닥 받침 · 기둥 · 윗 레일. */
  frame: BufferGeometry;
}

/**
 * 해안 쪽 낮은 방호벽 위 유리 난간(low ≥ 0.5인 구간). 방호벽 두께 가운데에 유리 판, 2m마다 가는 기둥, 위에 손잡이 레일.
 * 그런 구간이 없으면 undefined.
 */
export function buildRailGeometry(track: Track, low: SeasideProfile, wallHeight = 0.95, thickness = 0.35): RailGeometry | undefined {
  const gPos: number[] = [];
  const gNor: number[] = [];
  const gUv: number[] = [];
  const gIdx: number[] = [];
  const fPos: number[] = [];
  const fNor: number[] = [];
  const fIdx: number[] = [];
  /** 둘레 순서로 준 네 점으로 사각형 하나(삼각형 둘), 네 정점 모두 법선 n. */
  const quad = (pos: number[], nor: number[], idx: number[], pts: readonly (readonly [number, number, number])[], n: readonly [number, number, number]): void => {
    const v = pos.length / 3;
    for (const p of pts) {
      pos.push(p[0], p[1], p[2]);
      nor.push(n[0], n[1], n[2]);
    }
    idx.push(v, v + 1, v + 2, v, v + 2, v + 3);
  };
  const a = {} as Ring;
  const b = {} as Ring;
  const n = track.count;
  // 링 r의 난간 기준선: 방호벽 두께 가운데의 (x, 벽 윗면 y, z)와 그 쪽 바깥 방향.
  const base = (g: Ring, side: number): [number, number, number] => {
    const wall = side > 0 ? track.wallLeft[g.i]! : track.wallRight[g.i]!;
    const lat = (wall + thickness / 2) * side;
    const top = surfaceY(g, wall * side) + wallHeightAt(wallHeight, lowAt(low, side, g.i));
    return [g.cx + g.lhx * lat, top, g.cz + g.lhz * lat];
  };
  for (const side of [1, -1]) {
    for (let r = 0; r < n; r++) {
      if (lowAt(low, side, r) < 0.5 || lowAt(low, side, (r + 1) % n) < 0.5) continue;
      ring(track, r, a);
      ring(track, r + 1, b);
      const [ax, ay, az] = base(a, side);
      const [bx, by, bz] = base(b, side);
      // 도로 쪽 법선(유리·안쪽 면), 바깥 법선.
      const inN = [-a.lhx * side, 0, -a.lhz * side] as const;
      const outN = [a.lhx * side, 0, a.lhz * side] as const;
      const ox = a.lhx * side;
      const oz = a.lhz * side;
      // 유리 판
      quad(gPos, gNor, gIdx, [
        [ax, ay + RAIL.glassBottom, az],
        [bx, by + RAIL.glassBottom, bz],
        [bx, by + RAIL.glassTop, bz],
        [ax, ay + RAIL.glassTop, az],
      ], inN);
      gUv.push(a.s / 2, 0, b.s / 2, 0, b.s / 2, 1, a.s / 2, 1);
      // 띠 모양 틀(바닥 받침, 윗 레일): 단면 사각형의 안·바깥·윗면(레일은 아랫면도).
      const band = (y0: number, y1: number, w: number, under: boolean): void => {
        const h = w / 2;
        const p = (x: number, y: number, z: number, s: number): [number, number, number] => [x + ox * s, y, z + oz * s];
        quad(fPos, fNor, fIdx, [p(ax, ay + y0, az, -h), p(bx, by + y0, bz, -h), p(bx, by + y1, bz, -h), p(ax, ay + y1, az, -h)], inN);
        quad(fPos, fNor, fIdx, [p(ax, ay + y0, az, h), p(ax, ay + y1, az, h), p(bx, by + y1, bz, h), p(bx, by + y0, bz, h)], outN);
        quad(fPos, fNor, fIdx, [p(ax, ay + y1, az, -h), p(bx, by + y1, bz, -h), p(bx, by + y1, bz, h), p(ax, ay + y1, az, h)], [0, 1, 0]);
        if (under) quad(fPos, fNor, fIdx, [p(ax, ay + y0, az, -h), p(ax, ay + y0, az, h), p(bx, by + y0, bz, h), p(bx, by + y0, bz, -h)], [0, -1, 0]);
      };
      band(0, RAIL.shoe, RAIL.shoe, false);
      band(RAIL.glassTop, RAIL.glassTop + RAIL.rail, RAIL.rail, true);
      // 기둥: 2m마다(이 구간 안에서 2m 눈금을 지날 때).
      if (Math.floor(b.s / RAIL.postSpacing) > Math.floor(a.s / RAIL.postSpacing)) {
        const h = RAIL.post / 2;
        const fx = (b.cx - a.cx) / track.spacing;
        const fz = (b.cz - a.cz) / track.spacing;
        const c = (dx: number, y: number, dz: number): [number, number, number] => [bx + fx * dx + ox * dz, y, bz + fz * dx + oz * dz];
        const y0 = by + RAIL.shoe;
        const y1 = by + RAIL.glassTop;
        quad(fPos, fNor, fIdx, [c(-h, y0, -h), c(h, y0, -h), c(h, y1, -h), c(-h, y1, -h)], inN);
        quad(fPos, fNor, fIdx, [c(h, y0, h), c(-h, y0, h), c(-h, y1, h), c(h, y1, h)], outN);
        quad(fPos, fNor, fIdx, [c(h, y0, -h), c(h, y0, h), c(h, y1, h), c(h, y1, -h)], [fx, 0, fz]);
        quad(fPos, fNor, fIdx, [c(-h, y0, h), c(-h, y0, -h), c(-h, y1, -h), c(-h, y1, h)], [-fx, 0, -fz]);
      }
    }
  }
  if (gPos.length === 0) return undefined;
  const make = (pos: number[], nor: number[], idx: number[], uv?: number[]): BufferGeometry => {
    const geo = new BufferGeometry();
    geo.setAttribute('position', new Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new Float32BufferAttribute(nor, 3));
    if (uv) geo.setAttribute('uv', new Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeBoundingSphere();
    return geo;
  };
  return { glass: make(gPos, gNor, gIdx, gUv), frame: make(fPos, fNor, fIdx) };
}

/**
 * 해안 도로 옹벽: 바다 쪽 구간(low > 0)에서 방호벽 바깥면이 받침 윗면부터 낮춘 산책로(seaside.promenadeY) 아래 0.4m까지
 * 내려간다(노면과 산책로 높이 차를 막는 콘크리트 면, 바다 쪽을 본다). 벽 재질을 그대로 쓰고 광고판은 없다(aBoard 0).
 * 그런 구간이 없으면 undefined.
 */
export function buildRetainingGeometry(track: Track, low: SeasideProfile, thickness = 0.35): BufferGeometry | undefined {
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const a = {} as Ring;
  const b = {} as Ring;
  const n = track.count;
  const corner = (g: Ring, side: number): { x: number; z: number; top: number; bottom: number } => {
    const wall = side > 0 ? track.wallLeft[g.i]! : track.wallRight[g.i]!;
    const lat = (wall + thickness) * side;
    const road = surfaceY(g, wall * side);
    const blend = lowAt(low, side, g.i);
    return { x: g.cx + g.lhx * lat, z: g.cz + g.lhz * lat, top: road + wallHeightAt(0.95, blend), bottom: promenadeY(g.cy, blend) - 0.4 };
  };
  for (const side of [1, -1]) {
    for (let r = 0; r < n; r++) {
      if (lowAt(low, side, r) <= 0 || lowAt(low, side, (r + 1) % n) <= 0) continue;
      ring(track, r, a);
      ring(track, r + 1, b);
      const p = corner(a, side);
      const q = corner(b, side);
      const v = pos.length / 3;
      const nx = a.lhx * side;
      const nz = a.lhz * side;
      // 바깥(바다 쪽)을 보는 면: 위 → 아래 순서로 감는다.
      pos.push(p.x, p.top, p.z, p.x, p.bottom, p.z, q.x, q.bottom, q.z, q.x, q.top, q.z);
      for (let k = 0; k < 4; k++) nor.push(nx, 0, nz);
      const ua = (a.s / BOARD) * side;
      const ub = (b.s / BOARD) * side;
      // v: 높이(m)를 벽 높이 단위로(받침 윗면 0 → 아래로 늘어난다). 광고판 범위 밖이라 맨 콘크리트.
      uv.push(ua, 0, ua, (p.top - p.bottom) / 0.95, ub, (q.top - q.bottom) / 0.95, ub, 0);
      if (side > 0) idx.push(v, v + 1, v + 2, v, v + 2, v + 3);
      else idx.push(v, v + 2, v + 1, v, v + 3, v + 2);
    }
  }
  if (pos.length === 0) return undefined;
  const geo = new BufferGeometry();
  geo.setAttribute('position', new Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new Float32BufferAttribute(nor, 3));
  geo.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  geo.setAttribute('aBoard', new Float32BufferAttribute(new Float32Array(pos.length / 3), 1));
  geo.setIndex(idx);
  geo.computeBoundingSphere();
  return geo;
}

/** 벽 바깥에서 주변 지면(baseY)까지 내려가는 비탈(고가 구간이 떠 보이지 않게). */
export function buildEmbankmentGeometry(track: Track, baseY: number): BufferGeometry {
  const rings = track.count + 1;
  const pos: number[] = [];
  const col: number[] = [];
  const index: number[] = [];
  const g = {} as Ring;
  let base = 0;
  for (const side of [1, -1]) {
    for (let r = 0; r < rings; r++) {
      ring(track, r, g);
      const wall = (side > 0 ? track.wallLeft[g.i]! : track.wallRight[g.i]!) + 0.35;
      const top = surfaceY(g, wall * side);
      const drop = Math.max(0, top - baseY);
      const reach = wall + 3 + drop * 1.6;
      pos.push(g.cx + g.lhx * wall * side, top, g.cz + g.lhz * wall * side);
      pos.push(g.cx + g.lhx * reach * side, baseY, g.cz + g.lhz * reach * side);
      col.push(0.07, 0.16, 0.035, 0.06, 0.13, 0.03);
    }
    for (let r = 0; r < rings - 1; r++) {
      const a = base + r * 2;
      if (side > 0) index.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
      else index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    base += rings * 2;
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new Float32BufferAttribute(col, 3));
  geo.setIndex(index);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}
