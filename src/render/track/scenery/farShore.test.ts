import { describe, expect, it } from 'vitest';
import { CITY_CIRCUIT } from '../../../data/tracks/city';
import { COAST_CIRCUIT } from '../../../data/tracks/coast';
import { buildTrack } from '../../../sim/track/track';
import { planCity } from './cityPlan';
import { FAR_SHORE, farShoreFrame, planFarShore } from './farShore';

describe('만 건너편 먼 해안 띠', () => {
  for (const def of [CITY_CIRCUIT, COAST_CIRCUIT]) {
    const track = buildTrack(def.layout);
    const plan = planCity(track, def, 7, 1);
    const frame = farShoreFrame(plan);
    const shore = planFarShore(frame, 7);
    const south = plan.skyline.filter((b) => Math.hypot(b.x - frame.cx, b.z - frame.cz) > 2400);

    it(`${def.id}: 띠 앞면은 모든 건너편 빌딩보다 앞(가깝게), 빌딩 바닥을 가릴 만큼 뒤로 깊다`, () => {
      expect(south.length).toBeGreaterThan(10);
      for (const b of south) {
        const r = Math.hypot(b.x - frame.cx, b.z - frame.cz);
        expect(r - Math.max(b.w, b.d) * 0.75).toBeGreaterThan(frame.rIn);
        expect(r + Math.max(b.w, b.d) * 0.75).toBeLessThan(frame.rOut);
        // 빌딩이 띠의 각도 범위 안에 선다(끝에서 공중에 뜨지 않게).
        let a = Math.atan2(b.x - frame.cx, b.z - frame.cz);
        if (a < 0) a += Math.PI * 2;
        expect(a).toBeGreaterThan(frame.a0);
        expect(a).toBeLessThan(frame.a1);
      }
    });

    it(`${def.id}: 띠는 모두 바다 위(도시 쪽 해안선과 겹치지 않는다)`, () => {
      for (let k = 0; k <= 40; k++) {
        const a = frame.a0 + ((frame.a1 - frame.a0) * k) / 40;
        const x = frame.cx + Math.sin(a) * frame.rIn;
        const z = frame.cz + Math.cos(a) * frame.rIn;
        expect(plan.isSea(x, z)).toBe(true);
      }
    });

    it(`${def.id}: 윤곽 높이는 0 이상 최대값 이하이고 양 끝에서 0으로 잦아든다`, () => {
      const h = shore.heights;
      expect(h.length).toBe(FAR_SHORE.segments + 1);
      for (const v of h) {
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(FAR_SHORE.maxHeight);
      }
      expect(h[0]).toBe(0);
      expect(h[h.length - 1]).toBe(0);
      const mid = h.slice(Math.floor(h.length * 0.3), Math.floor(h.length * 0.7));
      expect(mid.reduce((s, v) => s + v, 0) / mid.length).toBeGreaterThan(5);
    });
  }

  it('항만 크레인이 몇 개 서 있고 시드가 같으면 같은 윤곽', () => {
    const frame = { cx: 0, cz: 0, rIn: 2450, rOut: 3600, a0: 2, a1: 4.3 };
    const a = planFarShore(frame, 3);
    expect(a.cranes.length).toBeGreaterThanOrEqual(3);
    expect(a.cranes.length).toBeLessThanOrEqual(10);
    for (const c of a.cranes) {
      expect(c.height).toBeGreaterThan(35);
      expect(c.u).toBeGreaterThan(0);
      expect(c.u).toBeLessThan(1);
    }
    expect(planFarShore(frame, 3)).toEqual(a);
  });
});
