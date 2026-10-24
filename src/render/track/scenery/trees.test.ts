import { describe, expect, it } from 'vitest';
import { CITY_CIRCUIT, CITY_OVERPASS } from '../../../data/tracks/city';
import { buildTrack } from '../../../sim/track/track';
import { planCity, type TreeSpot } from './cityPlan';
import { TREE_ATLAS, treeInstances } from './trees';

const track = buildTrack(CITY_CIRCUIT.layout);
const plan = planCity(track, CITY_CIRCUIT, CITY_OVERPASS, 7, 1);

describe('treeInstances', () => {
  it('나무는 배치 지점(x, y, z)에 순서대로 선다(소품 배치가 같은 좌표를 피한다)', () => {
    const list = treeInstances(plan.trees, TREE_ATLAS);
    expect(list.length).toBe(plan.trees.length);
    list.forEach((t, i) => {
      expect(t.x).toBe(plan.trees[i]!.x);
      expect(t.y).toBe(plan.trees[i]!.y);
      expect(t.z).toBe(plan.trees[i]!.z);
    });
  });

  it('판 크기·키는 종 배율 × 지점 배율이고, 가로수다운 키(6~12m)다', () => {
    const spots: TreeSpot[] = [
      { x: 0, z: 0, y: 1, scale: 0.8 },
      { x: 500, z: 300, y: 2, scale: 1.25 },
    ];
    for (const t of treeInstances(spots, TREE_ATLAS)) {
      const sp = TREE_ATLAS.species[t.species]!;
      const k = sp.scale * spots.find((s) => s.x === t.x)!.scale;
      expect(t.size).toBeCloseTo(sp.size * k, 6);
      expect(t.height).toBeCloseTo(sp.height * k, 6);
      expect(t.height).toBeGreaterThan(6);
      expect(t.height).toBeLessThan(12);
      expect(t.bottom).toBeCloseTo(sp.bottom / sp.size, 6);
      expect(t.bottom).toBeLessThanOrEqual(0);
    }
  });

  it('같은 입력이면 같은 결과, 방향·무작위 값은 범위 안', () => {
    const a = treeInstances(plan.trees, TREE_ATLAS);
    const b = treeInstances(plan.trees, TREE_ATLAS);
    expect(a).toEqual(b);
    for (const t of a) {
      expect(t.yaw).toBeGreaterThanOrEqual(0);
      expect(t.yaw).toBeLessThan(Math.PI * 2);
      expect(t.seed).toBeGreaterThanOrEqual(0);
      expect(t.seed).toBeLessThan(1);
    }
    // 이웃 나무끼리 같은 방향으로 서 있지 않다(같은 모습 반복 방지).
    const yaws = new Set(a.map((t) => t.yaw.toFixed(3)));
    expect(yaws.size).toBeGreaterThan(a.length * 0.9);
  });

  it('가까운 나무(한 구획)는 같은 종으로 줄을 맞추고, 서킷 전체로는 두 종이 다 쓰인다', () => {
    const list = treeInstances(plan.trees, TREE_ATLAS);
    const used = new Set(list.map((t) => t.species));
    expect(used.size).toBe(TREE_ATLAS.species.length);
    let pairs = 0;
    let same = 0;
    for (let i = 1; i < list.length; i++) {
      const p = list[i - 1]!;
      const t = list[i]!;
      if (Math.hypot(t.x - p.x, t.z - p.z) > 20) continue;
      pairs++;
      if (t.species === p.species) same++;
    }
    expect(pairs).toBeGreaterThan(10);
    expect(same / pairs).toBeGreaterThan(0.8);
  });
});
