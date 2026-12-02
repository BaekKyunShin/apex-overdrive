import { remap } from '../../core/math';
import { SURFACES } from '../track/surfaces';
import type { Track } from '../track/track';
import { GRAVITY, deriveParams } from './params';
import { torqueShape } from './powertrain';
import { flatTrack } from './testTracks';
import { FULL_ASSISTS, emptyInput, type CarSpec, type VehicleParams } from './types';
import { Vehicle } from './vehicle';

const DT = 1 / 120;
const KMH100 = 100 / 3.6;
/** 횡G 기준 스키드패드 반경(m). */
export const SKIDPAD_RADIUS = 60;

let benchTrack: Track | undefined;
function bench(): Track {
  benchTrack ??= flatTrack();
  return benchTrack;
}

function launch(p: VehicleParams): Vehicle {
  const v = new Vehicle(p);
  v.placeAt(bench(), 0);
  return v;
}

/** 정지 → 100km/h 시간(초). 12초 안에 못 가면 Infinity. */
export function measureZeroTo100(p: VehicleParams): number {
  const v = launch(p);
  const input = { ...emptyInput(), throttle: 1 };
  const env = { track: bench(), gripScale: 1, assists: FULL_ASSISTS };
  for (let t = 0; t < 12; t += DT) {
    v.step(DT, input, env);
    if (v.speed >= KMH100) return t + DT;
  }
  return Infinity;
}

/** 풀 스로틀 90초 동안의 최고 속도(m/s). */
export function measureTopSpeed(p: VehicleParams): number {
  const v = launch(p);
  const input = { ...emptyInput(), throttle: 1 };
  const env = { track: bench(), gripScale: 1, assists: FULL_ASSISTS };
  let top = 0;
  for (let t = 0; t < 90; t += DT) {
    v.step(DT, input, env);
    if (v.speed > top) top = v.speed;
  }
  return top;
}

/** 100km/h에서 풀 브레이크로 멈출 때까지의 거리(m). */
export function measureBrakeDistance(p: VehicleParams): number {
  const v = launch(p);
  v.setSpeed(KMH100);
  const x0 = v.x;
  const z0 = v.z;
  const input = { ...emptyInput(), brake: 1 };
  const env = { track: bench(), gripScale: 1, assists: FULL_ASSISTS };
  for (let t = 0; t < 10 && v.speed > 0.05; t += DT) v.step(DT, input, env);
  return Math.hypot(v.x - x0, v.z - z0);
}

/** 정상 원선회 한계 횡가속도(g). 하중 이동·하중 민감도·앞뒤 그립 균형을 반영한다. */
export function steadyStateLateralG(p: VehicleParams, radius = SKIDPAD_RADIUS): number {
  const m = p.mass;
  const L = p.cgToFront + p.cgToRear;
  const nominal = (m * GRAVITY) / 4;
  const cap = (load: number, mu: number): number => {
    const sens = Math.min(1.15, Math.max(0.75, 1 - p.loadSensitivity * (load / nominal - 1)));
    return mu * sens * Math.max(0, load);
  };
  let ay = p.muLat * GRAVITY;
  for (let iter = 0; iter < 60; iter++) {
    const v2 = ay * radius;
    const down = p.downforceK * v2;
    const front = (m * GRAVITY * p.cgToRear) / L + down * p.downforceFront;
    const rear = (m * GRAVITY * p.cgToFront) / L + down * (1 - p.downforceFront);
    const dWf = (p.rollFront * m * ay * p.cgHeight) / p.trackFront;
    const dWr = ((1 - p.rollFront) * m * ay * p.cgHeight) / p.trackRear;
    const capF = cap(front / 2 - dWf, p.muLat) + cap(front / 2 + dWf, p.muLat);
    const capR = cap(rear / 2 - dWr, p.muLat * p.rearGrip) + cap(rear / 2 + dWr, p.muLat * p.rearGrip);
    const next = Math.min(capF / ((m * p.cgToRear) / L), capR / ((m * p.cgToFront) / L));
    if (Math.abs(next - ay) < 1e-6) break;
    ay = ay + (next - ay) * 0.7;
  }
  return ay / GRAVITY;
}

/** 상용 아케이드 레이싱처럼 코너 접지력은 실차보다 높게, 제동거리는 짧게(차종 간 차이·순서는 그대로). */
export const GAME_GRIP = 2.1;
/**
 * 톡 친 조향의 순간 회전과 드리프트 마찰을 맞추는 기준 접지력 배수(1.75 → 2.1로 올리기 전 값).
 * 접지력을 이보다 올리면 요 관성도 같이 키워(TAP_INERTIA_POWER) 꾹 누를 때(정상 선회)만 더 돌고 톡 반응은 그대로 둔다.
 */
