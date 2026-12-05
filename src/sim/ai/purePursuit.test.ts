import { describe, expect, it } from 'vitest';
import { CARS } from '../../data/cars';
import { deriveParams } from '../vehicle/params';
import { Vehicle } from '../vehicle/vehicle';
import { flatTrack } from '../vehicle/testTracks';
import { purePursuitSteer } from './purePursuit';

describe('purePursuitSteer', () => {
  const track = flatTrack();
  const car = new Vehicle(deriveParams(CARS[0]!));

  it('steers almost straight when the line ahead is straight', () => {
    car.placeAt(track, 0);
    expect(Math.abs(purePursuitSteer(car, track, 20, 0))).toBeLessThan(0.05);
  });

  it('steers left (negative input) toward a target on the left', () => {
    car.placeAt(track, 0);
    expect(purePursuitSteer(car, track, 20, 6)).toBeLessThan(-0.1);
    expect(purePursuitSteer(car, track, 20, -6)).toBeGreaterThan(0.1);
  });

  // 거꾸로 선 차에서 목표가 바로 뒤면 곡률이 0이 되어 그대로 직진(역주행)해 벽에 박혔다.
  it('목표가 뒤에 있으면 최대로 꺾어 돌아선다', () => {
    car.placeAt(track, 0);
    car.yaw += Math.PI;
    expect(Math.abs(purePursuitSteer(car, track, 20, 0))).toBe(1);
  });

  it('목표가 뒤쪽 옆이면 그쪽으로 최대로 꺾는다', () => {
    car.placeAt(track, 0);
    const straight = car.yaw;
    car.yaw = straight + Math.PI * 0.75;
    const a = purePursuitSteer(car, track, 20, 0);
    car.yaw = straight - Math.PI * 0.75;
    const b = purePursuitSteer(car, track, 20, 0);
    expect(Math.abs(a)).toBe(1);
    expect(b).toBe(-a);
  });
});
