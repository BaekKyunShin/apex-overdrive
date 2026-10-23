import { describe, expect, it } from 'vitest';
import { approach, clamp, damp, inverseLerp, lerp, remap, smoothstep, wrapAngle, angleDelta } from './math';

describe('clamp', () => {
  it('keeps values inside the range', () => {
    expect(clamp(5, 0, 10)).toBe(5);
    expect(clamp(-1, 0, 10)).toBe(0);
    expect(clamp(11, 0, 10)).toBe(10);
  });
});

describe('lerp / inverseLerp / remap', () => {
  it('interpolates linearly', () => {
    expect(lerp(10, 20, 0.25)).toBe(12.5);
  });
  it('inverts interpolation', () => {
    expect(inverseLerp(10, 20, 15)).toBe(0.5);
  });
  it('remaps between ranges and clamps by default', () => {
    expect(remap(5, 0, 10, 100, 200)).toBe(150);
    expect(remap(20, 0, 10, 100, 200)).toBe(200);
    expect(remap(20, 0, 10, 100, 200, false)).toBe(300);
  });
});

describe('smoothstep', () => {
  it('eases between edges', () => {
    expect(smoothstep(0, 1, -1)).toBe(0);
    expect(smoothstep(0, 1, 0.5)).toBe(0.5);
    expect(smoothstep(0, 1, 2)).toBe(1);
  });
});

describe('damp', () => {
  it('is frame-rate independent', () => {
    const oneStep = damp(0, 10, 4, 0.1);
    const twoSteps = damp(damp(0, 10, 4, 0.05), 10, 4, 0.05);
    expect(twoSteps).toBeCloseTo(oneStep, 10);
  });
  it('approaches the target without overshooting', () => {
    const v = damp(0, 10, 50, 1);
    expect(v).toBeGreaterThan(9.99);
    expect(v).toBeLessThanOrEqual(10);
  });
});

describe('approach', () => {
  it('moves toward the target by at most maxDelta', () => {
    expect(approach(0, 10, 3)).toBe(3);
    expect(approach(9, 10, 3)).toBe(10);
    expect(approach(0, -10, 3)).toBe(-3);
  });
});

describe('angles', () => {
  it('wraps angles into (-PI, PI]', () => {
    expect(wrapAngle(3 * Math.PI)).toBeCloseTo(Math.PI);
    expect(wrapAngle(-3 * Math.PI / 2)).toBeCloseTo(Math.PI / 2);
    expect(wrapAngle(0.5)).toBeCloseTo(0.5);
  });
  it('returns the shortest signed difference', () => {
    expect(angleDelta(Math.PI - 0.1, -Math.PI + 0.1)).toBeCloseTo(0.2);
    expect(angleDelta(0.2, 0.1)).toBeCloseTo(-0.1);
  });
});
