import { describe, expect, it } from 'vitest';
import { PORSCHE_911_GT3_RS } from './specs/porsche911';
import { buildWheel } from './wheel';

const style = PORSCHE_911_GT3_RS.wheel;

function extent(geo: ReturnType<typeof buildWheel>['wheel']) {
  const p = geo.getAttribute('position');
  let rMax = 0;
  let xMin = Infinity;
  let xMax = -Infinity;
  for (let i = 0; i < p.count; i++) {
    rMax = Math.max(rMax, Math.hypot(p.getY(i), p.getZ(i)));
    xMin = Math.min(xMin, p.getX(i));
    xMax = Math.max(xMax, p.getX(i));
  }
  return { rMax, xMin, xMax };
}

describe('buildWheel', () => {
  const { wheel, caliper } = buildWheel(style, 0.345, 0.3);

  it('타이어 바깥 반지름이 스펙과 같다', () => {
    expect(extent(wheel).rMax).toBeCloseTo(0.345, 2);
  });

  it('바퀴 폭이 타이어 폭 ±2cm 안이다', () => {
    const e = extent(wheel);
    expect(e.xMax - e.xMin).toBeGreaterThan(0.28);
    expect(e.xMax - e.xMin).toBeLessThan(0.32);
  });

  it('캘리퍼는 림 안쪽에 들어간다', () => {
    expect(extent(caliper).rMax).toBeLessThan(style.rimRadius - 0.01);
  });

  it('정점 속성에 NaN이 없고 색·재질 속성이 있다', () => {
    for (const g of [wheel, caliper]) {
      expect(g.getAttribute('color')).toBeDefined();
      expect(g.getAttribute('aPbr')).toBeDefined();
      const p = g.getAttribute('position').array;
      for (let i = 0; i < p.length; i++) expect(Number.isFinite(p[i])).toBe(true);
    }
  });

  it('스포크 사이가 뚫려 있다: 림 면 중간 반지름에서 각도의 일부만 막혀 있다', () => {
    const p = wheel.getAttribute('position');
    const bins = new Array<number>(72).fill(0);
    for (let i = 0; i < p.count; i++) {
      const r = Math.hypot(p.getY(i), p.getZ(i));
      if (p.getX(i) > 0.05 && r > 0.15 && r < 0.2) bins[Math.floor(((Math.atan2(p.getY(i), p.getZ(i)) + Math.PI) / (2 * Math.PI)) * 72) % 72]!++;
    }
    const filled = bins.filter((b) => b > 0).length;
    expect(filled).toBeLessThan(60);
    expect(filled).toBeGreaterThan(10);
  });
});
