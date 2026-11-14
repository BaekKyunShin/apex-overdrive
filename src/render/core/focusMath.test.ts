import { describe, expect, it } from 'vitest';
import { FOCUS_RADIUS, FOCUS_RINGS, FOCUS_TAPS, focusCoc, focusScale, focusTaps, tapCover } from './focusMath';

describe('번짐 크기(focusCoc)', () => {
  it('초점 범위 끝(start)까지는 0: 그보다 가까운 것은 모두 또렷하다', () => {
    for (const d of [0.3, 2, 9.99, 10]) expect(focusCoc(d, 10, 18)).toBe(0);
  });

  it('start + range에서 1에 닿고 그 뒤(하늘 포함)는 1에 머문다', () => {
    expect(focusCoc(28, 10, 18)).toBeCloseTo(1, 6);
    for (const d of [29, 60, 400, 1e7]) expect(focusCoc(d, 10, 18)).toBe(1);
  });

  it('거리에 따라 단조 증가하고, 실제 렌즈처럼 앞쪽에서 빨리 커진다(1/거리 차에 비례)', () => {
    let prev = 0;
    for (let d = 10; d <= 28; d += 0.25) {
      const c = focusCoc(d, 10, 18);
      expect(c).toBeGreaterThanOrEqual(prev);
      prev = c;
    }
    // 범위 한가운데에서 이미 절반을 넘는다.
    expect(focusCoc(19, 10, 18)).toBeGreaterThan(0.6);
    expect(focusCoc(13, 10, 18)).toBeCloseTo((1 / 10 - 1 / 13) * focusScale(10, 18), 9);
  });

  it('초점 거리가 달라져도 같은 식: 멀리 맞추면 같은 거리의 배경이 덜 흐리다', () => {
    expect(focusCoc(26, 14, 18)).toBeLessThan(focusCoc(26, 10, 18));
    expect(focusCoc(26, 14, 18)).toBeGreaterThan(0.5);
  });
});

describe('흐림 표본(focusTaps)', () => {
  const taps = focusTaps(FOCUS_RINGS);

  it(`가운데 1 + 고리 k마다 6k개 = ${FOCUS_TAPS}개, 모두 단위 원 안`, () => {
    expect(taps).toHaveLength(FOCUS_TAPS);
    expect(FOCUS_TAPS).toBe(1 + 3 * FOCUS_RINGS * (FOCUS_RINGS + 1));
    expect(taps[0]).toEqual({ x: 0, y: 0, r: 0 });
    for (const t of taps) {
      expect(Math.hypot(t.x, t.y)).toBeCloseTo(t.r, 9);
      expect(t.r).toBeLessThanOrEqual(1 + 1e-9);
    }
  });

  it('고리는 같은 간격으로 바깥까지 닿고, 고리마다 고르게 돌려 놓아 한쪽으로 쏠리지 않는다', () => {
    const radii = [...new Set(taps.map((t) => t.r.toFixed(6)))].map(Number);
    expect(radii).toHaveLength(FOCUS_RINGS + 1);
    radii.forEach((r, k) => expect(r).toBeCloseTo(k / FOCUS_RINGS, 6));
    expect(Math.abs(taps.reduce((s, t) => s + t.x, 0))).toBeLessThan(1e-9);
    expect(Math.abs(taps.reduce((s, t) => s + t.y, 0))).toBeLessThan(1e-9);
  });
});

describe('표본 덮임(tapCover)', () => {
  it('표본의 번짐 원이 가운데 픽셀까지 닿을 때만 보탠다: 또렷한 표본(차)은 배경으로 번지지 않는다', () => {
    // 번짐 0인 표본은 어디서도 보태지 않는다(제자리 포함: 무게는 번짐 크기에 비례).
    expect(tapCover(0, 0.4)).toBe(0);
    expect(tapCover(0, 0)).toBe(0);
    // 가장 흐린 표본은 반지름 끝까지 닿는다.
    expect(tapCover(1, 0.95)).toBeGreaterThan(0.9);
    // 조금 흐린 표본은 가까운 곳에만.
    expect(tapCover(0.3, 0.1)).toBeGreaterThan(0.25);
    expect(tapCover(0.3, 0.6)).toBe(0);
  });

  it('덮임 경계는 부드럽다(표본 고리 간격만큼)', () => {
    let prev = Infinity;
    for (let r = 0; r <= 1; r += 0.02) {
      const w = tapCover(0.5, r);
      expect(w).toBeLessThanOrEqual(prev + 1e-12);
      prev = w;
    }
    // 번짐 원 안은 온전히, 그 밖 고리 간격 절반에 걸쳐 0으로.
    expect(tapCover(0.5, 0.5)).toBeCloseTo(0.5, 9);
    const edge = tapCover(0.5, 0.5 + 0.25 / FOCUS_RINGS);
    expect(edge).toBeGreaterThan(0);
    expect(edge).toBeLessThan(0.5);
    expect(tapCover(0.5, 0.5 + 0.5 / FOCUS_RINGS)).toBe(0);
  });

  it('번짐 반지름은 화면 높이의 1~2%(차 뒤 관중·간판이 글자로 읽히지 않을 만큼, 형체는 남을 만큼)', () => {
    expect(FOCUS_RADIUS).toBeGreaterThanOrEqual(0.01);
    expect(FOCUS_RADIUS).toBeLessThanOrEqual(0.02);
  });
});
