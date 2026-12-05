import { CARS } from '../../data/cars';
import { createContact, resolveWalls } from '../collision/collision';
import { SIM_STEP } from '../step';
import type { Track } from '../track/track';
import { calibrate, steadyStateLateralG } from '../vehicle/calibrate';
import { FULL_ASSISTS, emptyInput } from '../vehicle/types';
import { Vehicle } from '../vehicle/vehicle';
import { purePursuitSteer } from './purePursuit';

const DT = SIM_STEP;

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
  const gripG = steadyStateLateralG(v.params) * gripScale;
  const contact = createContact();
  let travelled = 0;
  let prevS = v.q.s;
  let wallHits = 0;
  let maxLateral = 0;
  for (let t = 0; t < 400; t += DT) {
    let limit = 120;
    // 제동거리만큼(고속에서는 수백 m) 앞을 본다.
    const horizon = Math.max(140, (v.speed * v.speed) / (2 * 6 * gripScale) + 40);
    for (let d = 0; d < horizon; d += 4) {
      const i = (v.q.index + Math.round(d / track.spacing)) % track.count;
      const k = Math.abs(track.curvature[i]!);
      const vk = Math.sqrt((gripG * 9.81 * 0.82) / Math.max(k, 1e-4));
      const brakeDist = Math.max(0, d - 8);
      limit = Math.min(limit, Math.sqrt(vk * vk + 2 * 7 * gripScale * brakeDist));
    }
    const input = {
      ...emptyInput(),
      steerMode: 'direct' as const,
      steer: purePursuitSteer(v, track, Math.max(10, v.speed * 0.6), 0),
      // 미끄러지기 시작하면(차체 미끄럼각 3° 초과) 스로틀을 줄인다.
      throttle: Math.max(0, Math.min(1, (limit - v.speed) * 0.35)) * Math.max(0.15, Math.min(1, 1 - (Math.abs(v.bodySlipAngle) - 0.05) / 0.08)),
      brake: Math.max(0, Math.min(1, (v.speed - limit) * 0.25)),
    };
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
