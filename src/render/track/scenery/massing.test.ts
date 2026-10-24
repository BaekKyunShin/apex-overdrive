import { describe, expect, it } from 'vitest';
import { CITY_CIRCUIT, CITY_OVERPASS } from '../../../data/tracks/city';
import { buildTrack } from '../../../sim/track/track';
import { BUILDING_STYLE, planCity, type BuildingSpot } from './cityPlan';
import { massBlocks, TOWER_MIN_H, type MassBlock } from './massing';

const track = buildTrack(CITY_CIRCUIT.layout);
const plan = planCity(track, CITY_CIRCUIT, CITY_OVERPASS, 7, 1);
const near = massBlocks(plan.buildings);
const far = massBlocks(plan.skyline);

/** 부지 좌표계(원래 건물 중심·방향 기준)로 바꾼 덩어리 네 모서리. */
function localCorners(b: MassBlock, p: BuildingSpot): [number, number][] {
  const fx = Math.sin(b.yaw);
  const fz = Math.cos(b.yaw);
  const lx = Math.cos(b.yaw);
  const lz = -Math.sin(b.yaw);
  const out: [number, number][] = [];
  for (const [u, v] of [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ] as const) {
    const x = b.x + lx * u * (b.w / 2) + fx * v * (b.d / 2) - p.x;
    const z = b.z + lz * u * (b.w / 2) + fz * v * (b.d / 2) - p.z;
    // 원래 건물 축으로 투영
    out.push([x * Math.cos(p.yaw) - z * Math.sin(p.yaw), x * Math.sin(p.yaw) + z * Math.cos(p.yaw)]);
  }
  return out;
}

describe('massBlocks', () => {
  it('모든 덩어리는 원래 건물 부지 안에 있고, 높이도 넘지 않는다', () => {
    for (const [blocks, spots] of [
      [near, plan.buildings],
      [far, plan.skyline],
    ] as const) {
      for (const b of blocks) {
        const p = spots[b.parent]!;
        expect(b.yaw).toBeCloseTo(p.yaw, 9);
        for (const [u, v] of localCorners(b, p)) {
          expect(Math.abs(u)).toBeLessThanOrEqual(p.w / 2 + 1e-6);
          expect(Math.abs(v)).toBeLessThanOrEqual(p.d / 2 + 1e-6);
        }
        expect(b.y).toBeCloseTo(p.y + b.base, 9);
        expect(b.base + b.h).toBeLessThanOrEqual(p.h + 1e-6);
        expect(b.w).toBeGreaterThanOrEqual(8);
        expect(b.d).toBeGreaterThanOrEqual(8);
      }
    }
  });

  it('위 덩어리는 아래 덩어리 지붕(파라펫 안쪽 바닥)에 딱 붙어 서고, 네 변 모두 안쪽으로 물러난다', () => {
    const byParent = new Map<number, MassBlock[]>();
    for (const b of near) byParent.set(b.parent, [...(byParent.get(b.parent) ?? []), b]);
    for (const list of byParent.values()) {
      expect(list[0]!.base).toBe(0);
      expect(list.filter((b) => b.top)).toHaveLength(1);
      expect(list[list.length - 1]!.top).toBe(true);
      for (let k = 1; k < list.length; k++) {
        const lower = list[k - 1]!;
        // 벽이 같은 면에 겹치면 깜빡이므로 네 변 모두 0.9m 이상 물러나야 한다.
        for (const [u, v] of localCorners(list[k]!, lower)) {
          expect(Math.abs(u)).toBeLessThanOrEqual(lower.w / 2 - 0.9 + 1e-6);
          expect(Math.abs(v)).toBeLessThanOrEqual(lower.d / 2 - 0.9 + 1e-6);
        }
        expect(list[k]!.base).toBeCloseTo(lower.base + lower.h - lower.parapetH, 9);
        // 층 경계가 이어지도록 바닥 높이는 층고의 정수배
        const floors = list[k]!.base / list[k]!.floorH;
        expect(Math.abs(floors - Math.round(floors))).toBeLessThan(1e-6);
      }
    }
  });

  it('낮은 건물·주거·창고는 그대로 한 덩어리', () => {
    plan.buildings.forEach((s, i) => {
      const own = near.filter((b) => b.parent === i);
      if (s.h < TOWER_MIN_H || s.style === BUILDING_STYLE.residential || s.style === BUILDING_STYLE.warehouse || s.style === BUILDING_STYLE.pit) {
        expect(own).toHaveLength(1);
        expect(own[0]).toMatchObject({ x: s.x, z: s.z, w: s.w, d: s.d, h: s.h, base: 0 });
      }
      expect(own.length).toBeGreaterThanOrEqual(1);
    });
  });

  it('높은 사무·유리 타워 대부분은 포디움·셋백·왕관으로 나뉜다', () => {
    const towers = plan.buildings.map((s, i) => [s, i] as const).filter(([s]) => s.h >= TOWER_MIN_H && (s.style === BUILDING_STYLE.glass || s.style === BUILDING_STYLE.office));
    expect(towers.length).toBeGreaterThan(40);
    const split = towers.filter(([, i]) => near.filter((b) => b.parent === i).length > 1).length;
    expect(split / towers.length).toBeGreaterThan(0.6);
  });

  it('덩어리마다 지붕 파라펫이 있고 높이보다 낮다', () => {
    for (const b of [...near, ...far]) {
      expect(b.parapetH).toBeGreaterThan(0.3);
      expect(b.parapetT).toBeGreaterThan(0.15);
      expect(b.parapetH).toBeLessThan(b.h * 0.5);
    }
  });

  it('같은 입력이면 같은 결과', () => {
    expect(massBlocks(plan.buildings)).toEqual(near);
  });
});
