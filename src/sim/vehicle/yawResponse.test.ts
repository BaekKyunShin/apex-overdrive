import { describe, expect, it } from 'vitest';
import { CARS } from '../../data/cars';
import { buildTrack } from '../track/track';
import { calibrate, gameTargets } from './calibrate';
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

/** 가속 페달을 살짝 밟고 조향 키를 1.5초 꾹 눌렀을 때 바뀐 진행 방향(도). */
function turnDeg(id: string, kmh: number): number {
  const v = new Vehicle(calibrate(CARS.find((c) => c.id === id)!));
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
