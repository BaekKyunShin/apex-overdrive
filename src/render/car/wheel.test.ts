import { Color } from 'three';
import { describe, expect, it } from 'vitest';
import { PATTERN } from './partsMaterial';
import { PORSCHE_911_GT3_RS } from './specs/porsche911';
import { buildWheel, spokeBlur } from './wheel';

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

  it('스포크 사이가 뚫려 있다: 림 면 중간 반지름에서 각도의 일부만 막혀 있다(서 있을 때 안 보이는 흐린 원판은 빼고)', () => {
    const p = wheel.getAttribute('position');
    const pbr = wheel.getAttribute('aPbr');
    const bins = new Array<number>(72).fill(0);
    for (let i = 0; i < p.count; i++) {
      if (Math.round(pbr.getW(i)) === PATTERN.blurDisc) continue;
      const r = Math.hypot(p.getY(i), p.getZ(i));
      if (p.getX(i) > 0.05 && r > 0.15 && r < 0.2) bins[Math.floor(((Math.atan2(p.getY(i), p.getZ(i)) + Math.PI) / (2 * Math.PI)) * 72) % 72]!++;
    }
    const filled = bins.filter((b) => b > 0).length;
    expect(filled).toBeLessThan(60);
    expect(filled).toBeGreaterThan(10);
  });

  it('스포크 면 바로 바깥에 흐린 원판(무늬 4)이 있다: 림색, 덮는 비율(aPbr.z)은 허브 쪽 1·스포크 사이 반지름에서 작다', () => {
    const p = wheel.getAttribute('position');
    const pbr = wheel.getAttribute('aPbr');
    const col = wheel.getAttribute('color');
    const rim = new Color(style.rimColor);
    let n = 0;
    let mid = 1;
    for (let i = 0; i < p.count; i++) {
      if (Math.round(pbr.getW(i)) !== PATTERN.blurDisc) continue;
      n++;
      const r = Math.hypot(p.getY(i), p.getZ(i));
      expect(r).toBeGreaterThan(0.04);
      expect(r).toBeLessThan(style.rimRadius);
      expect(p.getX(i)).toBeGreaterThan(0.05);
      expect(col.getX(i)).toBeCloseTo(rim.r, 5);
      expect(col.getZ(i)).toBeCloseTo(rim.b, 5);
      const cover = pbr.getZ(i);
      expect(cover).toBeGreaterThan(0);
      expect(cover).toBeLessThanOrEqual(1);
      if (r < 0.07) expect(cover).toBe(1);
      if (r > 0.14 && r < 0.18) mid = Math.min(mid, cover);
    }
    expect(n).toBeGreaterThan(30);
    // 10스포크(가는 스포크): 중간 반지름에서 대부분 비어 있다 → 뒤의 캘리퍼가 비쳐 보인다.
    expect(mid).toBeLessThan(0.5);
  });

  it('스포크 면은 흐려질 때 사라질 수 있게 따로 표시(무늬 5)되어 있다', () => {
    const pbr = wheel.getAttribute('aPbr');
    let n = 0;
    for (let i = 0; i < pbr.count; i++) if (Math.round(pbr.getW(i)) === PATTERN.spokes) n++;
    expect(n).toBeGreaterThan(100);
  });
});

describe('spokeBlur', () => {
  const kmh = (v: number, r = 0.34): number => v / 3.6 / r;

  it('서 있거나 천천히 굴러가면 0, 시속 100km면 1', () => {
    expect(spokeBlur(0, 5)).toBe(0);
    expect(spokeBlur(kmh(8), 5)).toBe(0);
    expect(spokeBlur(kmh(100), 5)).toBe(1);
  });

  it('빨라질수록 흐려지고, 스포크가 많을수록 더 일찍 흐려진다', () => {
    expect(spokeBlur(kmh(40), 5)).toBeGreaterThan(spokeBlur(kmh(25), 5));
    expect(spokeBlur(kmh(25), 10)).toBeGreaterThan(spokeBlur(kmh(25), 5));
  });

  it('후진(음수 회전)도 같은 크기로 본다', () => {
    expect(spokeBlur(-kmh(40), 5)).toBe(spokeBlur(kmh(40), 5));
  });
});
