import { describe, expect, it } from 'vitest';
import { CARS } from '../../data/cars';
import { PROVING_GROUND } from '../../data/tracks/proving';
import { buildTrack } from '../track/track';
import { testLap } from './testDriver';

const track = buildTrack(PROVING_GROUND.layout);

describe('proving ground lap', () => {
  for (const id of CARS.map((c) => c.id)) {
    it(`${id} completes a clean lap`, () => {
      const r = testLap(track, PROVING_GROUND.startS, id);
      console.log(id, r);
      expect(r.time).toBeLessThan(150);
      expect(r.wallHits).toBe(0);
    });
  }
});
