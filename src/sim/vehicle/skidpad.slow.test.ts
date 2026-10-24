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
      expect(Math.abs(g / gameTargets(spec).lateralG - 1)).toBeLessThan(0.08);
    });
  }
});
