import { describe, expect, it } from 'vitest';
import { CARS } from '../../data/cars';
import { PROVING_GROUND } from '../../data/tracks/proving';
import { buildTrack } from '../track/track';
import { calibrate } from '../vehicle/calibrate';
import { emptyInput } from '../vehicle/types';
import { Vehicle } from '../vehicle/vehicle';
import { GhostRecorder } from './ghostRecorder';
import { MOTION_EVERY } from './ghostTypes';

const track = buildTrack(PROVING_GROUND.layout);
const car = (): Vehicle => {
  const v = new Vehicle(calibrate(CARS[0]!));
  v.placeAt(track, PROVING_GROUND.startS);
  return v;
};

describe('GhostRecorder', () => {
  it('begin에서 0초 자세 하나, 그 뒤 틱 4개마다(30Hz) 하나를 남긴다', () => {
    const v = car();
    const rec = new GhostRecorder();
    rec.begin(v);
    for (let t = 0; t < MOTION_EVERY * 3; t++) rec.onTick(t, emptyInput(), false, v);
    expect(rec.motion.length).toBe(4);
    expect(rec.motion[0]).toMatchObject({ x: v.x, z: v.z });
  });

  it('조작은 바뀐 틱만 남긴다', () => {
    const v = car();
    const rec = new GhostRecorder();
    rec.begin(v);
    const input = emptyInput();
    rec.onTick(0, input, false, v);
    rec.onTick(1, input, false, v);
    input.throttle = 1;
    rec.onTick(2, input, false, v);
    rec.onTick(3, input, false, v);
    input.steer = -1;
    rec.onTick(4, input, false, v);
    const log = rec.log();
    expect(log.changes.map((c) => c.tick)).toEqual([0, 2, 4]);
    expect(log.changes[2]).toMatchObject({ throttle: 1, steer: -1, steerMode: 'keyboard' });
    expect(log.ticks).toBe(5);
  });

  it('트랙 복귀한 틱 번호를 따로 남긴다', () => {
    const v = car();
    const rec = new GhostRecorder();
    rec.begin(v);
    rec.onTick(0, emptyInput(), false, v);
    rec.onTick(1, emptyInput(), true, v);
    expect(rec.log().recovers).toEqual([1]);
  });

  it('begin은 앞 판 기록을 지운다', () => {
    const v = car();
    const rec = new GhostRecorder();
    rec.begin(v);
    rec.onTick(0, { ...emptyInput(), throttle: 1 }, true, v);
    rec.begin(v);
    expect(rec.log()).toEqual({ changes: [], recovers: [], ticks: 0 });
    expect(rec.motion.length).toBe(1);
  });
});
