import { describe, expect, it } from 'vitest';
import { CARS } from '../../data/cars';
import { calibrate, measureBrakeDistance, measureTopSpeed, measureZeroTo100, steadyStateLateralG, statBars } from './calibrate';

describe('calibrate', () => {
  for (const spec of CARS) {
    describe(spec.id, () => {
      const params = calibrate(spec);

      it('reaches 0-100 km/h within 5% of the target', () => {
        const t = measureZeroTo100(params);
        expect(Math.abs(t / spec.targets.zeroTo100 - 1)).toBeLessThan(0.05);
      });

      it('reaches the top speed within 3% of the target', () => {
        const v = measureTopSpeed(params) * 3.6;
        expect(Math.abs(v / spec.targets.topSpeedKmh - 1)).toBeLessThan(0.03);
      });

      it('stops from 100 km/h within 5% of the target distance', () => {
        const d = measureBrakeDistance(params);
        expect(Math.abs(d / spec.targets.brake100m - 1)).toBeLessThan(0.05);
      });

      it('holds the target lateral g on the skidpad (steady state)', () => {
        const g = steadyStateLateralG(params);
        expect(Math.abs(g / spec.targets.lateralG - 1)).toBeLessThan(0.05);
      });
    });
  }
});

describe('statBars', () => {
  it('maps each stat into 0..1 and keeps the spec ordering', () => {
    const bars = CARS.map((c) => ({ c, b: statBars(c) }));
    for (const { b } of bars) {
      for (const v of [b.topSpeed, b.acceleration, b.handling, b.braking]) {
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(1);
      }
    }
    const fastest = bars.reduce((a, x) => (x.c.targets.topSpeedKmh > a.c.targets.topSpeedKmh ? x : a));
    expect(fastest.b.topSpeed).toBe(Math.max(...bars.map((x) => x.b.topSpeed)));
    const quickest = bars.reduce((a, x) => (x.c.targets.zeroTo100 < a.c.targets.zeroTo100 ? x : a));
    expect(quickest.b.acceleration).toBe(Math.max(...bars.map((x) => x.b.acceleration)));
    const grippiest = bars.reduce((a, x) => (x.c.targets.lateralG > a.c.targets.lateralG ? x : a));
    expect(grippiest.b.handling).toBe(Math.max(...bars.map((x) => x.b.handling)));
    const bestBrakes = bars.reduce((a, x) => (x.c.targets.brake100m < a.c.targets.brake100m ? x : a));
    expect(bestBrakes.b.braking).toBe(Math.max(...bars.map((x) => x.b.braking)));
  });
});
