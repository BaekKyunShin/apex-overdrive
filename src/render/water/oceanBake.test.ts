import { describe, expect, it } from 'vitest';
import {
  NORMAL_BAKE_DEFAULTS,
  bakeFoam,
  bakeNormalMap,
  bakeSlopes,
  fft,
  foamAt,
  oceanSpectrum,
  seamRatio,
} from './oceanBake';

describe('FFT', () => {
  it('정방향 뒤 역방향이면 원래 값(1/n 정규화는 역방향에서)', () => {
    const n = 16;
    const re = new Float64Array(n).map((_, i) => Math.sin(i * 1.3) + i * 0.1);
    const im = new Float64Array(n).map((_, i) => Math.cos(i * 0.7));
    const r0 = re.slice();
    const i0 = im.slice();
    fft(re, im, false);
    fft(re, im, true);
    for (let i = 0; i < n; i++) {
      expect(re[i]).toBeCloseTo(r0[i]!, 10);
      expect(im[i]).toBeCloseTo(i0[i]!, 10);
    }
  });

  it('단일 주파수 → 그 칸에만 값', () => {
    const n = 32;
    const re = new Float64Array(n).map((_, i) => Math.cos((2 * Math.PI * 3 * i) / n));
    const im = new Float64Array(n);
    fft(re, im, false);
    for (let k = 0; k < n; k++) {
      const mag = Math.hypot(re[k]!, im[k]!);
      if (k === 3 || k === n - 3) expect(mag).toBeCloseTo(n / 2, 9);
      else expect(mag).toBeCloseTo(0, 9);
    }
  });
});

describe('바다 법선 스펙트럼', () => {
  const o = { ...NORMAL_BAKE_DEFAULTS, size: 128, peak: 4, cutoff: 24 };

  it('잘림 파수 밖·직류 성분은 0, 봉우리 근처가 가장 세다', () => {
    expect(oceanSpectrum(0, 0, o)).toBe(0);
    expect(oceanSpectrum(o.cutoff + 1, 0, o)).toBe(0);
    expect(oceanSpectrum(0, o.cutoff + 3, o)).toBe(0);
    const atPeak = oceanSpectrum(o.peak, 0, o);
    expect(atPeak).toBeGreaterThan(oceanSpectrum(1, 0, o));
    expect(atPeak).toBeGreaterThan(oceanSpectrum(o.peak * 3, 0, o));
  });

  it('바람 방향(+u) 성분이 옆바람 성분보다 세다', () => {
    expect(oceanSpectrum(6, 0, o)).toBeGreaterThan(oceanSpectrum(0, 6, o) * 3);
    expect(oceanSpectrum(0, 6, o)).toBeGreaterThan(0);
    // 반대 방향 파수도 같은 세기(정지 텍스처라 진행 방향 부호는 상관없다).
    expect(oceanSpectrum(-6, 0, o)).toBeCloseTo(oceanSpectrum(6, 0, o), 12);
  });

  it('기울기장은 이음매 없이 이어지고 바람 방향 기울기가 더 크다', () => {
    const { sx, sy } = bakeSlopes(o);
    expect(seamRatio(sx, o.size, 1, 0)).toBeLessThan(1.2);
    expect(seamRatio(sy, o.size, 1, 0)).toBeLessThan(1.2);
    let vx = 0;
    let vy = 0;
    for (let i = 0; i < sx.length; i++) {
      vx += sx[i]! ** 2;
      vy += sy[i]! ** 2;
    }
    expect(vx).toBeGreaterThan(vy * 1.3);
    // 주축이 u·v에 맞는다(사선 줄무늬 없음): 기울기 상관이 거의 0.
    let vxy = 0;
    for (let i = 0; i < sx.length; i++) vxy += sx[i]! * sy[i]!;
    expect(Math.abs(vxy / Math.sqrt(vx * vy))).toBeLessThan(0.05);
    // 목표 기울기 RMS로 맞춰져 있다.
    expect(Math.sqrt((vx + vy) / sx.length)).toBeCloseTo(o.slopeRms, 6);
  });

  it('법선맵: RGB = n·0.5+0.5, 단위 법선, 위(+Z)를 향하고 평균이 수직, 이음매 없음', () => {
    const img = bakeNormalMap(o);
    expect(img.length).toBe(o.size * o.size * 3);
    let mx = 0;
    let my = 0;
    for (let i = 0; i < o.size * o.size; i++) {
      const x = img[i * 3]! / 127.5 - 1;
      const y = img[i * 3 + 1]! / 127.5 - 1;
      const z = img[i * 3 + 2]! / 127.5 - 1;
      expect(Math.hypot(x, y, z)).toBeGreaterThan(0.97);
      expect(Math.hypot(x, y, z)).toBeLessThan(1.03);
      expect(z).toBeGreaterThan(0.3);
      mx += x;
      my += y;
    }
    expect(Math.abs(mx / (o.size * o.size))).toBeLessThan(0.02);
    expect(Math.abs(my / (o.size * o.size))).toBeLessThan(0.02);
    for (const ch of [0, 1]) expect(seamRatio(img, o.size, 3, ch)).toBeLessThan(1.2);
  });

  it('시드가 같으면 같은 결과, 다르면 다른 결과', () => {
    const a = bakeNormalMap(o);
    const b = bakeNormalMap(o);
    const c = bakeNormalMap({ ...o, seed: o.seed + 1 });
    expect(a.every((v, i) => v === b[i])).toBe(true);
    expect(a.every((v, i) => v === c[i])).toBe(false);
  });

  it('부호 약속은 OpenGL 방식(+Y = 이미지 위쪽, three 기본): n.x ∝ −∂h/∂u = −sx, n.y ∝ −∂h/∂v = +∂h/∂행 = +sy', () => {
    const { sx, sy } = bakeSlopes(o);
    const img = bakeNormalMap(o);
    let agreeY = 0;
    let agreeX = 0;
    for (let i = 0; i < sx.length; i++) {
      const ny = img[i * 3 + 1]! / 127.5 - 1;
      const nx = img[i * 3]! / 127.5 - 1;
      if (Math.abs(sy[i]!) > 0.1) agreeY += Math.sign(ny) === Math.sign(sy[i]!) ? 1 : -1;
      if (Math.abs(sx[i]!) > 0.1) agreeX += Math.sign(nx) === -Math.sign(sx[i]!) ? 1 : -1;
    }
    expect(agreeY).toBeGreaterThan(0);
    expect(agreeX).toBeGreaterThan(0);
  });
});

