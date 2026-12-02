import { describe, expect, it } from 'vitest';
import { CARS } from '../../data/cars';
import { DEFAULT_STEERING, SteeringFilter } from '../../input/steeringFilter';
import { buildTrack } from '../track/track';
import { BASE_GRIP, calibrate, gameTargets } from './calibrate';
import { flatTrack } from './testTracks';
import { FULL_ASSISTS, emptyInput } from './types';
import { Vehicle } from './vehicle';

const DT = 1 / 120;
// 넓은 아스팔트 원(반지름 300m, 폭 120m): 차가 노면 밖으로 나가지 않게.
const pad = buildTrack({
  points: Array.from({ length: 24 }, (_, i) => {
    const a = (i / 24) * Math.PI * 2;
    return { x: Math.cos(a) * 300, z: Math.sin(a) * 300 };
  }),
  defaultWidth: 120,
  defaultRunoff: 40,
  defaultRunoffSurface: 'asphalt',
});

/**
 * 가속 페달을 뗀 채 조향 키를 꾹 눌렀을 때(1.5초) 요레이트 최대값 / 마지막 값 − 1.
 * 가속하면 속도가 붙어 끝 요레이트가 저절로 줄므로, 꺾어 들어가는 순간만 보려고 페달을 뗀다.
 */
function overshoot(id: string, kmh: number): number {
  const v = new Vehicle(calibrate(CARS.find((c) => c.id === id)!));
  v.placeAt(pad, 10, 0);
  v.setSpeed(kmh / 3.6);
  const input = { ...emptyInput(), throttle: 0, steer: 1 };
  let peak = 0;
  let last = 0;
  for (let i = 0; i < 180; i++) {
    v.step(DT, input, { track: pad, gripScale: 1, assists: FULL_ASSISTS });
    last = Math.abs(v.yawRate);
    peak = Math.max(peak, last);
  }
  return peak / last - 1;
}

/** 조향 키를 꾹 누른 1~1.5초 구간 평균 횡가속도(g). */
function heldLatG(id: string, kmh: number): number {
  const v = new Vehicle(calibrate(CARS.find((c) => c.id === id)!));
  v.placeAt(pad, 10, 0);
  v.setSpeed(kmh / 3.6);
  const input = { ...emptyInput(), throttle: 0.3, steer: 1 };
  let sum = 0;
  let n = 0;
  for (let i = 0; i < 180; i++) {
    v.step(DT, input, { track: pad, gripScale: 1, assists: FULL_ASSISTS });
    if (i >= 120) {
      sum += Math.abs(v.accelLat);
      n++;
    }
  }
  return sum / n / 9.81;
}

describe('키보드 조향 응답', () => {
  for (const car of CARS) {
    it(`${car.id}: 고속에서 키를 눌러도 순간적으로 과하게 돌지 않는다(요레이트 초과 35% 이하)`, () => {
      expect(overshoot(car.id, 120)).toBeLessThan(0.35);
      expect(overshoot(car.id, 180)).toBeLessThan(0.35);
    });
    it(`${car.id}: 안정성 보조가 있어도 키를 꾹 누르면 목표 횡G의 90% 이상을 낸다`, () => {
      expect(heldLatG(car.id, 120)).toBeGreaterThan(gameTargets(car).lateralG * 0.9);
    });
    // 사용자 피드백(2026-10-25): 고속 코너에서 직진하듯 벽에 박는다. 코너링이 가장 약한 차도 충분히 돌아야 한다.
    it(`${car.id}: 시속 160km에서 조향 키를 1.5초 꾹 누르면 30° 넘게 돈다`, () => {
      expect(turnDeg(car.id, 160)).toBeGreaterThan(30);
    });
    // 사용자 피드백(2026-12-02): 방향키로 꺾어도 덜 돈다. 앞바퀴는 이미 접지 한계 각도라 조향각이 아니라 코너 접지력을 올린다.
    it(`${car.id}: 시속 100km에서 조향 키를 1.5초 꾹 누르면 55° 넘게 돈다`, () => {
      expect(turnDeg(car.id, 100)).toBeGreaterThan(55);
    });
  }

  it('ferrari-812-competizione: 시속 160km에서 조향 키를 1.5초 꾹 누르면 38° 넘게 돈다', () => {
    expect(turnDeg('ferrari-812-competizione', 160)).toBeGreaterThan(38);
  });
});

/** 가속 페달을 살짝 밟고 조향 키를 1.5초 꾹 눌렀을 때 바뀐 진행 방향(도). grip을 주면 그 접지력 배수로 보정한 차. */
function turnDeg(id: string, kmh: number, grip?: number): number {
  const v = new Vehicle(calibrate(CARS.find((c) => c.id === id)!, grip));
  v.placeAt(pad, 10, 0);
  v.setSpeed(kmh / 3.6);
  const input = { ...emptyInput(), throttle: 0.3, steer: 1 };
  let heading = 0;
  for (let i = 0; i < 180; i++) {
    v.step(DT, input, { track: pad, gripScale: 1, assists: FULL_ASSISTS });
    heading += Math.abs(v.yawRate) * DT;
  }
  return (heading * 180) / Math.PI;
}

const straight = flatTrack();

/**
 * 직진(가속 페달 끝까지) 중 조향 키를 0.1초 톡 쳤을 때 1.5초 동안 가장 크게 바뀐 진행 방향(도)과 1초 뒤 옆 이동(m).
 * old가 있으면 예전 선형 필터의 출력을 아날로그 경로로 그대로 넣어 예전 키보드 조향을 재현한다.
 */
