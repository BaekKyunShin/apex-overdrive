import { createRng } from '../../../core/rng';
import { BUILDING_STYLE } from './cityPlan';
import type { MassBlock } from './massing';
import type { TrackField } from './placement';
import { PROP_KIND, PROP_SHAPE, type RoofProp } from './rooftops';

/** 건물 상자 바닥은 지면보다 이만큼 아래(cityPlan: y = 지면 − 0.6). */
export const STREET_LEVEL = 0.6;
/** 거리에서 차양 위 끝까지(m) — 상가 유리 위, 간판 띠 아래. 셰이더 상가 배치와 맞춘다. */
export const AWNING_TOP = 3.05;
/** 1층(상가) 높이: 상자 바닥에서 이 높이까지가 상가 띠(셰이더 4.4와 같음). */
export const GROUND_FLOOR_TOP = 4.4;

export interface ShopBays {
  /** 면 양 끝 모서리 기둥 폭(m). */
  margin: number;
  /** 가게 한 칸 폭(m, 칸 사이 기둥 포함). */
  bay: number;
  count: number;
}

function fract(x: number): number {
  return x - Math.floor(x);
}

/** 면 폭 → 상가 칸 나누기. 셰이더는 이 값을 인스턴스 속성으로 받아 같은 칸을 그린다. */
export function shopBays(faceW: number, seed: number): ShopBays {
  const margin = 0.6 + 0.35 * fract(seed * 13.7);
  const inner = faceW - 2 * margin;
  if (inner < 3.5) return { margin: faceW / 2, bay: 0, count: 0 };
  const target = 4.8 + 2.6 * fract(seed * 7.9 + 0.3);
  const count = Math.min(Math.floor(inner / 3.5), Math.max(Math.ceil(inner / 9.5), Math.round(inner / target)));
  return { margin, bay: inner / count, count };
}

/** 덩어리 두 방향 면(로컬 ±x 면 = 폭 d, ±z 면 = 폭 w)의 상가 칸. */
export function blockShops(b: Pick<MassBlock, 'w' | 'd' | 'seed'>): { x: ShopBays; z: ShopBays } {
  return { x: shopBays(b.d, fract(b.seed * 3.17 + 0.11)), z: shopBays(b.w, fract(b.seed * 5.31 + 0.47)) };
}

/** 상가가 있는 덩어리(1층이 땅에 닿고, 창고·피트 건물이 아님). */
export function hasShops(b: MassBlock): boolean {
  return b.base === 0 && b.style !== BUILDING_STYLE.warehouse && b.style !== BUILDING_STYLE.pit;
}

/** (면 가운데 x, z, 바깥 법선 nx, nz) → 이 면에 차양을 달지. */
export type FacingTest = (x: number, z: number, nx: number, nz: number) => boolean;

/** 트랙 쪽을 보고, 트랙에서 reach(m) 안에 있는 면만(경주 중 보이는 거리 쪽). */
export function facingTrack(field: TrackField, reach = 48): FacingTest {
  return (x, z, nx, nz) => {
    const out = field.distance(x + nx * 4, z + nz * 4, reach + 20);
    return out < reach && out < field.distance(x - nx * 2, z - nz * 2, reach + 20);
  };
}

function inFootprint(b: MassBlock, x: number, z: number, margin: number): boolean {
  const dx = x - b.x;
  const dz = z - b.z;
  if (dx * dx + dz * dz > ((b.w + b.d) / 2 + margin) ** 2) return false;
  const u = dx * Math.cos(b.yaw) - dz * Math.sin(b.yaw);
  const v = dx * Math.sin(b.yaw) + dz * Math.cos(b.yaw);
  return Math.abs(u) < b.w / 2 + margin && Math.abs(v) < b.d / 2 + margin;
}

/**
 * 거리 쪽 상가 칸 위 천 차양(기울어진 판). 안쪽 위 모서리가 벽에 붙고 1.25~1.7m 내민다.
 * 면마다 없음 / 전부(같은 천) / 칸마다 반반을 고른다. 다른 건물에 닿는 차양은 뺀다.
 */
export function planAwnings(blocks: readonly MassBlock[], facing?: FacingTest): RoofProp[] {
  const out: RoofProp[] = [];
  const ground = blocks.filter((b) => b.base === 0);
  blocks.forEach((b, i) => {
    if (!hasShops(b)) return;
    const rng = createRng((Math.floor(b.seed * 4294967296) ^ Math.imul(i + 7, 0x85ebca6b)) >>> 0);
    const s = Math.sin(b.yaw);
    const c = Math.cos(b.yaw);
    const shops = blockShops(b);
    const faces = [
      { nx: c, nz: -s, half: b.w / 2, tx: s, tz: c, bays: shops.x, faceW: b.d },
      { nx: -c, nz: s, half: b.w / 2, tx: s, tz: c, bays: shops.x, faceW: b.d },
      { nx: s, nz: c, half: b.d / 2, tx: c, tz: -s, bays: shops.z, faceW: b.w },
      { nx: -s, nz: -c, half: b.d / 2, tx: c, tz: -s, bays: shops.z, faceW: b.w },
    ];
    for (const f of faces) {
      const mode = rng.next();
      const faceSeed = rng.next();
      const fx = b.x + f.nx * f.half;
      const fz = b.z + f.nz * f.half;
      if (mode < 0.35 || f.bays.count === 0) continue;
      if (facing && !facing(fx, fz, f.nx, f.nz)) continue;
      const all = mode < 0.55;
      const reach = rng.range(1.25, 1.7);
      const tilt = rng.range(0.28, 0.4);
      for (let k = 0; k < f.bays.count; k++) {
        if (!all && rng.chance(0.5)) continue;
        const width = f.bays.bay - 0.8;
        if (width < 2) continue;
        const uc = -f.faceW / 2 + f.bays.margin + (k + 0.5) * f.bays.bay;
        const px = fx + f.tx * uc;
        const pz = fz + f.tz * uc;
        // 차양 바깥 끝(양 끝·가운데)이 다른 건물 부지에 닿으면 뺀다.
        const hit = [-0.5, 0, 0.5].some((side) => {
          const ox = px + f.nx * reach + f.tx * width * side;
          const oz = pz + f.nz * reach + f.tz * width * side;
          return ground.some((o) => o !== b && inFootprint(o, ox, oz, 0.3));
        });
        if (hit) continue;
        const len = reach / Math.cos(tilt);
        const sy = 0.05;
        out.push({
          shape: PROP_SHAPE.box,
          kind: PROP_KIND.awning,
          x: px + f.nx * (reach / 2),
          y: b.y + STREET_LEVEL + AWNING_TOP - (len / 2) * Math.sin(tilt) - sy * Math.cos(tilt),
          z: pz + f.nz * (reach / 2),
          yaw: Math.atan2(f.nx, f.nz),
          tilt,
          sx: width,
          sy,
          sz: len,
          cap: 0,
          seed: all ? faceSeed : rng.next(),
          block: i,
        });
      }
    }
  });
  return out;
}
