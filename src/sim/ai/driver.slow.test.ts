import { describe, expect, it } from 'vitest';
import { CARS } from '../../data/cars';
import { CITY_CIRCUIT } from '../../data/tracks/city';
import { createContact, resolveCarPair, resolveWalls } from '../collision/collision';
import { buildTrack } from '../track/track';
import { calibrate } from '../vehicle/calibrate';
import { FULL_ASSISTS, emptyInput } from '../vehicle/types';
import { Vehicle } from '../vehicle/vehicle';
import { AiDriver } from './driver';
import { buildRacingLine } from './racingLine';
import { testLap } from './testDriver';

const DT = 1 / 120;
const track = buildTrack(CITY_CIRCUIT.layout);
const geometry = buildRacingLine(track, { margin: 1.5, lateralAccel: 10, brakeAccel: 9, topSpeed: 90 });

interface Racer {
  v: Vehicle;
  ai: AiDriver;
  travelled: number;
  prevS: number;
  wallHits: number;
  lapTime?: number;
}

function makeRacer(carId: string, s: number, lateral: number, pace: number): Racer {
  const v = new Vehicle(calibrate(CARS.find((c) => c.id === carId)!));
  v.placeAt(track, s, lateral);
  return { v, ai: new AiDriver(track, geometry, v, { pace, seed: s }), travelled: 0, prevS: v.q.s, wallHits: 0 };
}

/** 여러 대를 함께 달린다. 모두 laps 바퀴를 돌거나 시간이 다 되면 끝. 차끼리 큰 충돌 수를 돌려준다. */
function race(racers: Racer[], laps: number, maxTime: number): number {
  const contact = createContact();
  const input = emptyInput();
  const vehicles = racers.map((r) => r.v);
  let bigHits = 0;
  for (let t = 0; t < maxTime; t += DT) {
    for (const r of racers) {
      r.ai.update(DT, vehicles, input);
      r.v.step(DT, input, { track, gripScale: 1, assists: FULL_ASSISTS });
      if (resolveWalls(r.v, track, contact) > 0) r.wallHits++;
      const ds = (r.v.q.s - r.prevS + track.length) % track.length;
      if (ds < track.length / 2) r.travelled += ds;
      r.prevS = r.v.q.s;
      if (r.lapTime === undefined && r.travelled >= track.length * laps) r.lapTime = t;
    }
    for (let i = 0; i < racers.length; i++)
      for (let j = i + 1; j < racers.length; j++) {
        const imp = resolveCarPair(racers[i]!.v, racers[j]!.v, contact);
        if (imp > racers[i]!.v.params.mass * 3) bigHits++;
      }
    if (racers.every((r) => r.lapTime !== undefined)) break;
  }
  return bigHits;
}

describe('AI 운전자', () => {
  for (const car of CARS) {
    it(`${car.id}: 레이싱 라인으로 벽에 닿지 않고 시험 운전자보다 빨리 한 바퀴`, () => {
      const r = makeRacer(car.id, CITY_CIRCUIT.startS, 0, 1);
      race([r], 1, 200);
      const baseline = testLap(track, CITY_CIRCUIT.startS, car.id);
      console.log(car.id, 'ai', r.lapTime?.toFixed(1), 'test', baseline.time.toFixed(1), 'walls', r.wallHits);
      expect(r.lapTime).toBeDefined();
      expect(r.wallHits).toBe(0);
      expect(r.lapTime!).toBeLessThan(baseline.time);
    });
  }

  it('실력(pace)이 높으면 더 빨리 돈다', () => {
    const slow = makeRacer('audi-r8-v10', CITY_CIRCUIT.startS, 0, 0.85);
    const fast = makeRacer('audi-r8-v10', CITY_CIRCUIT.startS, 0, 1);
    race([slow], 1, 200);
    race([fast], 1, 200);
    expect(fast.lapTime!).toBeLessThan(slow.lapTime! - 2);
  });

  it('느린 앞차를 큰 충돌 없이 추월한다', () => {
    const ahead = makeRacer('mazda-rx7', CITY_CIRCUIT.startS + 40, 0, 0.8);
    const behind = makeRacer('audi-r8-v10', CITY_CIRCUIT.startS, 0, 1);
    const bigHits = race([ahead, behind], 2, 400);
    expect(behind.lapTime).toBeDefined();
    expect(behind.travelled).toBeGreaterThan(ahead.travelled);
    expect(bigHits).toBeLessThanOrEqual(1);
  });
});
