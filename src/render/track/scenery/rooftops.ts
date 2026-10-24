import { createRng, type Rng } from '../../../core/rng';
import { BUILDING_STYLE } from './cityPlan';
import type { MassBlock } from './massing';

/** 소품 모양: 상자 / 원기둥(12각, 원뿔 지붕) / 가는 원기둥(6각, 환기구·안테나). */
export const PROP_SHAPE = { box: 0, round: 1, thin: 2 } as const;
/** 모양별 삼각형 수(예산 계산용, 지오메트리와 같아야 한다). */
export const SHAPE_TRIANGLES: readonly number[] = [12, 36, 18];

/** 소품 종류(셰이더가 재질·무늬를 고른다). */
export const PROP_KIND = {
  hvac: 0,
  housing: 1,
  steel: 2,
  tank: 3,
  cooler: 4,
  vent: 5,
  mast: 6,
  beacon: 7,
  helipad: 8,
  solar: 9,
  planter: 10,
  skylight: 11,
  awning: 12,
  deck: 13,
  duct: 14,
} as const;

export interface RoofProp {
  shape: number;
  kind: number;
  /** 바닥 중심(월드, m). 기울어진 판은 기울기 축이 지나는 바닥 중심. */
  x: number;
  y: number;
  z: number;
  yaw: number;
  /** 로컬 x축 둘레 기울기(라디안): 태양광 패널·차양. */
  tilt: number;
  /** 크기(m): 로컬 x 폭, 높이, 로컬 z 깊이. 원기둥은 sx = sz = 지름. */
  sx: number;
  sy: number;
  sz: number;
  /** 원기둥 위 원뿔 높이(m). */
  cap: number;
  seed: number;
  /** 소품이 놓인 덩어리 index(차양은 붙은 덩어리). */
  block: number;
}

/** full = 가까운 도시(설비 전부), silhouette = 먼 스카이라인(실루엣에 보이는 것만). */
export type RoofDetail = 'full' | 'silhouette';

interface Rect {
  u0: number;
  u1: number;
  v0: number;
  v1: number;
}

const MAX_HELIPADS = 6;

/** 지붕 한 장: 덩어리 로컬 좌표(u = 폭 방향, v = 깊이 방향)로 빈자리를 찾아 소품을 놓는다. */
class Roof {
  readonly U: number;
  readonly V: number;
  readonly y: number;
  readonly taken: Rect[] = [];
  readonly out: RoofProp[];
  readonly rng: Rng;
  private readonly b: MassBlock;
  private readonly index: number;

  constructor(b: MassBlock, index: number, rng: Rng, out: RoofProp[]) {
    this.b = b;
    this.index = index;
    this.rng = rng;
    this.out = out;
    const margin = b.parapetT + 0.45;
    this.U = b.w / 2 - margin;
    this.V = b.d / 2 - margin;
    this.y = b.y + b.h - b.parapetH;
  }

  get area(): number {
    return Math.max(0, 4 * this.U * this.V);
  }

  /** 겹치지 않는 자리(사각형 중심)를 찾는다. 찾으면 차지해 두고 돌려준다. */
  spot(sx: number, sz: number, gap: number, tries = 14, at?: [number, number]): [number, number] | null {
    if (sx > 2 * this.U || sz > 2 * this.V) return null;
    for (let k = 0; k < tries; k++) {
      const u = at && k === 0 ? at[0] : this.rng.range(-this.U + sx / 2, this.U - sx / 2);
      const v = at && k === 0 ? at[1] : this.rng.range(-this.V + sz / 2, this.V - sz / 2);
      const r = { u0: u - sx / 2, u1: u + sx / 2, v0: v - sz / 2, v1: v + sz / 2 };
      if (Math.abs(u) + sx / 2 > this.U + 1e-9 || Math.abs(v) + sz / 2 > this.V + 1e-9) continue;
      if (this.taken.some((t) => r.u0 < t.u1 + gap && t.u0 < r.u1 + gap && r.v0 < t.v1 + gap && t.v0 < r.v1 + gap)) continue;
      this.taken.push(r);
      return [u, v];
    }
    return null;
  }

