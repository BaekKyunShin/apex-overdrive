import { Buffer } from 'node:buffer';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { CARS } from '../../data/cars';
import { resolveConditions } from '../../data/conditions';
import { TRACKS } from '../../data/tracks';
import type { TrackDef } from '../../data/tracks/types';
import { purePursuitSteer } from '../ai/purePursuit';
import { buildTrack, type Track } from '../track/track';
import { calibrate, steadyStateLateralG } from '../vehicle/calibrate';
import { FULL_ASSISTS, emptyInput, type DriverInput } from '../vehicle/types';
import { Vehicle } from '../vehicle/vehicle';
import { decodeInputs, encodeInputs } from './ghostCodec';
import { GhostRecorder } from './ghostRecorder';
import { gridSlots } from './session';
import { SoloRun } from './soloRun';
import { replayLog } from './soloReplay';

/**
 * 기록 도전 물리 기준값: 트랙마다 저장해 둔 조작 기록(출발 신호부터 30초)을 새 SoloRun에서 다시 돌려 끝 상태가 그대로인지 본다.
 * 물리·충돌·진행 판정·트랙·차 데이터가 바뀌면 깨진다 → 아래 명령으로 다시 만들고 SIM_VERSION을 올린다.
 * 조작은 각본 운전자가 만들어 JSON에 저장하므로 AI를 고쳐도 깨지지 않는다(온라인 기록판 검증과 같은 길).
 */
const REGEN = 'UPDATE_SOLO_GOLDEN=1 npx vitest run --project slow src/sim/race/soloGolden.slow.test.ts';
const CHANGED = `물리·트랙·차 데이터가 바뀌어 기록 도전 기준값이 달라졌다 → src/sim/version.ts의 SIM_VERSION을 올리고 다시 만든다: ${REGEN}`;
const FILE = fileURLToPath(new URL('./soloGolden.json', import.meta.url));
const TICKS = 3600;
const CAR = CARS.find((c) => c.id === 'porsche-911-gt3-rs')!;
const DRY_GRIP = resolveConditions('day', 'clear').grip;

interface End {
  x: number;
  z: number;
  yaw: number;
  speed: number;
  nitro: number;
  marks: number;
}

interface Golden {
  /** base64(encodeInputs(조작 기록)). */
  inputs: string;
  end: End;
}

function freshRun(def: TrackDef, track: Track): SoloRun {
  const slot = gridSlots(1, def.startS, track.length)[0]!;
  const v = new Vehicle(calibrate(CAR));
  v.placeAt(track, slot.s, slot.lateral);
  return new SoloRun(v, { track, startS: def.startS, gripScale: DRY_GRIP, assists: FULL_ASSISTS });
}

function endOf(run: SoloRun): End {
  const v = run.vehicle;
  return { x: v.x, z: v.z, yaw: v.yaw, speed: v.speed, nitro: v.nitro, marks: run.marks.length };
}

/** 조향 키를 누르기 시작하는 문턱 · 놓는 문턱(순수 추종 조향의 비율) · 키를 바꾼 뒤 최소 유지 틱. */
const STEER_ON = 0.1;
const STEER_OFF = 0;
const STEER_HOLD = 12;
/** 목표 속도와의 차(m/s): 가속·제동을 바꾸는 폭, 부스트를 누르는·놓는 차. */
const SPEED_BAND = 2;
const BOOST_ON = 15;
const BOOST_OFF = 5;

/**
 * 키보드처럼 0/±1만 누르는 각본 운전자(기준 조작을 새로 만들 때만 쓴다). 순수 추종 조향을 데드존·히스테리시스로 −1/0/1로,
 * 가속·제동은 앞 곡률로 정한 목표 속도로 0/1(가속 → 놓기 → 제동 사이에 폭을 둔다), 목표보다 한참 느리면 부스트. 바뀌는 틱이 적어 기록이 작다.
 */
