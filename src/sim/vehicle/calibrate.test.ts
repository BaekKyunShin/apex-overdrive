import { describe, expect, it } from 'vitest';
import { CARS } from '../../data/cars';
import { GAME_BRAKE, GAME_GRIP, calibrate, gameTargets, measureBrakeDistance, measureTopSpeed, measureZeroTo100, steadyStateLateralG, statBars } from './calibrate';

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

      it('stops from 100 km/h within 5% of the game target distance', () => {
        const d = measureBrakeDistance(params);
        expect(Math.abs(d / gameTargets(spec).brake100m - 1)).toBeLessThan(0.05);
      });

      it('holds the game target lateral g on the skidpad (steady state)', () => {
        const g = steadyStateLateralG(params);
        expect(Math.abs(g / gameTargets(spec).lateralG - 1)).toBeLessThan(0.05);
      });
    });
  }
});

describe('게임 접지력(상용 레이싱 게임처럼)', () => {
  // 1.3 → 1.45: 사용자 피드백(2026-10-25) "고속 코너에서 직진하듯 벽에 박는다".
  // 1.45 → 1.75: 사용자 피드백(2026-12-02) "방향키로 꺾어도 덜 돈다".
  it('코너 접지력은 실차의 1.75배, 제동거리는 0.8배로 잡고 차종 간 순서는 그대로', () => {
    expect(GAME_GRIP).toBeCloseTo(1.75);
    expect(GAME_BRAKE).toBeCloseTo(0.8);
    for (const spec of CARS) {
      expect(gameTargets(spec).lateralG).toBeCloseTo(spec.targets.lateralG * 1.75, 6);
      expect(gameTargets(spec).brake100m).toBeCloseTo(spec.targets.brake100m * 0.8, 6);
      expect(gameTargets(spec).topSpeedKmh).toBe(spec.targets.topSpeedKmh);
    }
  });

  it('드리프트 중에는 접지력을 1.45배 기준으로 되돌린다(미끄러지며 속도를 잃는 정도는 그대로)', () => {
    for (const spec of CARS) expect(calibrate(spec).driftGrip).toBeCloseTo(1.45 / 1.75, 6);
  });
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