export const BASE_GRIP = 1.75;
/** 드리프트 중 옆미끄럼 마찰: 기준 접지력(BASE_GRIP) 때 마찰 × DRIFT_GRIP / BASE_GRIP(드리프트는 이 배수일 때처럼 미끄러진다). */
export const DRIFT_GRIP = 1.45;
/**
 * 요 관성 = 원래 관성 × (muLat / 기준 접지력의 muLat)^이 값.
 * 짧은 입력의 순간 회전은 앞바퀴 힘 ÷ 요 관성이, 꾹 누른 정상 선회는 접지력이 정한다 → 관성을 키우면 둘을 떼어 낼 수 있다.
 * 1.5면 12종 모두 시속 40~200km 0.1초 톡 반응이 기준의 ±3% 안(1이면 커지고 2면 고속 톡이 7%까지 준다).
 */
const TAP_INERTIA_POWER = 1.5;
export const GAME_BRAKE = 0.8;

/** 시뮬레이션이 맞추는 게임 목표 성능(실차 기반 스펙 × 게임 배수). */
export function gameTargets(spec: CarSpec, grip = GAME_GRIP): CarSpec['targets'] {
  const t = spec.targets;
  return { ...t, lateralG: t.lateralG * grip, brake100m: t.brake100m * GAME_BRAKE };
}

function bisect(lo: number, hi: number, iterations: number, tooHigh: (x: number) => boolean): number {
  let a = lo;
  let b = hi;
  for (let i = 0; i < iterations; i++) {
    const mid = (a + b) / 2;
    if (tooHigh(mid)) b = mid;
    else a = mid;
  }
  return (a + b) / 2;
}

/** 최고속도에서 구동력 = 저항이 되도록 공기저항 계수를 정한다. 전기차는 속도 제한기로 맞춘다. */
function fitDrag(p: VehicleParams): void {
  const top = p.topSpeed * 1.012;
  const gear = p.gearSpeeds.length;
  const rpm = (top / p.gearSpeeds[gear - 1]!) * p.engine.redlineRpm;
  const forcePerTorque = (p.engine.redlineRpm * Math.PI) / 30 / p.gearSpeeds[gear - 1]!;
  const drive = p.peakTorque * torqueShape(rpm, p.engine) * forcePerTorque * p.driveEfficiency;
  const rolling = SURFACES.asphalt.rolling * (p.mass * GRAVITY + p.downforceK * top * top);
  const k = Math.max(0.05, (drive - rolling) / (top * top));
  p.dragK = p.engine.electric ? k * 0.8 : k;
}

const cache = new Map<string, VehicleParams>();

/**
 * 스펙의 목표 성능(0→100, 최고속도, 제동거리, 횡G)에 맞게 물리 상수를 보정한다.
 * grip: 코너 접지력 배수(시험에서 BASE_GRIP을 주면 접지력을 올리기 전 차). 같은 스펙·배수는 한 번만 계산한다.
 */
export function calibrate(spec: CarSpec, grip = GAME_GRIP): VehicleParams {
  const key = `${spec.id}@${grip}`;
  const hit = cache.get(key);
  if (hit) return structuredClone(hit);
  const p = deriveParams(spec);
  const t = gameTargets(spec, grip);

  const muFor = (lateralG: number): number => bisect(0.5, 3.2, 30, (mu) => steadyStateLateralG({ ...p, muLat: mu }) > lateralG);
  p.muLat = muFor(t.lateralG);
  p.latEfficiency = steadyStateLateralG(p) / p.muLat;
  const baseMu = muFor(spec.targets.lateralG * BASE_GRIP);
  p.driftGrip = (baseMu * DRIFT_GRIP) / BASE_GRIP / p.muLat;
  p.inertiaYaw *= (p.muLat / baseMu) ** TAP_INERTIA_POWER;

  const baseTorque = p.peakTorque;
  const accelAt = (scale: number): number => {
    p.peakTorque = baseTorque * scale;
    fitDrag(p);
    return measureZeroTo100(p);
  };
  while (accelAt(4) > t.zeroTo100 * 0.995 && p.driveGrip < 1.8) p.driveGrip *= 1.05;
  const scale = bisect(0.2, 4, 22, (s) => accelAt(s) < t.zeroTo100);
  p.peakTorque = baseTorque * scale;
  fitDrag(p);

  p.muLong = bisect(0.5, 3.2, 26, (mu) => measureBrakeDistance({ ...p, muLong: mu }) < t.brake100m);

  cache.set(key, structuredClone(p));
  return p;
}

export interface StatBars {
  topSpeed: number;
  acceleration: number;
  handling: number;
  braking: number;
}

/** 쇼룸 스탯 바(0~1). 전 차종 공통 눈금. */
export function statBars(spec: CarSpec): StatBars {
  const t = spec.targets;
  return {
    topSpeed: remap(t.topSpeedKmh, 240, 420, 0, 1),
    acceleration: remap(t.zeroTo100, 5.4, 2.3, 0, 1),
    handling: remap(t.lateralG, 0.92, 1.46, 0, 1),
    braking: remap(t.brake100m, 42, 28, 0, 1),
  };
}