describe('바다 물거품', () => {
  it('foamAt은 0~1이고 u·v 모두 주기 1(이음매 없음)', () => {
    for (let i = 0; i < 200; i++) {
      const u = (i * 0.137) % 1;
      const v = (i * 0.291) % 1;
      const f = foamAt(u, v, 3);
      expect(f).toBeGreaterThanOrEqual(0);
      expect(f).toBeLessThanOrEqual(1);
      expect(foamAt(u + 1, v, 3)).toBeCloseTo(f, 9);
      expect(foamAt(u, v + 1, 3)).toBeCloseTo(f, 9);
      expect(foamAt(u - 2, v + 3, 3)).toBeCloseTo(f, 9);
    }
  });

  it('구운 거품은 이음매 없고, 밝기가 고르게 퍼져 있다(문턱을 옮기면 덮는 양이 늘고 준다)', () => {
    const size = 128;
    const img = bakeFoam(size, 3);
    expect(img.length).toBe(size * size);
    expect(seamRatio(img, size, 1, 0)).toBeLessThan(1.2);
    const frac = (t: number) => img.reduce((s, v) => s + (v >= t ? 1 : 0), 0) / img.length;
    // 짙은 거품(밝은 칸)은 일부, 옅은 묵은 거품까지 치면 넓게 — 문턱을 내릴수록 덮임이 넓어져야 거품 양을 조절할 수 있다.
    expect(frac(200)).toBeGreaterThan(0.02);
    expect(frac(200)).toBeLessThan(0.15);
    expect(frac(80)).toBeGreaterThan(frac(200) + 0.1);
    expect(frac(80)).toBeLessThan(0.5);
    expect(frac(40)).toBeGreaterThan(frac(80) + 0.08);
  });
});

describe('이음매 지표', () => {
  it('주기 없는 경사(램프)는 큰 값을 낸다', () => {
    const size = 64;
    const ramp = new Float32Array(size * size).map((_, i) => i % size);
    expect(seamRatio(ramp, size, 1, 0)).toBeGreaterThan(10);
  });
});
