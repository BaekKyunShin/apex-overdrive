import { describe, expect, it } from 'vitest';
import { DEFAULT_TIRE, combineEllipse, combineForces, lateralCurve, type CombinedForce } from './tire';

const DEG = Math.PI / 180;

describe('lateralCurve', () => {
  it('is zero without slip and odd-symmetric', () => {
    expect(lateralCurve(0, DEFAULT_TIRE)).toBe(0);
    expect(lateralCurve(-5 * DEG, DEFAULT_TIRE)).toBeCloseTo(-lateralCurve(5 * DEG, DEFAULT_TIRE), 10);
  });

  it('peaks near 1 at a slip angle between 5 and 10 degrees', () => {
    let best = 0;
    let bestAngle = 0;
    for (let a = 0; a <= 30; a += 0.1) {
      const v = lateralCurve(a * DEG, DEFAULT_TIRE);
      if (v > best) {
        best = v;
        bestAngle = a;
      }
    }
    expect(best).toBeCloseTo(1, 2);
    expect(bestAngle).toBeGreaterThan(5);
    expect(bestAngle).toBeLessThan(10);
  });

  it('keeps most of its grip when sliding far past the peak', () => {
    for (const a of [30, 60, 90]) {
      const v = lateralCurve(a * DEG, DEFAULT_TIRE);
      expect(v).toBeGreaterThan(0.85);
      expect(v).toBeLessThan(0.96);
    }
  });
});

describe('combineForces', () => {
  const out: CombinedForce = { fx: 0, fy: 0, usage: 0 };

  it('passes forces through when inside the friction circle', () => {
    combineForces(300, 400, 1000, out);
    expect(out.fx).toBe(300);
    expect(out.fy).toBe(400);
    expect(out.usage).toBeCloseTo(0.5);
  });

  it('never exceeds the friction circle', () => {
    combineForces(900, 900, 1000, out);
    expect(Math.hypot(out.fx, out.fy)).toBeLessThanOrEqual(1000 + 1e-9);
    expect(out.usage).toBeCloseTo(1);
  });

  it('gives longitudinal force priority so heavy throttle steals lateral grip', () => {
    combineForces(1200, 800, 1000, out);
    expect(out.fx).toBe(1000);
    expect(out.fy).toBeCloseTo(0, 6);
    combineForces(-600, -900, 1000, out);
    expect(out.fx).toBe(-600);
    expect(out.fy).toBeCloseTo(-800, 6);
  });
});

describe('combineEllipse', () => {
  const out: CombinedForce = { fx: 0, fy: 0, usage: 0 };

  it('uses separate longitudinal and lateral limits', () => {
    combineEllipse(1500, 0, 1200, 1000, out);
    expect(out.fx).toBe(1200);
    combineEllipse(0, 1500, 1200, 1000, out);
    expect(out.fy).toBe(1000);
  });

  it('shrinks lateral force on the ellipse when longitudinal force is large', () => {
    combineEllipse(600, 1000, 1200, 1000, out);
    expect(out.fx).toBe(600);
    expect(out.fy).toBeCloseTo(1000 * Math.sqrt(1 - 0.25), 6);
    expect(out.usage).toBeCloseTo(1, 6);
  });
});
