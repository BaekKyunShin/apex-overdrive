import { describe, expect, it } from 'vitest';
import { CARS } from '../../data/cars';
import { purePursuitSteer } from '../ai/purePursuit';
import { buildTrack } from '../track/track';
import { SKIDPAD_RADIUS, calibrate, gameTargets } from './calibrate';
import { emptyInput, type Assists } from './types';
import { Vehicle } from './vehicle';

const DT = 1 / 120;
const ASSISTS: Assists = { stability: true, traction: true, abs: true, drift: false, autoGear: true };

const pad = buildTrack({
  points: Array.from({ length: 96 }, (_, k) => {
    const a = (k / 96) * Math.PI * 2;
    return { x: SKIDPAD_RADIUS * Math.sin(a), z: SKIDPAD_RADIUS * Math.cos(a) };
  }),
  defaultWidth: 16,
  defaultRunoff: 40,
  defaultRunoffSurface: 'asphalt',
});

/** 목표 속도로 원을 6초간 돌며 중심선에서 1.5m 이내로 버티는지. */
function holds(spec: (typeof CARS)[number], speed: number): boolean {
  const v = new Vehicle(calibrate(spec));
  v.placeAt(pad, 0);
  v.setSpeed(speed);
  v.yawRate = speed / SKIDPAD_RADIUS;
  for (let t = 0; t < 8; t += DT) {
    const input = {
      ...emptyInput(),
      steerMode: 'direct' as const,
      steer: purePursuitSteer(v, pad, 9, 0),
      throttle: Math.max(0, Math.min(1, (speed - v.speed) * 0.8)),
      brake: Math.max(0, Math.min(1, (v.speed - speed - 0.5) * 0.3)),
    };
    v.step(DT, input, { track: pad, gripScale: 1, assists: ASSISTS });
    if (t > 2 && Math.abs(v.q.lateral) > 1.5) return false;
  }
  return Math.abs(v.speed - speed) < 1.5;
}

describe('dynamic skidpad', () => {
  for (const spec of CARS) {
    it(`${spec.id} holds about its target lateral g`, () => {
      let lo = 10;
      let hi = 55;
      for (let i = 0; i < 12; i++) {
        const mid = (lo + hi) / 2;
        if (holds(spec, mid)) lo = mid;
        else hi = mid;
      }
      const g = (lo * lo) / SKIDPAD_RADIUS / 9.81;
      // 목표보다 약하면 안 된다(스탯 바보다 못 돌면 안 됨). 넘치는 쪽은 넉넉히: 여기서는 살짝 미끄러지며
      // 선을 지키는 것도 '버팀'으로 치므로, 뒤가 먼저 한계에 닿는 차(911 RR·고다운포스)는 정상 상태 계산보다 더 버틴다.
      // 게임 접지력을 1.75배로 올린 뒤(2026-12-02) 그 차이가 조금 커졌다(911 1.14 → 1.20).
      // 꾹 누름 접지 배수(×1.17)로 옆 마찰을 전 차종 같은 비율로 올린 뒤(2026-12-02) 늘어난 마찰을 정상 선회에서 얼마나 쓰는지가
      // 차마다 달라(+9~32%) 범위가 1.02~1.20 → 1.05~1.32로 넓어졌다(맥라렌 720S 1.17 → 1.32, R8 1.13 → 1.28, 911은 1.20 → 1.12).
      // 정상 선회 계산으로 차마다 목표 횡G를 다시 맞추는 방식도 911 +5%·R8 +31%로 비슷해서 계산 방식이 아니라 차의 성질이다.
      const ratio = g / gameTargets(spec).lateralG;
      expect(ratio).toBeGreaterThan(0.92);
      expect(ratio).toBeLessThan(1.36);
    });
  }
});
