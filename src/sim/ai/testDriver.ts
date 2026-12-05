import { CARS } from '../../data/cars';
import { createContact, resolveWalls } from '../collision/collision';
import { SIM_STEP } from '../step';
import type { Track } from '../track/track';
import { calibrate, steadyStateLateralG } from '../vehicle/calibrate';
import { FULL_ASSISTS, emptyInput, type DriverInput, type VehicleParams } from '../vehicle/types';
import { Vehicle } from '../vehicle/vehicle';
import { purePursuitSteer } from './purePursuit';

const DT = SIM_STEP;

/**
 * 시험용 운전 도구(시험 코드에서만 쓴다 — 게임에 실리지 않는다). 기록 도전 시험·기준값 각본·완주 시험이 같은 목표 속도를 쓴다.
 * 차 상태만 보고 정하므로 같은 출발 상태면 같은 조작이 나온다.
 */
const lateralG = new WeakMap<VehicleParams, number>();

function lateralGOf(v: Vehicle): number {
  let g = lateralG.get(v.params);
  if (g === undefined) {
    g = steadyStateLateralG(v.params);
    lateralG.set(v.params, g);
  }
  return g;
}

/**
 * 앞 곡률로 정한 목표 속도(m/s): 제동거리만큼(고속에서는 수백 m) 앞의 굽이마다, 그 굽이 한계(옆 접지 × corner)에서
 * 7m/s²로 줄여 들어갈 수 있는 속도 중 가장 낮은 값. gripScale = 노면 접지 배수.
 */
export function targetSpeed(track: Track, v: Vehicle, corner: number, gripScale = 1): number {
  const gripG = lateralGOf(v) * gripScale;
  let limit = 120;
  const horizon = Math.max(140, (v.speed * v.speed) / (2 * 6 * gripScale) + 40);
  for (let d = 0; d < horizon; d += 4) {
    const i = (Math.max(0, v.q.index) + Math.round(d / track.spacing)) % track.count;
    const k = Math.abs(track.curvature[i]!);
    const vk = Math.sqrt((gripG * 9.81 * corner) / Math.max(k, 1e-4));
    const brakeDist = Math.max(0, d - 8);
    limit = Math.min(limit, Math.sqrt(vk * vk + 2 * 7 * gripScale * brakeDist));
  }
  return limit;
}

/**
 * 중심선 추종 조작(direct 조향): 목표 속도까지 가속, 넘으면 제동, 미끄러지기 시작하면(차체 미끄럼각 3° 초과) 스로틀을 줄인다.
 * pace < 1이면 목표 속도를 그만큼 낮춘다. out의 조향·가속·제동·조향 방식만 쓴다.
 */
export function followLine(track: Track, v: Vehicle, out: DriverInput, gripScale = 1, pace = 1): DriverInput {
  const limit = targetSpeed(track, v, 0.82, gripScale) * pace;
  out.steerMode = 'direct';
  out.steer = purePursuitSteer(v, track, Math.max(10, v.speed * 0.6), 0);
  out.throttle = Math.max(0, Math.min(1, (limit - v.speed) * 0.35)) * Math.max(0.15, Math.min(1, 1 - (Math.abs(v.bodySlipAngle) - 0.05) / 0.08));
  out.brake = Math.max(0, Math.min(1, (v.speed - limit) * 0.25));
  return out;
}

export interface LapResult {
  time: number;
  wallHits: number;
  maxLateral: number;
}

/**
 * 시험용 단순 운전자: 제동거리만큼 앞의 곡률로 목표 속도를 정하고 중심선을 따라 한 바퀴 돈다.
 * 트랙·차 조합이 "정상 주행으로 완주 가능한가"를 검사하는 데 쓴다(AI 아님).
 */
export function testLap(track: Track, startS: number, carId: string, gripScale = 1): LapResult {
  const spec = CARS.find((c) => c.id === carId)!;
  const v = new Vehicle(calibrate(spec));
  v.placeAt(track, startS);
  const contact = createContact();
  let travelled = 0;
  let prevS = v.q.s;
  let wallHits = 0;
  let maxLateral = 0;
  const input = emptyInput();
  for (let t = 0; t < 400; t += DT) {
    followLine(track, v, input, gripScale);
    v.step(DT, input, { track, gripScale, assists: FULL_ASSISTS });
    if (resolveWalls(v, track, contact) > 0) wallHits++;
    const ds = (v.q.s - prevS + track.length) % track.length;
    if (ds < track.length / 2) travelled += ds;
    prevS = v.q.s;
    maxLateral = Math.max(maxLateral, Math.abs(v.q.lateral));
    if (travelled >= track.length) return { time: t, wallHits, maxLateral };
  }
  return { time: Infinity, wallHits, maxLateral };
}
