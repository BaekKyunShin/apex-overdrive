import { describe, expect, it } from 'vitest';
import { CARS } from '../../data/cars';
import { PROVING_GROUND } from '../../data/tracks/proving';
import { buildTrack } from '../track/track';
import { calibrate } from '../vehicle/calibrate';
import { FULL_ASSISTS, emptyInput, type DriverInput } from '../vehicle/types';
import { Vehicle } from '../vehicle/vehicle';
import { GhostRecorder, frameOf } from './ghostRecorder';
import { MOTION_EVERY, type MotionFrame } from './ghostTypes';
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

/** 한 틱 돌고 기록기에 알린다(Game이 하는 순서). */
function step(run: SoloRun, rec: GhostRecorder, input: DriverInput): void {
  const r = run.tick(input);
  rec.onTick(run, input, r);
}

describe('GhostRecorder', () => {
  it('begin에서 0틱 자세 하나, 그 뒤 틱 4개마다(30Hz) 그 틱이 끝난 자세를 남긴다', () => {
    const run = makeRun();
    const rec = new GhostRecorder();
    rec.begin(run);
    // at[n] = n틱을 돈 뒤의 자세
    const at: MotionFrame[] = [frameOf(run.vehicle)];
    const input = gas();
    for (let t = 0; t < MOTION_EVERY * 3 + 1; t++) {
      step(run, rec, input);
      at.push(frameOf(run.vehicle));
    }
    expect(rec.motion.length).toBe(4);
    rec.motion.forEach((m, k) => expect(m, `motion[${k}]`).toEqual(at[MOTION_EVERY * k]));
    // 이웃 틱 자세가 서로 달라야 위 비교가 한 틱 어긋남을 잡는다(가속 중이라 속도가 틱마다 다르다).
    expect(at[MOTION_EVERY]!.speed).not.toBe(at[MOTION_EVERY - 1]!.speed);
    expect(at[MOTION_EVERY]!.speed).not.toBe(at[MOTION_EVERY + 1]!.speed);
  });

  it('조작은 바뀐 틱만 남긴다', () => {
    const run = makeRun();
    const rec = new GhostRecorder();
    rec.begin(run);
    const input = emptyInput();
    step(run, rec, input);
    step(run, rec, input);
    input.throttle = 1;
    step(run, rec, input);
    step(run, rec, input);
    input.steer = -1;
    step(run, rec, input);
    const log = rec.log();
    expect(log.changes.map((c) => c.tick)).toEqual([0, 2, 4]);
    expect(log.changes[2]).toMatchObject({ throttle: 1, steer: -1, steerMode: 'keyboard' });
    expect(log.ticks).toBe(5);
  });

  it('트랙 복귀한 틱 번호를 따로 남긴다', () => {
    const run = makeRun();
    const rec = new GhostRecorder();
    rec.begin(run);
    step(run, rec, gas());
    run.requestRecover();
    step(run, rec, gas());
    step(run, rec, gas());
    expect(rec.log().recovers).toEqual([1]);
  });

  it('begin은 새 배열로 시작한다: 앞 판 움직임을 쥔 쪽(재생)은 그대로다', () => {
    const rec = new GhostRecorder();
    const first = makeRun();
    rec.begin(first);
    for (let t = 0; t < MOTION_EVERY; t++) step(first, rec, gas());
    first.requestRecover();
    step(first, rec, gas());
    const old = rec.motion;
    expect(old.length).toBe(2);
    rec.begin(makeRun());
    expect(old.length).toBe(2);
    expect(rec.motion).not.toBe(old);
    expect(rec.motion.length).toBe(1);
    expect(rec.log()).toEqual({ changes: [], recovers: [], ticks: 0 });
  });

  it('begin은 출발 신호 순간(0틱)에만 한다', () => {
    const run = makeRun();
    run.tick(gas());
    expect(() => new GhostRecorder().begin(run)).toThrow();
  });

  it('틱마다 한 번만 알린다: 같은 틱을 두 번 알리거나 틱을 건너뛰면 멈춘다', () => {
    const run = makeRun();
    const rec = new GhostRecorder();
    rec.begin(run);
    const r = run.tick(gas());
    rec.onTick(run, gas(), r);
    expect(() => rec.onTick(run, gas(), r)).toThrow();
    run.tick(gas());
    const skipped = run.tick(gas());
    expect(() => rec.onTick(run, gas(), skipped)).toThrow();
  });
});
