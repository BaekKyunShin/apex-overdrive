import { describe, expect, it } from 'vitest';
import { slipstreamFactor, slipstreamFrom } from './slipstream';

/** 앞차가 +z로 달리고, 뒤차가 그 뒤 dz, 옆 dx에 있다. */
const lead = { x: 0, z: 0, yaw: 0, speed: 50 };
const at = (dx: number, dz: number, speed = 50) => ({ x: dx, z: -dz, yaw: 0, speed });

describe('slipstreamFactor', () => {
  it('바로 뒤 가까이면 효과가 크고, 멀어질수록 줄며 25m 넘으면 없다', () => {
    const near = slipstreamFactor(at(0, 6), [lead]);
    const mid = slipstreamFactor(at(0, 15), [lead]);
    expect(near).toBeGreaterThan(0.7);
    expect(mid).toBeGreaterThan(0.2);
    expect(mid).toBeLessThan(near);
    expect(slipstreamFactor(at(0, 27), [lead])).toBe(0);
  });

  it('옆으로 비켜 있으면(원뿔 밖) 효과가 없다', () => {
    expect(slipstreamFactor(at(5, 10), [lead])).toBe(0);
  });

  it('앞차 앞에 있거나 느리면(시속 60km 미만) 효과가 없다', () => {
    expect(slipstreamFactor({ x: 0, z: 10, yaw: 0, speed: 50 }, [lead])).toBe(0);
    expect(slipstreamFactor(at(0, 6, 12), [{ ...lead, speed: 12 }])).toBe(0);
  });

  it('차 한 대씩 따로 잴 수 있고(누구 뒤에 붙었나), 여러 대 중 가장 센 값이 전체 세기다', () => {
    const me = at(0, 8);
    const far = { x: 0, z: 12, yaw: 0, speed: 50 };
    expect(slipstreamFrom(me, lead)).toBeCloseTo(slipstreamFactor(me, [lead]), 10);
    expect(slipstreamFrom(me, far)).toBeGreaterThan(0);
    expect(slipstreamFrom(me, far)).toBeLessThan(slipstreamFrom(me, lead));
    expect(slipstreamFactor(me, [far, lead])).toBe(slipstreamFrom(me, lead));
    expect(slipstreamFrom(me, me)).toBe(0);
  });
});
