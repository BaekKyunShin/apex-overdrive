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

/** 키를 seconds 동안 누르고 있을 때 마지막 출력. */
function heldOutput(f: SteeringFilter, seconds: number, kmh: number, progressive = true): number {
  let out = 0;
  for (let i = 0; i < Math.round(seconds / DT); i++) out = f.update(1, kmh / 3.6, DT, false, progressive);
  return out;
}

/** 출력이 goal에 닿기까지 걸린 시간(초). */
function outputTime(f: SteeringFilter, target: number, goal: number, kmh: number): number {
  let t = 0;
  let out = f.output;
  while (Math.abs(out - goal) > 1e-3 && t < 5) {
    out = f.update(target, kmh / 3.6, DT);
    t += DT;
  }
  return t;
}

/** 점진 조향을 뺀 예전(선형) 필터. */
const linear = (): SteeringFilter => new SteeringFilter({ ...DEFAULT_STEERING, easeInPower: 1 });

// 사용자 피드백(2026-12-02): 직선에서 좌우 화살표를 살짝만 눌러도 차가 크게 휘청한다.
// 키보드는 켜짐/꺼짐뿐이라 "살짝"은 짧게 톡 치는 것 → 고속에서는 누르기 시작할 때 천천히, 누를수록 빠르게 꺾는다.
describe('고속 점진 조향', () => {
  it('시속 200km에서 0.1초 톡 치면 쓸 수 있는 조향의 32% 이하만 들어간다(예전 55%)', () => {
    expect(heldOutput(linear(), 0.1, 200)).toBeGreaterThan(0.5);
    expect(heldOutput(new SteeringFilter(DEFAULT_STEERING), 0.1, 200)).toBeLessThan(0.32);
  });

  it('시속 150km에서 0.1초 톡은 40% 이하(예전 62%)', () => {
    expect(heldOutput(linear(), 0.1, 150)).toBeGreaterThan(0.6);
    expect(heldOutput(new SteeringFilter(DEFAULT_STEERING), 0.1, 150)).toBeLessThan(0.4);
  });

  it('시속 80km 이하에서는 예전처럼 선형으로 들어간다(저속 코너 반응 그대로)', () => {
    for (const kmh of [10, 40, 60, 80]) {
      for (const s of [0.03, 0.06, 0.1]) expect(heldOutput(new SteeringFilter(DEFAULT_STEERING), s, kmh)).toBeCloseTo(heldOutput(linear(), s, kmh), 6);
    }
  });

  it('꾹 누르면 예전과 같은 시간에 끝까지 꺾인다', () => {
    for (const kmh of [60, 100, 150, 160, 200]) {
      const now = outputTime(new SteeringFilter(DEFAULT_STEERING), 1, 1, kmh);
      expect(now).toBeGreaterThan(0.1);
      expect(Math.abs(now - outputTime(linear(), 1, 1, kmh))).toBeLessThanOrEqual(DT + 1e-9);
    }
    expect(outputTime(new SteeringFilter(DEFAULT_STEERING), 1, 1, 160)).toBeLessThan(0.2);
  });

  it('키를 떼면 고속에서도 0.1초 안에 가운데로 돌아온다', () => {
    const f = new SteeringFilter(DEFAULT_STEERING);
    heldOutput(f, 0.5, 200);
    expect(f.output).toBeCloseTo(1, 6);
    expect(outputTime(f, 0, 0, 200)).toBeLessThan(0.1);
  });

  it('미끄러지는 중(점진 끔)에는 고속에서도 선형이라 카운터스티어가 늦지 않다', () => {
    expect(heldOutput(new SteeringFilter(DEFAULT_STEERING), 0.1, 200, false)).toBeCloseTo(heldOutput(linear(), 0.1, 200), 6);
  });

  it('미끄러짐이 끝나 점진 조향으로 돌아올 때 키를 누르고 있으면 출력이 뒤로 튀지 않는다', () => {
    const f = new SteeringFilter(DEFAULT_STEERING);
    let prev = heldOutput(f, 0.08, 200, false);
    expect(prev).toBeGreaterThan(0.3);
    for (let i = 0; i < 60; i++) {
      const out = f.update(1, 200 / 3.6, DT);
      expect(out).toBeGreaterThanOrEqual(prev);
      expect(out - prev).toBeLessThan(0.1);
      prev = out;
    }
  });

  it('왼쪽도 같은 크기로 줄인다', () => {
    const f = new SteeringFilter(DEFAULT_STEERING);
    let out = 0;
    for (let i = 0; i < 12; i++) out = f.update(-1, 200 / 3.6, DT);
    expect(out).toBeCloseTo(-heldOutput(new SteeringFilter(DEFAULT_STEERING), 0.1, 200), 6);
  });

  it('아날로그(게임패드)는 모양을 입히지 않고 그대로 통과한다', () => {
    const f = new SteeringFilter(DEFAULT_STEERING);
    expect(f.update(0.37, 200 / 3.6, DT, true)).toBeCloseTo(0.37, 6);
    expect(f.output).toBeCloseTo(0.37, 6);
  });
});
