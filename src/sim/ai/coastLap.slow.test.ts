import { describe, expect, it } from 'vitest';
import { CARS } from '../../data/cars';
import { COAST_CIRCUIT } from '../../data/tracks/coast';
import { createContact, resolveWalls } from '../collision/collision';
import { buildTrack } from '../track/track';
import { calibrate } from '../vehicle/calibrate';
import { FULL_ASSISTS, emptyInput } from '../vehicle/types';
import { Vehicle } from '../vehicle/vehicle';
import { AiDriver } from './driver';
import { buildRacingLine } from './racingLine';
import { testLap } from './testDriver';

const DT = 1 / 120;
const track = buildTrack(COAST_CIRCUIT.layout);

/** 레이싱 라인을 따르는 실제 AI로 한 바퀴(Game과 같은 라인 옵션). */
function aiLap(carId: string): { time: number; wallHits: number } {
  const line = buildRacingLine(track, { margin: 1.5, lateralAccel: 10, brakeAccel: 9, topSpeed: 90 });
  const v = new Vehicle(calibrate(CARS.find((c) => c.id === carId)!));
  v.placeAt(track, COAST_CIRCUIT.startS);
  const ai = new AiDriver(track, line, v, { pace: 1, seed: 1 });
  const contact = createContact();
  const input = emptyInput();
  let travelled = 0;
  let prevS = v.q.s;
  let wallHits = 0;
  for (let t = 0; t < 200; t += DT) {
    ai.update(DT, [v], input);
    v.step(DT, input, { track, gripScale: 1, assists: FULL_ASSISTS });
    if (resolveWalls(v, track, contact) > 0) wallHits++;
    const ds = (v.q.s - prevS + track.length) % track.length;
    if (ds < track.length / 2) travelled += ds;
    prevS = v.q.s;
    if (travelled >= track.length) return { time: t, wallHits };
  }
  return { time: Infinity, wallHits };
}

// 시간 상한: 첫 실행(마른 노면 최장 79.9s, 빗길 최장 83.4s) + 10%.
describe('Crescent Bay Circuit 완주', () => {
  for (const id of CARS.map((c) => c.id)) {
    it(`${id}: 마른 노면에서 벽에 닿지 않고 한 바퀴`, () => {
      const r = testLap(track, COAST_CIRCUIT.startS, id);
      console.log(id, r);
      expect(r.time).toBeLessThan(88);
      expect(r.wallHits).toBe(0);
    });
  }
  for (const id of ['mazda-rx7', 'porsche-911-gt3-rs', 'bugatti-chiron-super-sport']) {
    it(`${id}: 빗길(그립 0.82)에서도 완주`, () => {
      const r = testLap(track, COAST_CIRCUIT.startS, id, 0.82);
      expect(r.time).toBeLessThan(92);
      expect(r.wallHits).toBe(0);
    });
  }
  for (const id of ['mazda-rx7', 'porsche-911-gt3-rs', 'bugatti-chiron-super-sport']) {
    it(`${id}: 레이싱 라인 AI도 벽에 닿지 않고 시험 운전자보다 빨리 한 바퀴`, () => {
      const r = aiLap(id);
      const baseline = testLap(track, COAST_CIRCUIT.startS, id);
      console.log('ai', id, r.time.toFixed(1), 'test', baseline.time.toFixed(1), 'walls', r.wallHits);
      expect(r.wallHits).toBe(0);
      expect(r.time).toBeLessThan(baseline.time);
    });
  }
});