function tapResponse(id: string, kmh: number, old?: SteeringFilter, grip?: number): { headDeg: number; lateral: number } {
  const v = new Vehicle(calibrate(CARS.find((c) => c.id === id)!, grip));
  v.placeAt(straight, 0);
  v.setSpeed(kmh / 3.6);
  const env = { track: straight, gripScale: 1, assists: FULL_ASSISTS };
  const cruise = { ...emptyInput(), throttle: 1 };
  for (let i = 0; i < 60; i++) v.step(DT, cruise, env);
  const yaw0 = v.yaw;
  const x0 = v.x;
  const z0 = v.z;
  let head = 0;
  let lateral = 0;
  for (let i = 0; i < 180; i++) {
    const key = i < 12 ? 1 : 0;
    const input = old ? { ...cruise, steer: old.update(key, v.speed, DT), steerMode: 'analog' as const } : { ...cruise, steer: key };
    v.step(DT, input, env);
    const d = v.yaw - yaw0;
    head = Math.max(head, Math.abs(Math.atan2(Math.sin(d), Math.cos(d))));
    if (i === 119) lateral = Math.abs((v.x - x0) * Math.cos(yaw0) - (v.z - z0) * Math.sin(yaw0));
  }
  return { headDeg: (head * 180) / Math.PI, lateral };
}

const linearFilter = (): SteeringFilter => new SteeringFilter({ ...DEFAULT_STEERING, easeInPower: 1 });

// 사용자 피드백(2026-12-02): 직선에서 좌우 화살표를 살짝만 눌러도 차가 크게 휘청한다.
describe('고속 점진 조향(키보드 톡)', () => {
  for (const car of CARS) {
    it(`${car.id}: 시속 150·200km 직진에서 0.1초 톡 친 휘청임(방향 변화·옆 이동)이 예전 선형 조향보다 40% 이상 작다`, () => {
      for (const kmh of [150, 200]) {
        const now = tapResponse(car.id, kmh);
        const before = tapResponse(car.id, kmh, linearFilter());
        expect(now.headDeg).toBeLessThan(before.headDeg * 0.6);
        expect(now.lateral).toBeLessThan(before.lateral * 0.6);
      }
    });

    it(`${car.id}: 시속 40·60km 톡 반응은 예전과 같다(±5%)`, () => {
      for (const kmh of [40, 60]) {
        const now = tapResponse(car.id, kmh);
        const before = tapResponse(car.id, kmh, linearFilter());
        expect(now.headDeg / before.headDeg).toBeGreaterThan(0.95);
        expect(now.headDeg / before.headDeg).toBeLessThan(1.05);
      }
    });
  }

  it('핸드브레이크를 당기면 고속에서도 조향이 선형으로 들어간다(드리프트 진입이 늦지 않게)', () => {
    const v = new Vehicle(calibrate(CARS.find((c) => c.id === 'mazda-rx7')!));
    v.placeAt(straight, 0);
    v.setSpeed(150 / 3.6);
    for (let i = 0; i < 6; i++) v.step(DT, { ...emptyInput(), steer: 1, handbrake: true }, { track: straight, gripScale: 1, assists: FULL_ASSISTS });
    expect(v.steering.value).toBeGreaterThan(0.2);
    expect(v.steering.value).toBeLessThan(0.9);
    expect(v.steering.output).toBeCloseTo(v.steering.value, 6);
  });
});

// 사용자 피드백(2026-12-02): 1.5초 꾹 눌러 도는 각도를 15%쯤 더(빠르게 들어가는 급한 코너), 톡 쳤을 때 밀리는 거리·각도는 그대로.
// 기준(BASE_GRIP) = 점진 조향을 넣었을 때의 접지력 배수(1.75)로 보정한 차.
describe('꾹 누르면 더 돌고 톡은 그대로', () => {
  for (const car of CARS) {
    it(`${car.id}: 시속 100km 1.5초 꾹 누름 회전각이 기준보다 10% 넘게, 시속 60·80·160km에서도 5% 넘게 크다`, () => {
      expect(turnDeg(car.id, 100) / turnDeg(car.id, 100, BASE_GRIP)).toBeGreaterThan(1.1);
      for (const kmh of [60, 80, 160]) expect(turnDeg(car.id, kmh) / turnDeg(car.id, kmh, BASE_GRIP)).toBeGreaterThan(1.05);
    });

    it(`${car.id}: 시속 40·60·150·200km 0.1초 톡의 방향 변화·옆 이동은 기준의 ±5% 안`, () => {
      for (const kmh of [40, 60, 150, 200]) {
        const now = tapResponse(car.id, kmh);
        const before = tapResponse(car.id, kmh, undefined, BASE_GRIP);
        expect(Math.abs(now.headDeg / before.headDeg - 1)).toBeLessThan(0.05);
        expect(Math.abs(now.lateral / before.lateral - 1)).toBeLessThan(0.05);
      }
    });
  }

  it('시속 100km 1.5초 꾹 누름 회전각이 12종 평균 13~22% 크다', () => {
    const ratios = CARS.map((c) => turnDeg(c.id, 100) / turnDeg(c.id, 100, BASE_GRIP));
    const mean = ratios.reduce((a, b) => a + b, 0) / ratios.length;
    expect(mean).toBeGreaterThan(1.13);
    expect(mean).toBeLessThan(1.22);
  });
});
