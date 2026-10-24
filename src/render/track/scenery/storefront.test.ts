import { describe, expect, it } from 'vitest';
import { CITY_CIRCUIT, CITY_OVERPASS } from '../../../data/tracks/city';
import { buildTrack } from '../../../sim/track/track';
import { BUILDING_STYLE, planCity } from './cityPlan';
import { massBlocks, type MassBlock } from './massing';
import { PROP_KIND } from './rooftops';
import { AWNING_TOP, STREET_LEVEL, planAwnings, shopBays } from './storefront';

const track = buildTrack(CITY_CIRCUIT.layout);
const plan = planCity(track, CITY_CIRCUIT, CITY_OVERPASS, 7, 1);
const blocks = massBlocks(plan.buildings);
const awnings = planAwnings(blocks);

/** 점이 덩어리 부지(+여유) 안인지. */
function inside(b: MassBlock, x: number, z: number, margin: number): boolean {
  const dx = x - b.x;
  const dz = z - b.z;
  const u = dx * Math.cos(b.yaw) - dz * Math.sin(b.yaw);
  const v = dx * Math.sin(b.yaw) + dz * Math.cos(b.yaw);
  return Math.abs(u) < b.w / 2 + margin && Math.abs(v) < b.d / 2 + margin;
}

describe('shopBays', () => {
  it('모서리 기둥 + 같은 폭 칸으로 면을 정확히 채운다', () => {
    for (let w = 6; w <= 60; w += 0.37) {
      for (const seed of [0.03, 0.41, 0.77]) {
        const s = shopBays(w, seed);
        expect(s.count).toBeGreaterThanOrEqual(1);
        expect(s.margin * 2 + s.count * s.bay).toBeCloseTo(w, 9);
        expect(s.bay).toBeGreaterThanOrEqual(3.5);
        expect(s.bay).toBeLessThanOrEqual(9.5);
        expect(s.margin).toBeGreaterThanOrEqual(0.5);
        expect(shopBays(w, seed)).toEqual(s);
      }
    }
  });

  it('너무 좁은 면은 상가가 없다', () => {
    expect(shopBays(3, 0.5).count).toBe(0);
  });
});

describe('planAwnings', () => {
  it('차양은 1층 상가가 있는 덩어리의 벽에 붙어 1.2~1.8m 내밀고, 높이는 상가 간판 아래', () => {
    expect(awnings.length).toBeGreaterThan(100);
    for (const a of awnings) {
      const b = blocks[a.block]!;
      expect(a.kind).toBe(PROP_KIND.awning);
      expect(b.base).toBe(0);
      expect(b.style === BUILDING_STYLE.warehouse || b.style === BUILDING_STYLE.pit).toBe(false);
      // 바깥쪽(로컬 +z)으로 내민 길이와 기울기
      const reach = a.sz * Math.cos(a.tilt);
      expect(reach).toBeGreaterThanOrEqual(1.2);
      expect(reach).toBeLessThanOrEqual(1.8);
      expect(a.tilt).toBeGreaterThan(0.2);
      // 안쪽 위 모서리 = 벽 위의 점, 높이 = 거리 기준 + AWNING_TOP
      const ix = a.x - Math.sin(a.yaw) * (reach / 2);
      const iz = a.z - Math.cos(a.yaw) * (reach / 2);
      const top = a.y + (a.sz / 2) * Math.sin(a.tilt) + a.sy * Math.cos(a.tilt);
      expect(top).toBeCloseTo(b.y + STREET_LEVEL + AWNING_TOP, 1);
      expect(inside(b, ix, iz, 0.05)).toBe(true);
      expect(inside(b, ix, iz, -0.05)).toBe(false);
    }
  });

  it('차양 끝이 다른 건물에 닿지 않는다', () => {
    const hits: string[] = [];
    for (const a of awnings) {
      const reach = a.sz * Math.cos(a.tilt);
      const ox = a.x + Math.sin(a.yaw) * (reach / 2);
      const oz = a.z + Math.cos(a.yaw) * (reach / 2);
      for (let k = 0; k < blocks.length; k++) {
        if (k === a.block || blocks[k]!.base > 0) continue;
        for (const side of [-0.5, 0, 0.5]) {
          const x = ox + Math.cos(a.yaw) * a.sx * side;
          const z = oz - Math.sin(a.yaw) * a.sx * side;
          if (inside(blocks[k]!, x, z, 0.3)) hits.push(`${a.block}→${k}`);
        }
      }
    }
    expect(hits).toEqual([]);
  });

  it('거리를 향하지 않는 면에는 달지 않는다', () => {
    expect(planAwnings(blocks, () => false)).toHaveLength(0);
  });

  it('같은 입력이면 같은 결과', () => {
    expect(planAwnings(blocks)).toEqual(awnings);
  });
});
