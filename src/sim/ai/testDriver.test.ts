import { describe, expect, it } from 'vitest';
import { CARS } from '../../data/cars';
import { PROVING_GROUND } from '../../data/tracks/proving';
import { gridSlots } from '../race/session';
import { SIM_STEP } from '../step';
import { buildTrack } from '../track/track';
import { calibrate } from '../vehicle/calibrate';
import { FULL_ASSISTS, emptyInput } from '../vehicle/types';
import { Vehicle } from '../vehicle/vehicle';
import { followLine, targetSpeed } from './testDriver';

const track = buildTrack(PROVING_GROUND.layout);

function car(): Vehicle {
  const v = new Vehicle(calibrate(CARS.find((c) => c.id === 'porsche-911-gt3-rs')!));
  const slot = gridSlots(1, PROVING_GROUND.startS, track.length)[0]!;
  v.placeAt(track, slot.s, slot.lateral);
  return v;
}

describe('시험 운전자', () => {
  it('목표 속도: 긴 직선 출발점에서는 높고, 굽이 비율·노면 접지를 낮추면 낮아진다', () => {
    const v = car();
    const base = targetSpeed(track, v, 0.82);
    expect(base).toBeGreaterThan(30);
    expect(targetSpeed(track, v, 0.82, 0.68)).toBeLessThan(base);
    expect(targetSpeed(track, v, 0.4)).toBeLessThanOrEqual(base);
  });

  it('중심선 추종: 같은 차 상태면 같은 조작(direct 조향), pace를 낮추면 덜 밟는다', () => {
    const v = car();
    for (let t = 0; t < 600; t++) v.step(SIM_STEP, followLine(track, v, emptyInput()), { track, gripScale: 1, assists: FULL_ASSISTS });
    const a = followLine(track, v, emptyInput());
    expect(followLine(track, v, emptyInput())).toEqual(a);
    expect(a.steerMode).toBe('direct');
    expect(a.throttle).toBeGreaterThan(0);
    const slow = followLine(track, v, emptyInput(), 1, 0.1);
    expect(slow.throttle).toBe(0);
    expect(slow.brake).toBeGreaterThan(0);
  });
});
