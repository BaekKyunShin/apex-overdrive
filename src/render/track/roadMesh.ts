import { BufferGeometry, Float32BufferAttribute, Uint32BufferAttribute } from 'three';
import { CURB_WIDTH, SURFACE_IDS, type SurfaceId } from '../../sim/track/surfaces';
import type { Track } from '../../sim/track/track';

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

/** 콘크리트 방호벽(높이 0.95m, 윗면 0.35m) — 안쪽 면과 윗면. */
export function buildWallGeometry(track: Track, height = 0.95, thickness = 0.35): BufferGeometry {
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
      const wall = side > 0 ? track.wallLeft[g.i]! : track.wallRight[g.i]!;
      const y = surfaceY(g, wall * side);
      const u = (g.s / 12) * side;
      uv.push(u, 0, u, 1, u, -1, u, -1);
      const inner = wall * side;
      const outer = (wall + thickness) * side;
      const nx = -g.lhx * side;
      const nz = -g.lhz * side;
      // 안쪽 면 아래, 안쪽 면 위, 윗면 안, 윗면 밖
      pos.push(g.cx + g.lhx * inner, y, g.cz + g.lhz * inner);
      nor.push(nx, 0, nz);
      pos.push(g.cx + g.lhx * inner, y + height, g.cz + g.lhz * inner);
      nor.push(nx, 0, nz);
      pos.push(g.cx + g.lhx * inner, y + height, g.cz + g.lhz * inner);
      nor.push(0, 1, 0);
      pos.push(g.cx + g.lhx * outer, y + height, g.cz + g.lhz * outer);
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
  geo.setIndex(index);
  geo.computeBoundingSphere();
  return geo;
}

/** 벽 위 철망 펜스 띠(벽 위 → 높이 h). u = 진행거리/4m, v = 0~1. */
export function buildFenceGeometry(track: Track, wallHeight = 0.95, height = 2.6): BufferGeometry {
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
      const y = surfaceY(g, wall * side) + wallHeight;
      const x = g.cx + g.lhx * wall * side;
      const z = g.cz + g.lhz * wall * side;
      pos.push(x, y, z, x, y + height, z);
      nor.push(-g.lhx * side, 0, -g.lhz * side, -g.lhx * side, 0, -g.lhz * side);
      uv.push(g.s / 4, 0, g.s / 4, 1);
    }
    for (let r = 0; r < rings - 1; r++) {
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
