import { describe, expect, it } from 'vitest';
import { CITY_CIRCUIT, CITY_OVERPASS } from '../../../data/tracks/city';
import { buildTrack } from '../../../sim/track/track';
import { BUILDING_STYLE, planCity } from './cityPlan';
import { Footprints, TrackField } from './placement';

const track = buildTrack(CITY_CIRCUIT.layout);
const field = new TrackField(track);
const plan = planCity(track, CITY_CIRCUIT, CITY_OVERPASS, 7, 1);

function corners(b: { x: number; z: number; yaw: number; w: number; d: number }): [number, number][] {
  const fx = Math.sin(b.yaw);
  const fz = Math.cos(b.yaw);
  const lx = Math.cos(b.yaw);
  const lz = -Math.sin(b.yaw);
  return [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ].map(([u, v]) => [b.x + lx * u! * (b.w / 2) + fx * v! * (b.d / 2), b.z + lz * u! * (b.w / 2) + fz * v! * (b.d / 2)]);
}

describe('planCity', () => {
  it('건물이 충분히 많다(도시처럼 보이게)', () => {
    expect(plan.buildings.length).toBeGreaterThan(150);
    expect(plan.skyline.length).toBeGreaterThan(80);
  });

  it('어떤 건물도 도로·런오프·벽(+2m) 위에 놓이지 않는다', () => {
    for (const b of plan.buildings) expect(field.rectClear(b.x, b.z, b.yaw, b.w, b.d, 2), `building at ${b.x.toFixed(0)},${b.z.toFixed(0)}`).toBe(true);
  });

  it('건물은 바다 위에 없다', () => {
    for (const b of plan.buildings) for (const [x, z] of corners(b)) expect(plan.isSea(x, z)).toBe(false);
  });

  it('고가도로 교각은 도로 위에 없고, 건물은 고가 아래를 피한다', () => {
    expect(plan.piers.length).toBeGreaterThan(20);
    for (const p of plan.piers) expect(field.rectClear(p.x, p.z, p.yaw, 7, 3, 1.5)).toBe(true);
    for (const b of plan.buildings) {
      for (const [x] of corners(b)) expect(Math.abs(x - CITY_OVERPASS.x0) > CITY_OVERPASS.width / 2 + 2 || b.h < 6).toBe(true);
    }
  });

  it('가로등은 벽 바깥에 서고 머리는 도로 쪽을 향한다', () => {
    expect(plan.lamps.length).toBeGreaterThan(60);
    for (const l of plan.lamps) {
      const lat = l.side * (track.lx[l.index]! * (l.x - track.px[l.index]!) + track.lz[l.index]! * (l.z - track.pz[l.index]!));
      const wall = l.side > 0 ? track.wallLeft[l.index]! : track.wallRight[l.index]!;
      expect(lat).toBeGreaterThan(wall);
      const headLat = l.side * (track.lx[l.index]! * (l.headX - track.px[l.index]!) + track.lz[l.index]! * (l.headZ - track.pz[l.index]!));
      expect(headLat).toBeLessThan(lat);
    }
  });

  it('같은 시드면 같은 도시, 다른 시드면 다른 도시', () => {
    const again = planCity(track, CITY_CIRCUIT, CITY_OVERPASS, 7, 1);
    expect(again.buildings.map((b) => b.h)).toEqual(plan.buildings.map((b) => b.h));
    const other = planCity(track, CITY_CIRCUIT, CITY_OVERPASS, 8, 1);
    expect(other.buildings.map((b) => b.h)).not.toEqual(plan.buildings.map((b) => b.h));
  });

  it('출발선 근처에 관중석이 있다', () => {
    expect(plan.grandstands.length).toBeGreaterThan(0);
  });

  it('피트 건물은 메인 직선 왼쪽에 서고 도로·런오프·벽(+2m)에 걸리지 않는다', () => {
    const p = plan.pit!;
    expect(p).toBeDefined();
    expect(p.style).toBe(BUILDING_STYLE.pit);
    expect(field.rectClear(p.x, p.z, p.yaw, p.w, p.d, 2)).toBe(true);
    const si = Math.round(CITY_CIRCUIT.startS / track.spacing);
    const lat = (p.x - track.px[si]!) * track.lx[si]! + (p.z - track.pz[si]!) * track.lz[si]!;
    expect(lat).toBeGreaterThan(track.wallLeft[si]!);
    expect(p.d).toBeGreaterThan(150);
  });

  it('피트 건물 부지에는 다른 건물·나무가 없다', () => {
    const p = plan.pit!;
    const site = new Footprints();
    site.tryAdd(p.x, p.z, p.yaw, p.w, p.d);
    for (const b of plan.buildings) expect(site.overlaps(b.x, b.z, b.yaw, b.w, b.d), `building at ${b.x.toFixed(0)},${b.z.toFixed(0)}`).toBe(false);
    for (const t of plan.trees) expect(site.overlaps(t.x, t.z, 0, 1, 1)).toBe(false);
  });

  it('앞줄 건물이 도로를 따라 촘촘히 늘어선다(벽 바깥 14m 지점의 40% 이상이 건물)', () => {
    // 앞줄은 벽에서 6~10m 물러나 16m 이상 깊으므로, 앞줄 건물이 있는 곳이면 벽 바깥 14m 지점이 건물 안이다.
    const inside = (b: { x: number; z: number; yaw: number; w: number; d: number }, x: number, z: number): boolean => {
      const dx = x - b.x;
      const dz = z - b.z;
      const u = dx * Math.cos(b.yaw) - dz * Math.sin(b.yaw);
      const v = dx * Math.sin(b.yaw) + dz * Math.cos(b.yaw);
      return Math.abs(u) <= b.w / 2 && Math.abs(v) <= b.d / 2;
    };
    let land = 0;
    let covered = 0;
    for (let i = 0; i < track.px.length; i += 5) {
      for (const side of [1, -1]) {
        const wall = side > 0 ? track.wallLeft[i]! : track.wallRight[i]!;
        const x = track.px[i]! + track.lx[i]! * side * (wall + 14);
        const z = track.pz[i]! + track.lz[i]! * side * (wall + 14);
        if (plan.isSea(x, z)) continue;
        land++;
        if (plan.buildings.some((b) => inside(b, x, z))) covered++;
      }
    }
    expect(covered / land).toBeGreaterThan(0.4);
  });
});