  /** 소품 하나(로컬 u, v → 월드). */
  add(shape: number, kind: number, u: number, v: number, dy: number, sx: number, sy: number, sz: number, cap = 0, tilt = 0): void {
    const b = this.b;
    const s = Math.sin(b.yaw);
    const c = Math.cos(b.yaw);
    this.out.push({
      shape,
      kind,
      x: b.x + c * u + s * v,
      y: this.y + dy,
      z: b.z - s * u + c * v,
      yaw: b.yaw,
      tilt,
      sx,
      sy,
      sz,
      cap,
      seed: this.rng.next(),
      block: this.index,
    });
  }

  box(kind: number, u: number, v: number, dy: number, sx: number, sy: number, sz: number, tilt = 0): void {
    this.add(PROP_SHAPE.box, kind, u, v, dy, sx, sy, sz, 0, tilt);
  }

  /** 환기구 n개(가는 원기둥 + 갓). */
  vents(n: number): void {
    for (let k = 0; k < n; k++) {
      const dia = this.rng.range(0.3, 0.6);
      const at = this.spot(dia, dia, 0.7, 8);
      if (at) this.add(PROP_SHAPE.thin, PROP_KIND.vent, at[0], at[1], 0, dia, this.rng.range(0.7, 1.5), dia, dia * 0.45);
    }
  }

  /** 공조기 n대. */
  hvac(n: number, small: boolean): void {
    for (let k = 0; k < n; k++) {
      const sx = small ? this.rng.range(0.9, 1.5) : this.rng.range(1.6, 3.4);
      const sz = small ? this.rng.range(0.8, 1.1) : this.rng.range(1.4, 2.4);
      const at = this.spot(sx, sz, 1.1);
      if (at) this.box(PROP_KIND.hvac, at[0], at[1], 0, sx, small ? this.rng.range(0.8, 1.1) : this.rng.range(1.1, 1.9), sz);
    }
  }

  /** 계단실·승강기 기계실. */
  housing(big: boolean): void {
    let sx = big ? this.rng.range(4, 6.5) : this.rng.range(2.6, 3.8);
    let sz = big ? this.rng.range(4.5, 7.5) : this.rng.range(3, 4.5);
    const sy = big ? this.rng.range(3.8, 5.2) : this.rng.range(2.8, 3.4);
    let at = this.spot(sx, sz, 1.2);
    if (!at) {
      sx *= 0.7;
      sz *= 0.7;
      at = this.spot(sx, sz, 1);
    }
    if (at) this.box(PROP_KIND.housing, at[0], at[1], 0, sx, sy, sz);
  }

