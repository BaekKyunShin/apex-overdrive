import { describe, expect, it } from 'vitest';
import { DEFAULT_STEERING, SteeringFilter, steerLockFraction } from './steeringFilter';

const DT = 1 / 120;

function timeToReach(f: SteeringFilter, target: number, goal: number, speed: number): number {
  let t = 0;
  while (Math.abs(f.value - goal) > 1e-3 && t < 5) {
    f.update(target, speed, DT);
    t += DT;
  }
  return t;
}

describe('SteeringFilter', () => {
  it('ramps toward a digital input instead of jumping', () => {
    const f = new SteeringFilter(DEFAULT_STEERING);
    f.update(1, 0, DT);
    expect(f.value).toBeGreaterThan(0);
    expect(f.value).toBeLessThan(0.1);
    const t = timeToReach(f, 1, 1, 0);
    expect(t).toBeGreaterThan(0.1);
    expect(t).toBeLessThan(0.5);
  });

  it('returns to center faster than it turns in', () => {
    const rise = timeToReach(new SteeringFilter(DEFAULT_STEERING), 1, 1, 10);
    const f = new SteeringFilter(DEFAULT_STEERING);
    f.value = 1;
    const fall = timeToReach(f, 0, 0, 10);
    expect(fall).toBeLessThan(rise);
  });

  it('flips direction quickly for counter-steering', () => {
    const f = new SteeringFilter(DEFAULT_STEERING);
    f.value = 1;
    let cross = 0;
    while (f.value > 0) {
      f.update(-1, 10, DT);
      cross += DT;
    }
    const rise = timeToReach(new SteeringFilter(DEFAULT_STEERING), 1, 1, 10);
    expect(cross).toBeLessThan(rise * 0.6);
  });

  it('turns in more slowly at high speed', () => {
    const slow = timeToReach(new SteeringFilter(DEFAULT_STEERING), 1, 1, 5);
    const fast = timeToReach(new SteeringFilter(DEFAULT_STEERING), 1, 1, 70);
    expect(fast).toBeGreaterThan(slow * 1.4);
  });

  it('passes analog input through when asked', () => {
    const f = new SteeringFilter(DEFAULT_STEERING);
    f.update(0.37, 30, DT, true);
    expect(f.value).toBeGreaterThan(0.2);
  });
});

describe('steerLockFraction', () => {
  it('reduces the usable steering lock as speed rises', () => {
    expect(steerLockFraction(0, DEFAULT_STEERING)).toBe(1);
    const mid = steerLockFraction(30, DEFAULT_STEERING);
    const high = steerLockFraction(90, DEFAULT_STEERING);
    expect(mid).toBeLessThan(1);
    expect(high).toBeLessThan(mid);
    expect(high).toBeGreaterThanOrEqual(DEFAULT_STEERING.minLockFraction);
  });
});

describe('상용 레이싱 게임 같은 키보드 조향', () => {
  it('저속에서는 0.16초, 시속 150km에서도 0.3초 안에 끝까지 꺾인다', () => {
    expect(timeToReach(new SteeringFilter(DEFAULT_STEERING), 1, 1, 5)).toBeLessThan(0.16);
    expect(timeToReach(new SteeringFilter(DEFAULT_STEERING), 1, 1, 150 / 3.6)).toBeLessThan(0.3);
  });

  it('키를 떼면 0.1초 안에 가운데로 돌아온다', () => {
    const f = new SteeringFilter(DEFAULT_STEERING);
    f.value = 1;
    expect(timeToReach(f, 0, 0, 30)).toBeLessThan(0.1);
  });

  it('시속 150km에서도 조향 범위를 넉넉히 남긴다(최대의 25% 이상)', () => {
    expect(steerLockFraction(150 / 3.6, DEFAULT_STEERING)).toBeGreaterThanOrEqual(0.25);
  });

  // 사용자 피드백(2026-10-25): 고속 코너에서 핸들이 잘 안 먹고 직진하듯 벽에 박는다 → 고속 민감도를 올린다.
  it('시속 160km에서도 0.2초 안에 끝까지 꺾인다', () => {
    expect(timeToReach(new SteeringFilter(DEFAULT_STEERING), 1, 1, 160 / 3.6)).toBeLessThan(0.2);
  });

  it('시속 160km에서도 최대 조향의 30% 이상을 쓸 수 있다', () => {
    expect(steerLockFraction(160 / 3.6, DEFAULT_STEERING)).toBeGreaterThanOrEqual(0.3);
  });
});
