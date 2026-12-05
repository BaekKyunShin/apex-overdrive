import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { fromBase64, toBase64 } from '../../core/base64';
import { CARS } from '../../data/cars';
import { resolveConditions } from '../../data/conditions';
import { TRACKS, trackById } from '../../data/tracks';
import type { TrackDef } from '../../data/tracks/types';
import { purePursuitSteer } from '../ai/purePursuit';
import { buildTrack, type Track } from '../track/track';
import { assistsFor, type AssistLevel } from '../vehicle/assistLevels';
import { calibrate, steadyStateLateralG } from '../vehicle/calibrate';
import { flatTrack } from '../vehicle/testTracks';
import { emptyInput, type DriverInput } from '../vehicle/types';
import { Vehicle } from '../vehicle/vehicle';
import { decodeInputs, encodeInputs } from './ghostCodec';
import { GhostRecorder } from './ghostRecorder';
import { gridSlots } from './session';
import { SoloRun } from './soloRun';
import { replayLog } from './soloReplay';

/**
 * 기록 도전 물리 기준값: 경우(트랙 × 보조 단계 × 각본)마다 저장해 둔 조작 기록(출발 신호부터 30초)을 새 SoloRun에서 다시 돌려
 * 끝 상태가 그대로인지 본다. 물리·충돌·진행 판정·트랙·차 데이터가 바뀌면 깨진다 → 아래 명령으로 다시 만들고 SIM_VERSION을 올린다.
 * 조작은 각본 운전자가 만들어 JSON에 저장하므로 AI를 고쳐도 깨지지 않는다(온라인 기록판 검증과 같은 길).
 */
const REGEN = 'UPDATE_SOLO_GOLDEN=1 npx vitest run --project unit src/sim/race/soloGolden.test.ts';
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

/** 비교할 끝 상태(JSON에 키가 빠져도 건너뛰지 않게 정해 둔다). */
const END_KEYS = ['x', 'z', 'yaw', 'speed', 'nitro', 'marks'] as const satisfies readonly (keyof End)[];

/**
 * 기준값 경우(JSON 키: 보조 0단계는 트랙 id 그대로, 그 밖은 `<트랙>@level<단계>`).
 * 각본 race = 트랙을 도는 키보드 운전자, pulses = 평지 미끄러짐 되풀이(아래 pulseDriver).
 */
interface Case {
  key: string;
  build: () => Track;
  startS: number;
  level: AssistLevel;
  script: 'race' | 'pulses';
}

const onTrack = (def: TrackDef, level: AssistLevel): Case => ({
  key: level === 0 ? def.id : `${def.id}@level${level}`,
  build: () => buildTrack(def.layout),
  startS: def.startS,
  level,
  script: 'race',
});

const CASES: readonly Case[] = [
  ...TRACKS.map((def) => onTrack(def, 0)),
  onTrack(trackById('city')!, 1),
  onTrack(trackById('proving')!, 2),
  { key: 'flat@level1', build: flatTrack, startS: 0, level: 1, script: 'pulses' },
];

interface Golden {
  /** base64(encodeInputs(조작 기록)). */
  inputs: string;
  end: End;
}

