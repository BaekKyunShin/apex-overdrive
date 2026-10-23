import { describe, expect, it } from 'vitest';
import { CARS } from '../../data/cars';
import { CITY_CIRCUIT } from '../../data/tracks/city';
import { buildTrack } from '../track/track';
import { testLap } from './testDriver';

const track = buildTrack(CITY_CIRCUIT.layout);

describe('Neo City Circuit 완주', () => {
  for (const id of CARS.map((c) => c.id)) {
    it(`${id}: 마른 노면에서 벽에 닿지 않고 한 바퀴`, () => {
      const r = testLap(track, CITY_CIRCUIT.startS, id);
      console.log(id, r);
      expect(r.time).toBeLessThan(170);
      expect(r.wallHits).toBe(0);
    });
  }
  for (const id of ['mazda-rx7', 'porsche-911-gt3-rs', 'bugatti-chiron-super-sport']) {
    it(`${id}: 빗길(그립 0.82)에서도 완주`, () => {
      const r = testLap(track, CITY_CIRCUIT.startS, id, 0.82);
      expect(r.time).toBeLessThan(190);
      expect(r.wallHits).toBe(0);
    });
  }
});
