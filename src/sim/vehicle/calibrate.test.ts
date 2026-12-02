import { describe, expect, it } from 'vitest';
import { CARS } from '../../data/cars';
import { HANDLING_META } from '../../data/handling';
import { deriveParams } from './params';
import { BASE_GRIP, CORNER_GRIP, DRIFT_GRIP, GAME_BRAKE, GAME_GRIP, calibrate, gameTargets, measureBrakeDistance, measureTopSpeed, measureZeroTo100, steadyStateLateralG, statBars } from './calibrate';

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

      // 옆 마찰은 정상 선회 계산으로 실차 × BASE_GRIP에 맞춘 뒤 꾹 누름 배수(CORNER_GRIP)만큼 전 차종 같은 비율로 올린다.
      it('정상 선회: 꾹 누름 배수 전 차가 실차 × 1.75배 횡G를 내고, 안정성 보조 한계(muLat × latEfficiency)는 게임 목표 횡G', () => {
        const g = steadyStateLateralG(calibrate(spec, 1));
        expect(Math.abs(g / (spec.targets.lateralG * BASE_GRIP) - 1)).toBeLessThan(0.05);
        expect((params.muLat * params.latEfficiency) / gameTargets(spec).lateralG).toBeCloseTo(1, 2);
      });
    });
  }
});

describe('게임 접지력(상용 레이싱 게임처럼)', () => {
  // 1.3 → 1.45: 사용자 피드백(2026-10-25) "고속 코너에서 직진하듯 벽에 박는다".
  // 1.45 → 1.75: 사용자 피드백(2026-12-02) "방향키로 꺾어도 덜 돈다".
  // × 1.17(꾹 누름): 사용자 피드백(2026-12-02) "급한 코너에 조금 빠르게 들어가면 잘 안 돈다, 15~20% 더" — 톡 반응·드리프트는 그대로.
  it('코너 접지력은 실차의 1.75 × 1.17배, 제동거리는 0.8배로 잡고 차종 간 순서는 그대로', () => {
    expect(BASE_GRIP).toBeCloseTo(1.75);
    expect(CORNER_GRIP).toBeCloseTo(1.17);
    expect(GAME_GRIP).toBeCloseTo(1.75 * 1.17, 6);
    expect(GAME_BRAKE).toBeCloseTo(0.8);
    for (const spec of CARS) {
      expect(gameTargets(spec).lateralG).toBeCloseTo(spec.targets.lateralG * 1.75 * 1.17, 6);
      expect(gameTargets(spec).brake100m).toBeCloseTo(spec.targets.brake100m * 0.8, 6);
      expect(gameTargets(spec).topSpeedKmh).toBe(spec.targets.topSpeedKmh);
    }
  });

  it('꾹 누름 배수 1이면 올리기 전 차다(요 관성 그대로, 드리프트 1.45/1.75)', () => {
    for (const spec of CARS) {
      const base = calibrate(spec, 1);
      expect(base.driftGrip).toBeCloseTo(DRIFT_GRIP / BASE_GRIP, 6);
      expect(base.inertiaYaw).toBeCloseTo(deriveParams(spec).inertiaYaw, 6);
    }
  });

  it('옆 마찰과 안정성 보조 한계를 전 차종 같은 비율(CORNER_GRIP)로 올린다', () => {
    for (const spec of CARS) {
      const now = calibrate(spec);
      const base = calibrate(spec, 1);
      expect(now.muLat / base.muLat).toBeCloseTo(CORNER_GRIP, 6);
      expect((now.muLat * now.latEfficiency) / (base.muLat * base.latEfficiency)).toBeCloseTo(CORNER_GRIP, 6);
    }
  });

  it('드리프트 중 옆 마찰(muLat × driftGrip)은 기준 차와 같다(미끄러지며 속도를 잃는 정도 그대로)', () => {
    for (const spec of CARS) {
      const now = calibrate(spec);
      const base = calibrate(spec, 1);
      expect(now.muLat * now.driftGrip).toBeCloseTo(base.muLat * base.driftGrip, 6);
    }
  });

  it('옆 마찰을 올린 만큼 요 관성을 키워 처음 돌기 시작하는 빠르기는 그대로 둔다', () => {
    for (const spec of CARS) {
      const now = calibrate(spec);
      const base = calibrate(spec, 1);
      expect(now.inertiaYaw / base.inertiaYaw).toBeCloseTo((now.muLat / base.muLat) ** 1.5, 6);
    }
  });
});

describe('statBars', () => {
  it('핸들링 막대: 게임 선회 한계가 가장 낮은 차는 0 근처, 가장 높은 차는 1 근처, 순서는 그대로', () => {
    const rows = CARS.map((c) => ({ g: HANDLING_META.cars[c.id]!.gameG, bar: statBars(c).handling })).sort((a, b) => a.g - b.g);
    expect(rows[0]!.bar).toBeGreaterThanOrEqual(0);
    expect(rows[0]!.bar).toBeLessThan(0.15);
    expect(rows.at(-1)!.bar).toBeGreaterThan(0.85);
    expect(rows.at(-1)!.bar).toBeLessThanOrEqual(1);
    for (let i = 1; i < rows.length; i++) expect(rows[i]!.bar).toBeGreaterThan(rows[i - 1]!.bar);
  });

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
    // 핸들링은 실차 제원이 아니라 게임 안 선회 한계 순서(사용자 결정 2026-12-02).
    const gameG = (x: (typeof bars)[number]): number => HANDLING_META.cars[x.c.id]!.gameG;
    const grippiest = bars.reduce((a, x) => (gameG(x) > gameG(a) ? x : a));
    expect(grippiest.b.handling).toBe(Math.max(...bars.map((x) => x.b.handling)));
    const bestBrakes = bars.reduce((a, x) => (x.c.targets.brake100m < a.c.targets.brake100m ? x : a));
    expect(bestBrakes.b.braking).toBe(Math.max(...bars.map((x) => x.b.braking)));
  });
});
