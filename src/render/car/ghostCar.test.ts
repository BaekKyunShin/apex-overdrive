import { describe, expect, it } from 'vitest';
import { ghostFade } from './ghostCar';

describe('ghostFade(카메라 거리 → 반투명한 차 불투명도 배수)', () => {
  it('2m 안에서는 0, 6m 이상에서는 1', () => {
    expect(ghostFade(0)).toBe(0);
    expect(ghostFade(2)).toBe(0);
    expect(ghostFade(6)).toBe(1);
    expect(ghostFade(10)).toBe(1);
  });

  it('2~6m에서 끊김 없이 늘어난다(양 끝은 기울기 0)', () => {
    let prev = ghostFade(2);
    for (let d = 2.1; d <= 6; d += 0.1) {
      const f = ghostFade(d);
      expect(f).toBeGreaterThan(prev);
      prev = f;
    }
    expect(ghostFade(4)).toBeCloseTo(0.5, 6);
    // smoothstep: 끝 근처 변화가 가운데보다 작다
    expect(ghostFade(2.2) - ghostFade(2)).toBeLessThan(ghostFade(4.1) - ghostFade(3.9));
  });

  it('NaN·음수는 0', () => {
    expect(ghostFade(Number.NaN)).toBe(0);
    expect(ghostFade(-3)).toBe(0);
  });
});
