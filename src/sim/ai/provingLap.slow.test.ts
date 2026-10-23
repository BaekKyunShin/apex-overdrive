import { describe, expect, it } from 'vitest';
import { CARS } from '../../data/cars';
import { PROVING_GROUND } from '../../data/tracks/proving';
import { createContact, resolveWalls } from '../collision/collision';
import { buildTrack } from '../track/track';
import { calibrate, steadyStateLateralG } from '../vehicle/calibrate';
import { FULL_ASSISTS, emptyInput } from '../vehicle/types';
import { Vehicle } from '../vehicle/vehicle';
import { purePursuitSteer } from './purePursuit';

const DT = 1 / 120;
const track = buildTrack(PROVING_GROUND.layout);

/** 앞 120m 곡률로 목표 속도를 정하는 단순 운전자(시험용). */
function lap(carId: string): { time: number; wallHits: number; maxLateral: number } {
  const spec = CARS.find((c) => c.id === carId)!;
  const v = new Vehicle(calibrate(spec));
  v.placeAt(track, PROVING_GROUND.startS);
  const gripG = steadyStateLateralG(v.params);
  const contact = createContact();
  let travelled = 0;
  let prevS = v.q.s;
  let wallHits = 0;
  let maxLateral = 0;
  for (let t = 0; t < 400; t += DT) {
    let limit = 120;
    for (let d = 0; d < 140; d += 4) {
      const i = (v.q.index + Math.round(d / track.spacing)) % track.count;
      const k = Math.abs(track.curvature[i]!);
      const vk = Math.sqrt((gripG * 9.81 * 0.82) / Math.max(k, 1e-4));
      const brakeDist = Math.max(0, d - 8);
      limit = Math.min(limit, Math.sqrt(vk * vk + 2 * 7 * brakeDist));
    }
    const input = {
      ...emptyInput(),
      steerMode: 'direct' as const,
      steer: purePursuitSteer(v, track, Math.max(10, v.speed * 0.6), 0),
      // 미끄러지기 시작하면(차체 미끄럼각 3° 초과) 스로틀을 줄인다.
      throttle: Math.max(0, Math.min(1, (limit - v.speed) * 0.35)) * Math.max(0.15, Math.min(1, 1 - (Math.abs(v.bodySlipAngle) - 0.05) / 0.08)),
      brake: Math.max(0, Math.min(1, (v.speed - limit) * 0.25)),
    };
    v.step(DT, input, { track, gripScale: 1, assists: FULL_ASSISTS });
    if (resolveWalls(v, track, contact) > 0) wallHits++;
    const ds = (v.q.s - prevS + track.length) % track.length;
    if (ds < track.length / 2) travelled += ds;
    prevS = v.q.s;
    maxLateral = Math.max(maxLateral, Math.abs(v.q.lateral));
    if (travelled >= track.length) return { time: t, wallHits, maxLateral };
  }
  return { time: Infinity, wallHits, maxLateral };
}

describe('proving ground lap', () => {
  for (const id of CARS.map((c) => c.id)) {
    it(`${id} completes a clean lap`, () => {
      const r = lap(id);
      console.log(id, r);
      expect(r.time).toBeLessThan(150);
      expect(r.wallHits).toBe(0);
    });
  }
});