function freshRun(c: Case, track: Track): SoloRun {
  const slot = gridSlots(1, c.startS, track.length)[0]!;
  const v = new Vehicle(calibrate(CAR));
  v.placeAt(track, slot.s, slot.lateral);
  return new SoloRun(v, { track, startS: c.startS, gripScale: DRY_GRIP, assists: assistsFor(c.level) });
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
/** 핸드브레이크: 앞 HB_LOOK m 안의 곡률이 이보다 크고(반지름 50m 미만) 이보다 빠르면(m/s) 조향 중에 당긴다. 당기는 틱 · 다시 당기기까지 쉬는 틱. */
const HB_CURVE = 0.02;
const HB_LOOK = 25;
const HB_SPEED = 12;
const HB_HOLD = 24;
const HB_REST = 120;

/**
 * 키보드처럼 0/±1만 누르는 각본 운전자(기준 조작을 새로 만들 때만 쓴다). 순수 추종 조향을 데드존·히스테리시스로 −1/0/1로,
 * 가속·제동은 앞 곡률로 정한 목표 속도로 0/1(가속 → 놓기 → 제동 사이에 폭을 둔다), 목표보다 한참 느리면 부스트,
 * 급한 굽이에 빠르게 들어가며 꺾는 중이면 핸드브레이크를 잠깐 당긴다(드리프트 보조·핸드브레이크 경로). 바뀌는 틱이 적어 기록이 작다.
 */
function keyboardDriver(track: Track, v: Vehicle): (t: number, out: DriverInput) => void {
  const gripG = steadyStateLateralG(v.params) * DRY_GRIP;
  let key = 0;
  let held = STEER_HOLD;
  let pedal: 'gas' | 'coast' | 'brake' = 'gas';
  let boost = false;
  /** 양수 = 당기는 중(남은 틱), 음수 = 쉬는 중(남은 틱). */
  let hb = 0;
  return (_t, out) => {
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
    if (hb > 0) {
      if (--hb === 0) hb = -HB_REST;
    } else if (hb < 0) hb++;
    else if (key !== 0 && v.speed > HB_SPEED) {
      let k = 0;
      for (let d = 0; d < HB_LOOK; d += 2) k = Math.max(k, Math.abs(track.curvature[(Math.max(0, v.q.index) + Math.round(d / track.spacing)) % track.count]!));
      if (k > HB_CURVE) hb = HB_HOLD;
    }
    out.handbrake = hb > 0;
    out.steerMode = 'keyboard';
    out.steer = key;
    out.throttle = pedal === 'gas' ? 1 : 0;
    out.brake = pedal === 'brake' ? 1 : 0;
    out.nitro = boost;
  };
}

/** 평지 각본: 출발 뒤 가속하다가, 꺾으며 가속(미끄러짐 시작) → 가속을 놓고 반대로 잡기를 되풀이한다(틱 수). */
const PULSE_FROM = 240;
const PULSE_SLIDE = 40;
const PULSE_CATCH = 100;

/**
 * 열린 루프 평지 각본: 트랙션 보조 없이(보조 1단계) 핸드브레이크 없는 미끄러짐이 짧게 시작·끝나고 0.8초쯤 뒤 다시 시작하는 경로를 지난다.
 * 트랙 주행 각본은 미끄러짐이 길게 이어져 이 경로(드리프트 의도의 시작값)가 결과에 드러나지 않는다.
 */
function pulseDriver(t: number, out: DriverInput): void {
  const k = (t - PULSE_FROM) % (PULSE_SLIDE + PULSE_CATCH);
  const sliding = t < PULSE_FROM || k < PULSE_SLIDE;
  out.steerMode = 'keyboard';
  out.throttle = sliding ? 1 : 0;
  out.steer = t < PULSE_FROM ? 0 : sliding ? -1 : 1;
  out.brake = 0;
  out.handbrake = false;
  out.nitro = false;
}

function record(c: Case): Golden {
  const track = c.build();
  const run = freshRun(c, track);
  const drive = c.script === 'race' ? keyboardDriver(track, run.vehicle) : pulseDriver;
  const rec = new GhostRecorder();
  rec.begin(run);
  const input = emptyInput();
  for (let t = 0; t < TICKS; t++) {
    drive(t, input);
    const r = run.tick(input);
    rec.onTick(run, input, r);
  }
  return { inputs: toBase64(encodeInputs(rec.log())), end: endOf(run) };
}

describe('기록 도전 물리 기준값(저장된 조작 30초 다시 달리기)', () => {
  if (process.env.UPDATE_SOLO_GOLDEN === '1') {
    it('각본 운전자로 경우마다 조작을 새로 만들어 soloGolden.json을 다시 쓴다', () => {
      const golden: Record<string, Golden> = {};
      for (const c of CASES) golden[c.key] = record(c);
      writeFileSync(FILE, `${JSON.stringify(golden, null, 2)}\n`);
    });
    return;
  }
  const saved: Record<string, Golden> = existsSync(FILE) ? JSON.parse(readFileSync(FILE, 'utf8')) : {};
  for (const c of CASES) {
    it(`${c.key}: porsche-911-gt3-rs · 마른 노면 · 보조 ${c.level}단계로 저장된 조작을 다시 돌리면 끝 상태가 비트 단위로 같다`, () => {
      const g = saved[c.key];
      expect(g, `soloGolden.json에 ${c.key}가 없다 — 만든다: ${REGEN}`).toBeDefined();
      const log = decodeInputs(fromBase64(g!.inputs));
      expect(log.ticks).toBe(TICKS);
      const end = endOf(replayLog(freshRun(c, c.build()), log));
      for (const k of END_KEYS) expect(end[k], `${k}: ${CHANGED}`).toBe(g!.end[k]);
    });
  }
});
