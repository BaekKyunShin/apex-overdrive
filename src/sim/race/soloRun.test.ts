import { describe, expect, it } from 'vitest';
import { CARS } from '../../data/cars';
import { PROVING_GROUND } from '../../data/tracks/proving';
import { SIM_STEP } from '../step';
import { buildTrack } from '../track/track';
import { calibrate } from '../vehicle/calibrate';
import { FULL_ASSISTS, emptyInput, type DriverInput } from '../vehicle/types';
import { Vehicle } from '../vehicle/vehicle';
import { gridSlots } from './session';
import { SoloRun } from './soloRun';

const track = buildTrack(PROVING_GROUND.layout);

function makeRun(): SoloRun {
  const v = new Vehicle(calibrate(CARS[0]!));
  const slot = gridSlots(1, PROVING_GROUND.startS, track.length)[0]!;
  v.placeAt(track, slot.s, slot.lateral);
  return new SoloRun(v, { track, startS: PROVING_GROUND.startS, gripScale: 1, assists: FULL_ASSISTS });
}

const gas = (): DriverInput => ({ ...emptyInput(), throttle: 1 });

describe('SoloRun', () => {
  it('틱마다 1/120초씩 간다', () => {
    const run = makeRun();
    run.tick(emptyInput());
    run.tick(emptyInput());
    expect(run.ticks).toBe(2);
    expect(run.timeMs).toBeCloseTo(2 * SIM_STEP * 1000, 9);
  });

  it('출발선(0m)부터 10m마다 처음 지난 시각을 남긴다', () => {
    const run = makeRun();
    const input = gas();
    for (let i = 0; i < 900 && run.marks.length < 3; i++) run.tick(input);
    expect(run.marks.length).toBeGreaterThanOrEqual(3);
    expect(run.marks[0]!).toBeGreaterThan(0);
    expect(run.marks[1]!).toBeGreaterThan(run.marks[0]!);
    expect(run.marks[2]!).toBeGreaterThan(run.marks[1]!);
  });

  it('트랙 복귀 요청은 다음 틱 시작에 한 번만 한다', () => {
    const run = makeRun();
    const input = gas();
    for (let i = 0; i < 240; i++) run.tick(input);
    expect(run.vehicle.speed).toBeGreaterThan(5);
    run.requestRecover();
    expect(run.tick(emptyInput()).recovered).toBe(true);
    expect(Math.abs(run.vehicle.speed)).toBeLessThan(0.5);
    expect(run.tick(emptyInput()).recovered).toBe(false);
  });

  it('같은 조작이면 두 판이 비트 단위로 같다', () => {
    const a = makeRun();
    const b = makeRun();
    for (let i = 0; i < 600; i++) {
      const input: DriverInput = { ...gas(), steer: i % 200 < 100 ? 0.3 : -0.3 };
      a.tick(input);
      b.tick({ ...input });
    }
    expect(b.vehicle.x).toBe(a.vehicle.x);
    expect(b.vehicle.z).toBe(a.vehicle.z);
    expect(b.vehicle.yaw).toBe(a.vehicle.yaw);
    expect(b.marks).toEqual(a.marks);
  });
});
