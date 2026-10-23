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
});
