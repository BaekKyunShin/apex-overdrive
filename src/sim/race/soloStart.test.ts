import { describe, expect, it } from 'vitest';
import { CARS } from '../../data/cars';
import { SURFACE_GRIP } from '../../data/challenge';
import { PROVING_GROUND } from '../../data/tracks/proving';
import { buildTrack } from '../track/track';
import { assistsFor } from '../vehicle/assistLevels';
import { calibrate } from '../vehicle/calibrate';
import { flatTrack } from '../vehicle/testTracks';
import { emptyInput } from '../vehicle/types';
import { Vehicle } from '../vehicle/vehicle';
import { gridSlots } from './session';
import { SOLO_START_NITRO, soloStart, soloStartOn, startSoloRun, type SoloKey } from './soloStart';

const CAR = CARS.find((c) => c.id === 'porsche-911-gt3-rs')!;
const KEY: SoloKey = { trackId: 'proving', carId: CAR.id, surface: 'wet', assists: 2 };
const track = buildTrack(PROVING_GROUND.layout);

describe('soloStart(기록의 트랙·차·노면·보조 → 한 판을 짓는 데 필요한 전부)', () => {
  it('출발선은 트랙 정의의 startS, 접지는 노면의 SURFACE_GRIP, 보조는 그 단계 묶음, 차는 calibrate, 부스트는 가득', () => {
    const s = soloStart(KEY, track);
    expect(s.env.track).toBe(track);
    expect(s.env.startS).toBe(PROVING_GROUND.startS);
    expect(s.env.gripScale).toBe(SURFACE_GRIP.wet);
    expect(s.env.assists).toEqual(assistsFor(2));
    expect(s.params).toEqual(calibrate(CAR));
    expect(s.nitro).toBe(SOLO_START_NITRO);
    expect(SOLO_START_NITRO).toBe(1);
  });

  it('차를 세우는 자리는 그리드 첫 칸(출발선 6m 뒤 · 왼쪽 3m) — 출발선(env.startS)과 다르다', () => {
    const s = soloStart(KEY, track);
    expect(s.grid).toEqual(gridSlots(1, PROVING_GROUND.startS, track.length)[0]);
    expect(s.grid.s).toBeCloseTo(PROVING_GROUND.startS - 6, 9);
    expect(s.grid.lateral).toBe(-3);
  });

  it('트랙을 넘기지 않으면 트랙 정의로 짓는다(같은 표본)', () => {
    const s = soloStart(KEY);
    expect(s.env.track).not.toBe(track);
    expect(s.env.track.length).toBe(track.length);
    expect(s.env.track.px).toEqual(track.px);
    expect(s.grid).toEqual(soloStart(KEY, track).grid);
  });

  it('모르는 트랙·차는 받지 않는다(검증 서버가 그대로 거절한다)', () => {
    expect(() => soloStart({ ...KEY, trackId: 'nowhere' })).toThrow();
    expect(() => soloStart({ ...KEY, carId: 'no-car' }, track)).toThrow();
  });

  it('돌려준 값을 고쳐도 원본(보조 묶음·보정 캐시)은 그대로다', () => {
    const a = soloStart(KEY, track);
    a.env.assists.stability = true;
    a.params.mass = 1;
    a.grid.s = 0;
    const b = soloStart(KEY, track);
    expect(assistsFor(2).stability).toBe(false);
    expect(b.params.mass).toBe(calibrate(CAR).mass);
    expect(b.grid.s).not.toBe(0);
  });

  it('soloStartOn: 정의 없는 시험 트랙(평지)도 같은 규칙으로', () => {
    const flat = flatTrack();
    const s = soloStartOn({ track: flat, startS: 0 }, CAR, 'snow', 1);
    expect(s.env.startS).toBe(0);
    expect(s.env.gripScale).toBe(SURFACE_GRIP.snow);
    expect(s.env.assists).toEqual(assistsFor(1));
    expect(s.grid).toEqual(gridSlots(1, 0, flat.length)[0]);
  });
});

describe('startSoloRun(차를 출발 자리에 새 차 상태로 세우고 새 판)', () => {
  it('새 차: 그리드 첫 칸에 서 있고, 부스트 가득, 아직 0틱', () => {
    const s = soloStart(KEY, track);
    const run = startSoloRun(s);
    const v = run.vehicle;
    const ref = new Vehicle(calibrate(CAR));
    ref.placeAt(track, s.grid.s, s.grid.lateral);
    expect(run.ticks).toBe(0);
    expect(v.speed).toBe(0);
    expect(v.nitro).toBe(1);
    expect([v.x, v.z, v.yaw]).toEqual([ref.x, ref.z, ref.yaw]);
  });

  it('쓰던 차를 넘겨도(Game) 새 차와 같은 주행이 나온다 — 부스트 게이지까지 되돌린다', () => {
    const s = soloStart(KEY, track);
    const used = new Vehicle(calibrate(CAR));
    const dirty = startSoloRun(s, used);
    const go = { ...emptyInput(), throttle: 1, steer: 0.4, nitro: true };
    for (let t = 0; t < 600; t++) dirty.tick(go);
    expect(used.nitro).toBeLessThan(1);
    const again = startSoloRun(s, used);
    const fresh = startSoloRun(s);
    expect(again.vehicle).toBe(used);
    for (let t = 0; t < 600; t++) {
      again.tick(go);
      fresh.tick(go);
    }
    expect([used.x, used.z, used.yaw, used.speed, used.nitro]).toEqual([fresh.vehicle.x, fresh.vehicle.z, fresh.vehicle.yaw, fresh.vehicle.speed, fresh.vehicle.nitro]);
  });
});
