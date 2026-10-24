import { describe, expect, it } from 'vitest';
import { CITY_CIRCUIT, CITY_OVERPASS } from '../../../data/tracks/city';
import { buildTrack } from '../../../sim/track/track';
import { planCity, type BuildingSpot } from './cityPlan';
import { TrackField } from './placement';

const track = buildTrack(CITY_CIRCUIT.layout);
const field = new TrackField(track);
const plan = planCity(track, CITY_CIRCUIT, CITY_OVERPASS, 7, 1);

/** 점에서 회전된 건물 바닥 사각형까지 거리(안이면 0). */
function distToBuilding(x: number, z: number, b: BuildingSpot): number {
  const dx = x - b.x;
  const dz = z - b.z;
  const u = dx * Math.cos(b.yaw) - dz * Math.sin(b.yaw);
  const v = dx * Math.sin(b.yaw) + dz * Math.cos(b.yaw);
  const ou = Math.max(0, Math.abs(u) - b.w / 2);
  const ov = Math.max(0, Math.abs(v) - b.d / 2);
  return Math.hypot(ou, ov);
}

/** 바다 쪽 산책로 나무(옆 24m가 바다). */
function promenade(x: number, z: number): boolean {
  for (let a = 0; a < 16; a++) {
    const t = (a / 16) * Math.PI * 2;
    if (plan.isSea(x + Math.cos(t) * 22, z + Math.sin(t) * 22)) return true;
  }
  return false;
}

describe('planCity 가로수', () => {
  it('도로·런오프·벽(+2.5m) 위에도, 바다 위에도 없다', () => {
    expect(plan.trees.length).toBeGreaterThan(0);
    for (const t of plan.trees) {
      expect(field.clear(t.x, t.z, 2.5), `tree at ${t.x.toFixed(0)},${t.z.toFixed(0)}`).toBe(true);
      expect(plan.isSea(t.x, t.z)).toBe(false);
    }
  });

  it('가로등 기둥과 5m 이상, 서로 8m 이상 떨어진다', () => {
    for (const t of plan.trees) {
      for (const l of plan.lamps) expect(Math.hypot(t.x - l.x, t.z - l.z)).toBeGreaterThanOrEqual(5);
    }
    for (let a = 0; a < plan.trees.length; a++) {
      for (let b = a + 1; b < plan.trees.length; b++) {
        const p = plan.trees[a]!;
        const q = plan.trees[b]!;
        expect(Math.hypot(p.x - q.x, p.z - q.z)).toBeGreaterThanOrEqual(8);
      }
    }
  });

  it('건물 벽에서 2m 이상 떨어져 수관이 벽을 뚫지 않는다', () => {
    for (const t of plan.trees) {
      for (const b of plan.buildings) expect(distToBuilding(t.x, t.z, b), `tree at ${t.x.toFixed(0)},${t.z.toFixed(0)}`).toBeGreaterThanOrEqual(2);
    }
  });

  it('시내 보도에도 일정 간격 가로수 줄이 있다(해안만이 아니라)', () => {
    const city = plan.trees.filter((t) => !promenade(t.x, t.z));
    expect(city.length).toBeGreaterThan(50);
    // 줄: 같은 쪽 이웃 나무가 12~20m 안에 있다.
    const inRow = city.filter((t) => city.some((o) => o !== t && Math.hypot(o.x - t.x, o.z - t.z) < 20));
    expect(inRow.length / city.length).toBeGreaterThan(0.75);
  });

  it('같은 시드면 같은 가로수', () => {
    const again = planCity(track, CITY_CIRCUIT, CITY_OVERPASS, 7, 1);
    expect(again.trees).toEqual(plan.trees);
  });
});
