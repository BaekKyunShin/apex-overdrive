import { CARS } from '../../data/cars';
import { SURFACE_GRIP, type Surface } from '../../data/challenge';
import { trackById } from '../../data/tracks';
import { buildTrack, type Track } from '../track/track';
import { assistsFor, type AssistLevel } from '../vehicle/assistLevels';
import { calibrate } from '../vehicle/calibrate';
import type { CarSpec, VehicleParams } from '../vehicle/types';
import { Vehicle } from '../vehicle/vehicle';
import { gridSlots } from './session';
import { SoloRun, type SoloRunEnv } from './soloRun';

/** 출발 때 부스트 게이지(0~1): 가득. */
export const SOLO_START_NITRO = 1;

/** 한 판을 다시 짓는 데 필요한 기록의 칸(저장된 기록·검증 서버는 이것만 읽는다 — 시작 자리·그립은 여기서 다시 낸다). */
export interface SoloKey {
  trackId: string;
  carId: string;
  surface: Surface;
  assists: AssistLevel;
}

/** 기록 도전 한 판의 시작 상태: SoloRun을 지을 재료 전부. */
export interface SoloStart {
  /** SoloRun 환경: 트랙 · 출발선(진행거리 — 랩·10m 표지를 여기서 잰다) · 노면 접지(SURFACE_GRIP) · 보조 묶음. */
  env: SoloRunEnv;
  /** 차 물리 상수(calibrate). */
  params: VehicleParams;
  /** 차를 세우는 자리(진행거리 s · 횡오프셋): 그리드 첫 칸 = 출발선 6m 뒤 · 왼쪽 3m(gridSlots). 출발선(env.startS)과 다르다. */
  grid: { s: number; lateral: number };
  /** 출발 때 부스트 게이지. */
  nitro: number;
}

/**
 * 정의 없는 트랙(시험용 평지 등)에서도 같은 규칙: 이미 지은 트랙과 출발선, 차 스펙, 노면, 보조 단계 → 시작 상태.
 * 보통은 soloStart(기록의 id로 찾는다)를 쓴다.
 */
export function soloStartOn(course: { track: Track; startS: number }, spec: CarSpec, surface: Surface, assists: AssistLevel): SoloStart {
  const grid = gridSlots(1, course.startS, course.track.length)[0]!;
  return {
    env: { track: course.track, startS: course.startS, gripScale: SURFACE_GRIP[surface], assists: { ...assistsFor(assists) } },
    params: calibrate(spec),
    grid: { s: grid.s, lateral: grid.lateral },
    nitro: SOLO_START_NITRO,
  };
}

/**
 * 기록의 칸(트랙·차·노면·보조) → 한 판의 시작 상태. 순수(three 장면·DOM 없음): 게임(ChallengeSession)·시험·1-b 검증 서버가 모두 이것으로
 * 판을 지어 같은 조작이면 같은 주행이 나온다. 시작 자리·그립·부스트는 기록에 적지 않고 여기서 다시 낸다(서버는 보낸 값을 믿지 않는다).
 * track = 이미 지은 트랙(Game — 반드시 그 트랙 정의의 layout으로 지은 것). 없으면 정의로 짓는다. 모르는 트랙·차면 예외.
 * 여기서 나오는 값(보정한 차·트랙 표본·출발 자리)이 바뀌면 `SIM_VERSION`을 올린다 — `src/sim/simFingerprint.test.ts`가 지킨다.
 */
export function soloStart(key: SoloKey, track?: Track): SoloStart {
  const def = trackById(key.trackId);
  if (!def) throw new Error(`모르는 트랙: ${key.trackId}`);
  const spec = CARS.find((c) => c.id === key.carId);
  if (!spec) throw new Error(`모르는 차: ${key.carId}`);
  return soloStartOn({ track: track ?? buildTrack(def.layout), startS: def.startS }, spec, key.surface, key.assists);
}

/**
 * 차를 시작 자리에 새 차 상태로 세우고(placeAt — 부스트 말고 전부 되돌린다, 부스트는 시작 값으로) 아직 0틱인 새 판을 돌려준다.
 * vehicle = 다시 쓸 차(Game의 플레이어 차 — start.params로 만든 차여야 한다). 없으면 새로 만든다.
 */
export function startSoloRun(start: SoloStart, vehicle: Vehicle = new Vehicle(start.params)): SoloRun {
  vehicle.placeAt(start.env.track, start.grid.s, start.grid.lateral);
  vehicle.nitro = start.nitro;
  return new SoloRun(vehicle, start.env);
}