  /** 받침 위 물탱크(뉴욕식 나무 탱크): 다리 4 + 받침판 + 탱크. */
  tank(): void {
    const dia = this.rng.range(3, 4.4);
    const deck = dia + 0.5;
    const at = this.spot(deck, deck, 1.2);
    if (!at) return;
    const lift = this.rng.range(2.2, 3.2);
    const [u, v] = at;
    for (const [a, e] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ] as const) {
      this.box(PROP_KIND.steel, u + a * (deck / 2 - 0.2), v + e * (deck / 2 - 0.2), 0, 0.28, lift - 0.3, 0.28);
    }
    this.box(PROP_KIND.steel, u, v, lift - 0.3, deck, 0.3, deck);
    this.add(PROP_SHAPE.round, PROP_KIND.tank, u, v, lift, dia, this.rng.range(3.2, 4.4), dia, this.rng.range(0.8, 1.3));
  }

  /** 안테나 기둥 + 꼭대기 항공 장애등. */
  mast(height: number): void {
    const dia = this.rng.range(0.3, 0.5);
    const at = this.spot(dia, dia, 1.5, 10);
    if (!at) return;
    this.add(PROP_SHAPE.thin, PROP_KIND.mast, at[0], at[1], 0, dia, height, dia, 0.3);
    this.add(PROP_SHAPE.thin, PROP_KIND.beacon, at[0], at[1], height + 0.3, 0.42, 0.42, 0.42, 0.12);
  }

  /** 태양광 패널 줄(기울어진 판). */
  solar(): void {
    const rows = Math.min(5, Math.floor((2 * this.V - 1) / 2.6));
    if (rows < 2) return;
    const len = Math.min(2 * this.U - 1, this.rng.range(5, 12));
    const n = this.rng.int(2, rows);
    const depth = n * 2.6;
    const at = this.spot(len, depth, 1);
    if (!at) return;
    const tilt = this.rng.range(0.38, 0.5);
    for (let k = 0; k < n; k++) {
      const v = at[1] - depth / 2 + 1.3 + k * 2.6;
      this.box(PROP_KIND.solar, at[0], v, 0.35, len, 0.06, 1.7, tilt);
    }
  }

  /** 옥상 정원: 나무 데크 + 화단 몇 개. */
  garden(): void {
    const sx = this.rng.range(4, 8);
    const sz = this.rng.range(3, 6);
    const at = this.spot(sx, sz, 0.8);
    if (at) this.box(PROP_KIND.deck, at[0], at[1], 0, sx, 0.15, sz);
    const n = this.rng.int(2, 5);
    for (let k = 0; k < n; k++) {
      const long = this.rng.range(1.8, 3.6);
      const wide = this.rng.range(0.8, 1.1);
      const along = this.rng.chance(0.5);
      const p = this.spot(along ? long : wide, along ? wide : long, 0.6);
      if (p) this.box(PROP_KIND.planter, p[0], p[1], 0, along ? long : wide, this.rng.range(0.5, 0.75), along ? wide : long);
    }
  }

  /** 덕트 토막(길고 낮은 아연 도금 상자)과 지붕 점검구. */
  ducts(n: number): void {
    for (let k = 0; k < n; k++) {
      const long = this.rng.range(3, 9);
      const thick = this.rng.range(0.5, 0.9);
      const along = this.rng.chance(0.5);
      const at = along ? this.spot(long, thick, 0.8) : this.spot(thick, long, 0.8);
      if (at) this.box(PROP_KIND.duct, at[0], at[1], 0, along ? long : thick, thick * this.rng.range(0.7, 1), along ? thick : long);
    }
    if (this.rng.chance(0.6)) {
      const at = this.spot(1.1, 1.1, 0.8);
      if (at) this.box(PROP_KIND.duct, at[0], at[1], 0, 1.1, 0.45, 1.1);
    }
  }

  /** 냉각탑(원기둥, 윗면 팬). */
  cooler(): void {
    const dia = this.rng.range(2.6, 3.8);
    const at = this.spot(dia, dia, 1.2);
    if (at) this.add(PROP_SHAPE.round, PROP_KIND.cooler, at[0], at[1], 0, dia, this.rng.range(2.2, 3.2), dia, 0);
  }

  /** 창고 천창 줄(긴 방향으로). */
  skylights(): void {
    const alongU = this.U >= this.V;
    const long = (alongU ? 2 * this.U : 2 * this.V) * this.rng.range(0.5, 0.8);
    const n = this.rng.int(2, 5);
    for (let k = 0; k < n; k++) {
      const at = alongU ? this.spot(long, 1.5, 1.6) : this.spot(1.5, long, 1.6);
      if (at) this.box(PROP_KIND.skylight, at[0], at[1], 0, alongU ? long : 1.5, 0.5, alongU ? 1.5 : long);
    }
  }

  /** 헬기장: 파라펫보다 높은 판 + 기둥 4개. 지붕 가운데를 차지한다. */
  helipad(): boolean {
    const size = Math.min(2 * this.U, 2 * this.V, 22) - 0.4;
    if (size < 13) return false;
    if (!this.spot(size, size, 0.8, 1, [0, 0])) return false;
    const lift = this.b.parapetH + 0.9;
    for (const [a, e] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ] as const) {
      this.box(PROP_KIND.steel, a * (size / 2 - 0.8), e * (size / 2 - 0.8), 0, 0.35, lift, 0.35);
    }
    this.box(PROP_KIND.helipad, 0, 0, lift, size, 0.3, size);
    return true;
  }
}

