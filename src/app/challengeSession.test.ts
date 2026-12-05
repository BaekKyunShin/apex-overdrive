import { describe, expect, it } from 'vitest';
import { fromBase64, toBase64 } from '../core/base64';
import { CARS } from '../data/cars';
import { PROVING_GROUND } from '../data/tracks/proving';
import { GhostStore } from '../save/ghostStore';
import type { StorageLike } from '../save/store';
import { purePursuitSteer } from '../sim/ai/purePursuit';
import { decodeInputs, decodeMarks, decodeMotion } from '../sim/race/ghostCodec';
import { gridSlots } from '../sim/race/session';
import { SoloRun, type SoloRunEnv } from '../sim/race/soloRun';
import { replayLog } from '../sim/race/soloReplay';
import { buildTrack } from '../sim/track/track';
import { assistsFor } from '../sim/vehicle/assistLevels';
import { calibrate, steadyStateLateralG } from '../sim/vehicle/calibrate';
import { emptyInput, type DriverInput } from '../sim/vehicle/types';
import { Vehicle } from '../sim/vehicle/vehicle';
import { SIM_VERSION } from '../sim/version';
import { ChallengeSession, type ChallengeSetup } from './challengeSession';

class MemStorage implements StorageLike {
  map = new Map<string, string>();
  getItem(k: string): string | null {
    return this.map.get(k) ?? null;
  }
  setItem(k: string, v: string): void {
    this.map.set(k, v);
  }
  removeItem(k: string): void {
    this.map.delete(k);
  }
}

const track = buildTrack(PROVING_GROUND.layout);
const CAR = CARS.find((c) => c.id === 'porsche-911-gt3-rs')!;
const slot = gridSlots(1, PROVING_GROUND.startS, track.length)[0]!;
const START = { s: slot.s, lateral: slot.lateral };
const SETUP: ChallengeSetup = { carId: CAR.id, paint: 0x2366c4, trackId: 'proving', timeOfDay: 'day', weather: 'clear', assists: 0 };
const env = (): SoloRunEnv => ({ track, startS: PROVING_GROUND.startS, gripScale: 1, assists: assistsFor(0) });

function session(store: GhostStore, setup = SETUP, options?: { keepInputs?: boolean }): ChallengeSession {
  return new ChallengeSession(store, setup, env(), new Vehicle(calibrate(CAR)), START, options);
}

/**
 * 시험 운전자(testDriver와 같은 방식): 앞의 곡률로 목표 속도를 정하고 중심선을 따라간다. pace < 1이면 그만큼 천천히.
 * 차 상태만 보고 정하므로 같은 출발 상태면 같은 조작이 나온다.
 */
function drive(v: Vehicle, out: DriverInput, pace = 1): DriverInput {
  const gripG = steadyStateLateralG(v.params);
  let limit = 120;
  const horizon = Math.max(140, (v.speed * v.speed) / 12 + 40);
  for (let d = 0; d < horizon; d += 4) {
    const i = (Math.max(0, v.q.index) + Math.round(d / track.spacing)) % track.count;
    const k = Math.abs(track.curvature[i]!);
    const vk = Math.sqrt((gripG * 9.81 * 0.82) / Math.max(k, 1e-4));
    limit = Math.min(limit, Math.sqrt(vk * vk + 2 * 7 * Math.max(0, d - 8)));
  }
  limit *= pace;
  out.steerMode = 'direct';
  out.steer = purePursuitSteer(v, track, Math.max(10, v.speed * 0.6), 0);
  out.throttle = Math.max(0, Math.min(1, (limit - v.speed) * 0.35));
  out.brake = Math.max(0, Math.min(1, (v.speed - limit) * 0.25));
  return out;
}

/** 결승선까지 달린다(최대 150초). */
function lap(s: ChallengeSession, pace = 1): number {
  const input = emptyInput();
  for (let t = 0; t < 120 * 150 && !s.run.finished; t++) s.tick(drive(s.run.vehicle, input, pace));
  expect(s.run.finished).toBe(true);
  return s.run.lapMs!;
}