function keyboardDriver(track: Track, v: Vehicle): (out: DriverInput) => void {
  const gripG = steadyStateLateralG(v.params) * DRY_GRIP;
  let key = 0;
  let held = STEER_HOLD;
  let pedal: 'gas' | 'coast' | 'brake' = 'gas';
  let boost = false;
  return (out) => {
    const want = purePursuitSteer(v, track, Math.max(10, v.speed * 0.6), 0);
    held++;
    if (held >= STEER_HOLD) {
      const next = key === 0 ? (Math.abs(want) > STEER_ON ? Math.sign(want) : 0) : want * key > STEER_OFF ? key : 0;
      if (next !== key) {
        key = next;
        held = 0;
      }
    }
    let limit = 120;
    const horizon = Math.max(140, (v.speed * v.speed) / (2 * 6) + 40);
    for (let d = 0; d < horizon; d += 4) {
      const i = (Math.max(0, v.q.index) + Math.round(d / track.spacing)) % track.count;
      const vk = Math.sqrt((gripG * 9.81 * 0.8) / Math.max(Math.abs(track.curvature[i]!), 1e-4));
      limit = Math.min(limit, Math.sqrt(vk * vk + 2 * 7 * Math.max(0, d - 8)));
    }
    const gap = limit - v.speed;
    if (pedal === 'gas' && gap < 0) pedal = 'coast';
    else if (pedal === 'brake' && gap > 0) pedal = 'coast';
    else if (pedal === 'coast' && Math.abs(gap) > SPEED_BAND) pedal = gap > 0 ? 'gas' : 'brake';
    boost = pedal === 'gas' && gap > (boost ? BOOST_OFF : BOOST_ON);
    out.steerMode = 'keyboard';
    out.steer = key;
    out.throttle = pedal === 'gas' ? 1 : 0;
    out.brake = pedal === 'brake' ? 1 : 0;
    out.nitro = boost;
  };
}

function record(def: TrackDef): Golden {
  const track = buildTrack(def.layout);
  const run = freshRun(def, track);
  const drive = keyboardDriver(track, run.vehicle);
  const rec = new GhostRecorder();
  rec.begin(run);
  const input = emptyInput();
  for (let t = 0; t < TICKS; t++) {
    drive(input);
    const r = run.tick(input);
    rec.onTick(run, input, r);
  }
  return { inputs: Buffer.from(encodeInputs(rec.log())).toString('base64'), end: endOf(run) };
}

describe('기록 도전 물리 기준값(저장된 조작 30초 다시 달리기)', () => {
  if (process.env.UPDATE_SOLO_GOLDEN === '1') {
    it('각본 운전자로 트랙마다 조작을 새로 만들어 soloGolden.json을 다시 쓴다', () => {
      const golden: Record<string, Golden> = {};
      for (const def of TRACKS) golden[def.id] = record(def);
      writeFileSync(FILE, `${JSON.stringify(golden, null, 2)}\n`);
    });
    return;
  }
  const saved: Record<string, Golden> = existsSync(FILE) ? JSON.parse(readFileSync(FILE, 'utf8')) : {};
  for (const def of TRACKS) {
    it(`${def.id}: porsche-911-gt3-rs · 마른 노면 · 보조 전체로 저장된 조작을 다시 돌리면 끝 상태가 비트 단위로 같다`, () => {
      const g = saved[def.id];
      expect(g, `soloGolden.json에 ${def.id}가 없다 — 만든다: ${REGEN}`).toBeDefined();
      const log = decodeInputs(new Uint8Array(Buffer.from(g!.inputs, 'base64')));
      expect(log.ticks).toBe(TICKS);
      const end = endOf(replayLog(freshRun(def, buildTrack(def.layout)), log));
      for (const k of Object.keys(g!.end) as (keyof End)[]) expect(end[k], `${k}: ${CHANGED}`).toBe(g!.end[k]);
    });
  }
});