/** 덩어리 로컬 좌표에서 위층 덩어리가 차지한 사각형. */
function footprintIn(b: MassBlock, up: MassBlock, margin: number): Rect {
  const dx = up.x - b.x;
  const dz = up.z - b.z;
  const u = dx * Math.cos(b.yaw) - dz * Math.sin(b.yaw);
  const v = dx * Math.sin(b.yaw) + dz * Math.cos(b.yaw);
  return { u0: u - up.w / 2 - margin, u1: u + up.w / 2 + margin, v0: v - up.d / 2 - margin, v1: v + up.d / 2 + margin };
}

/**
 * 덩어리 지붕마다 설비를 놓는다(시드 고정). 소품은 모두 파라펫 안쪽 지붕 바닥에 서고(물탱크·헬기장은 받침 위),
 * 위층 덩어리가 올라앉은 자리는 비운다.
 */
export function planRooftops(blocks: readonly MassBlock[], detail: RoofDetail): RoofProp[] {
  const out: RoofProp[] = [];
  let helipads = 0;
  blocks.forEach((b, i) => {
    const rng = createRng((Math.floor(b.seed * 4294967296) ^ Math.imul(i + 1, 0x9e3779b1)) >>> 0);
    const roof = new Roof(b, i, rng, out);
    if (roof.U < 1 || roof.V < 1) return;
    const next = blocks[i + 1];
    if (next && next.parent === b.parent && next.base > b.base) roof.taken.push(footprintIn(b, next, 0.6));
    const topH = b.base + b.h;
    const commercial = b.style === BUILDING_STYLE.glass || b.style === BUILDING_STYLE.office;

    if (detail === 'silhouette') {
      if (!b.top) return;
      if (topH > 45) roof.housing(true);
      if (commercial && topH > 110 && rng.chance(0.6)) roof.mast(8 + rng.range(0, 14));
      return;
    }

    if (!b.top) {
      // 셋백 테라스: 정원이나 작은 설비.
      if (rng.chance(0.5)) roof.garden();
      else roof.hvac(rng.int(1, 3), false);
      return;
    }

    switch (b.style) {
      case BUILDING_STYLE.glass:
      case BUILDING_STYLE.office: {
        const pad = helipads < MAX_HELIPADS && topH >= 110 && rng.chance(0.4) && roof.helipad();
        if (pad) helipads++;
        roof.housing(topH > 60);
        roof.hvac(Math.max(1, Math.min(pad ? 3 : 8, Math.round(roof.area / 100))), false);
        if (roof.area > 150) roof.ducts(rng.int(1, roof.area > 500 ? 3 : 2));
        if (roof.area > 450 && rng.chance(0.6)) {
          roof.cooler();
          if (rng.chance(0.4)) roof.cooler();
        }
        if (topH >= 75 && rng.chance(0.55)) roof.mast(6 + topH * 0.05 + rng.range(0, 8));
        roof.vents(rng.int(0, 2));
        break;
      }
      case BUILDING_STYLE.residential: {
        roof.housing(false);
        if (roof.area > 70 && rng.chance(0.45)) roof.tank();
        const r = rng.next();
        if (roof.area > 120 && r < 0.3) roof.solar();
        else if (roof.area > 90 && r < 0.55) roof.garden();
        roof.hvac(rng.int(2, 4), true);
        roof.vents(rng.int(2, 3));
        break;
      }
      case BUILDING_STYLE.warehouse: {
        roof.skylights();
        if (rng.chance(0.35)) roof.solar();
        roof.hvac(rng.int(1, 3), false);
        roof.vents(rng.int(1, 2));
        break;
      }
      default: {
        roof.hvac(rng.int(2, 4), false);
        roof.vents(2);
      }
    }
  });
  return out;
}