describe('ChallengeSession', () => {
  it('기록이 없으면 겨룰 목표도 시간 차도 없다', () => {
    const s = session(new GhostStore(new MemStorage()));
    expect(s.target).toBeUndefined();
    expect(s.targetEntry).toBeUndefined();
    expect(s.previousMs).toBeUndefined();
    expect(s.attempts).toBe(0);
    const input = emptyInput();
    for (let t = 0; t < 600; t++) s.tick(drive(s.run.vehicle, input));
    expect(s.run.progress.distance).toBeGreaterThan(0);
    expect(s.gapMs()).toBeUndefined();
  });

  it('첫 판을 끝내면 첫 기록으로 저장하고, 그 주행이 목표가 된다', () => {
    const store = new GhostStore(new MemStorage());
    const s = session(store);
    const lapMs = lap(s);
    const f = s.finish();
    expect(f.saved).toBe(true);
    expect(f.result.newBest).toBe(true);
    expect(f.view.kind).toBe('first');
    expect(f.entry).toMatchObject({ format: 1, sim: SIM_VERSION, ...SETUP, surface: 'dry', lapMs, startS: START.s, lateral: START.lateral });
    expect(store.slot('proving', 'dry')?.best).toEqual(f.entry);
    expect(s.target?.lapMs).toBe(lapMs);
    expect(s.targetEntry).toBe(f.entry);
    expect(s.previousMs).toBe(lapMs);
    expect(s.attempts).toBe(1);
    // 움직임·표지는 결승선까지(뒤 감속 주행은 남기지 않는다): 4틱마다 한 프레임, 10m마다 한 표지.
    expect(decodeMotion(fromBase64(f.entry.motion)).length).toBe(Math.floor(s.run.ticks / 4) + 1);
    expect(decodeMarks(fromBase64(f.entry.marks))).toHaveLength(s.run.marks.length);
  });

  it('저장한 조작 기록만으로 새 차가 같은 랩을 다시 낸다(온라인 기록판 검증의 바탕)', () => {
    const store = new GhostStore(new MemStorage());
    const s = session(store);
    const lapMs = lap(s);
    const { entry } = s.finish();
    const v = new Vehicle(calibrate(CAR));
    v.placeAt(track, entry.startS, entry.lateral);
    const again = replayLog(new SoloRun(v, env()), decodeInputs(fromBase64(entry.inputs)));
    expect(again.lapMs).toBe(lapMs);
  });

  it('결승 뒤에 더 달려도 기록은 결승선에서 끝난다', () => {
    const s = session(new GhostStore(new MemStorage()));
    lap(s);
    const ticks = s.run.ticks;
    const input = emptyInput();
    for (let t = 0; t < 240; t++) s.tick(drive(s.run.vehicle, input));
    const { entry } = s.finish();
    expect(decodeMotion(fromBase64(entry.motion)).length).toBe(Math.floor(ticks / 4) + 1);
    expect(decodeInputs(fromBase64(entry.inputs)).ticks).toBe(ticks);
  });

  it('다시 시작하면 출발 자리에 새 차 상태로 서고, 같은 조작이면 출발선부터 표지마다 시간 차가 정확히 0이다', () => {
    const s = session(new GhostStore(new MemStorage()));
    const first = lap(s);
    s.finish();
    s.run.vehicle.nitro = 0.1;
    s.reset();
    expect(s.run.ticks).toBe(0);
    expect(s.run.vehicle.speed).toBe(0);
    expect(s.run.vehicle.nitro).toBe(1);
    // 출발선(첫 표지) 전에는 시간 차가 없다.
    expect(s.run.progress.distance).toBeLessThan(0);
    expect(s.gapMs()).toBeUndefined();
    const input = emptyInput();
    let compared = 0;
    while (!s.run.finished) {
      s.tick(drive(s.run.vehicle, input));
      if (s.run.finished) break;
      const gap = s.gapMs();
      if (s.run.marks.length === 0) {
        expect(gap).toBeUndefined();
        continue;
      }
      expect(gap).toBe(0);
      compared++;
    }
    expect(compared).toBeGreaterThan(120 * 60);
    // 끝까지 같은 랩(다시 시작이 차를 새것과 같게 되돌린다) → 같은 시각은 신기록이 아니다.
    expect(s.run.lapMs).toBe(first);
    expect(s.gapMs()).toBe(0);
    const f = s.finish();
    expect(f.result.newBest).toBe(false);
    expect(f.view.kind).toBe('close');
    expect(s.attempts).toBe(2);
  });

  it('시간 차는 마지막으로 지난 표지에서 잰 값이라 표지 사이에서는 바뀌지 않는다', () => {
    const s = session(new GhostStore(new MemStorage()));
    lap(s, 0.85);
    s.finish();
    s.reset();
    const input = emptyInput();
    let prevMarks = 0;
    let prevGap: number | undefined;
    let changes = 0;
    for (let t = 0; t < 120 * 20; t++) {
      s.tick(drive(s.run.vehicle, input));
      const gap = s.gapMs();
      const k = s.run.marks.length - 1;
      if (k >= 0) expect(gap).toBe(s.run.marks[k]! - s.target!.markAt(k)!);
      if (s.run.marks.length === prevMarks) expect(gap).toBe(prevGap);
      else changes++;
      prevMarks = s.run.marks.length;
      prevGap = gap;
    }
    expect(changes).toBeGreaterThan(20);
    // 더 빠른 조작이라 앞선다(음수).
    expect(prevGap!).toBeLessThan(0);
  });

  it('신기록이면 다음 판의 목표가 이번 주행이 되고, 끝난 판의 시간 차는 겨룬 기록과의 최종 차로 남는다', () => {
    const s = session(new GhostStore(new MemStorage()));
    const slow = lap(s, 0.85);
    s.finish();
    s.reset();
    const fast = lap(s);
    expect(fast).toBeLessThan(slow);
    expect(s.gapMs()).toBeCloseTo(fast - slow, 6);
    const f = s.finish();
    expect(f.view.kind).toBe('best');
    expect(s.target?.lapMs).toBe(fast);
    expect(s.targetEntry?.lapMs).toBe(fast);
    expect(s.gapMs()).toBeCloseTo(fast - slow, 6);
    expect(s.previousMs).toBe(fast);
  });

  it('같은 저장소로 새로 만들면 저장된 기록을 풀어 목표로 둔다', () => {
    const store = new GhostStore(new MemStorage());
    const a = session(store);
    const lapMs = lap(a);
    a.finish();
    const b = session(store);
    expect(b.targetEntry?.lapMs).toBe(lapMs);
    expect(b.target?.lapMs).toBe(lapMs);
    expect(b.attempts).toBe(0);
    expect(b.previousMs).toBeUndefined();
  });

  it('저장된 움직임·표지가 깨졌으면 목표 없이 시작한다(예외 없이)', () => {
    const base = session(new GhostStore(new MemStorage()));
    lap(base);
    const { entry } = base.finish();
    const broken = [
      { motion: '@@ 깨진 글자' },
      { motion: 'AAAA' }, // 3바이트: 프레임 수도 못 읽는다
      { motion: toBase64(new Uint8Array(4)) }, // 프레임 0개
      { marks: 'AAA' }, // 2바이트: 표지 하나(4바이트)가 안 된다
    ];
    for (const patch of broken) {
      const store = new GhostStore(new MemStorage());
      store.submit({ ...entry, ...patch });
      let s: ChallengeSession | undefined;
      expect(() => (s = session(store))).not.toThrow();
      expect(s!.target).toBeUndefined();
      expect(s!.targetEntry).toBeUndefined();
      expect(s!.gapMs()).toBeUndefined();
    }
  });

  it('keepInputs: false(자동 주행)면 조작 기록을 남기지 않는다', () => {
    const store = new GhostStore(new MemStorage());
    const s = session(store, SETUP, { keepInputs: false });
    lap(s);
    const f = s.finish();
    expect(f.entry.inputs).toBe('');
    expect(store.slot('proving', 'dry')?.best?.inputs).toBe('');
    expect(f.entry.motion.length).toBeGreaterThan(0);
  });

  it('저장소가 받지 않는 기록이어도 결과는 돌려주고 목표는 그대로다', () => {
    const store = new GhostStore(new MemStorage());
    const s = session(store, { ...SETUP, paint: Number.NaN });
    const lapMs = lap(s);
    let f: ReturnType<ChallengeSession['finish']> | undefined;
    expect(() => (f = s.finish())).not.toThrow();
    expect(f!.saved).toBe(false);
    expect(f!.view.kind).toBe('first');
    expect(f!.view.rows[0]!.k).toBe('이번');
    // 「다음부터 이 주행이 반투명한 차로 달립니다」는 저장했을 때만.
    expect(f!.view.note).toBeUndefined();
    expect(store.slot('proving', 'dry')).toBeUndefined();
    expect(s.target).toBeUndefined();
    expect(s.previousMs).toBe(lapMs);
    expect(s.attempts).toBe(1);
  });

  it('finish는 결승선을 지난 판에만, 같은 판에 두 번 불러도 한 번만 낸다', () => {
    const s = session(new GhostStore(new MemStorage()));
    expect(() => s.finish()).toThrow();
    lap(s);
    const f = s.finish();
    expect(s.finish()).toBe(f);
    expect(s.attempts).toBe(1);
  });
});
