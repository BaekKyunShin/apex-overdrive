import { describe, expect, it } from 'vitest';
import { STRIPE_MIN_LUMINANCE, luminance, parseColor, stripeColor } from './teamColor';

/** 색상(도). 무채색이면 NaN. */
function hue(css: string): number {
  const [r, g, b] = parseColor(css)!.map((v) => v / 255) as [number, number, number];
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  if (d === 0) return NaN;
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return (h * 60 + 360) % 360;
}

describe('parseColor — 띠 색으로 오는 표기', () => {
  it('#rrggbb · #rgb · rgb(r, g, b)를 읽는다', () => {
    expect(parseColor('#0b3d91')).toEqual([11, 61, 145]);
    expect(parseColor('#0B3D91')).toEqual([11, 61, 145]);
    expect(parseColor('#f80')).toEqual([255, 136, 0]);
    expect(parseColor('rgb(255, 128, 0)')).toEqual([255, 128, 0]);
    expect(parseColor(' rgb(1,2,3) ')).toEqual([1, 2, 3]);
  });

  it('모르는 표기는 null', () => {
    expect(parseColor('')).toBeNull();
    expect(parseColor('var(--paper)')).toBeNull();
    expect(parseColor('tomato')).toBeNull();
    expect(parseColor('#12345')).toBeNull();
  });
});

describe('stripeColor — 팀 색 띠의 밝기 바닥', () => {
  it('충분히 밝은 색은 받은 그대로 돌려준다(팀 색이 바뀌지 않는다)', () => {
    for (const c of ['#00a19c', '#ffcc00', '#c9ced6', '#2aa8e0', '#1f7a3a', 'rgb(255, 128, 0)', 'rgb(0, 210, 190)']) expect(stripeColor(c)).toBe(c);
  });

  it('어두운 남색(NORDIK)·보라(MERIDIAN)는 같은 색상으로 밝힌다', () => {
    for (const dark of ['#0b3d91', '#5b2a86']) {
      const lifted = stripeColor(dark);
      expect(lifted).toMatch(/^#[0-9a-f]{6}$/);
      expect(lifted).not.toBe(dark);
      expect(luminance(parseColor(lifted)!)).toBeGreaterThanOrEqual(STRIPE_MIN_LUMINANCE);
      // 바닥까지만 올린다: 필요보다 밝히지 않는다(다른 팀 색과 섞이지 않게).
      expect(luminance(parseColor(lifted)!)).toBeLessThan(STRIPE_MIN_LUMINANCE + 0.02);
      expect(Math.abs(hue(lifted) - hue(dark))).toBeLessThan(3);
    }
  });

  it('바닥은 흑연 판 위에서 3:1(글자가 아닌 표시의 대비 기준)을 넘는 밝기다', () => {
    const panel = luminance(parseColor('#0d1015')!);
    expect((STRIPE_MIN_LUMINANCE + 0.05) / (panel + 0.05)).toBeGreaterThanOrEqual(3);
  });

  it('검정에 가까운 무채색도 보이는 회색으로 올린다', () => {
    const lifted = stripeColor('#0d0d0f');
    expect(luminance(parseColor(lifted)!)).toBeGreaterThanOrEqual(STRIPE_MIN_LUMINANCE);
    expect(stripeColor('#000')).toMatch(/^#[0-9a-f]{6}$/);
    expect(luminance(parseColor(stripeColor('#000'))!)).toBeGreaterThanOrEqual(STRIPE_MIN_LUMINANCE);
  });

  it('한 번 올린 색은 다시 넣어도 그대로다', () => {
    const once = stripeColor('#0b3d91');
    expect(stripeColor(once)).toBe(once);
  });

  it('읽지 못하는 표기는 손대지 않는다', () => {
    expect(stripeColor('var(--paper)')).toBe('var(--paper)');
    expect(stripeColor('')).toBe('');
  });
});
