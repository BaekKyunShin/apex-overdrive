import { describe, expect, it } from 'vitest';
import { CARS } from '../../data/cars';
import { buildTrack } from '../track/track';
import { deriveParams } from '../vehicle/params';
import { Vehicle } from '../vehicle/vehicle';
import { createContact, resolveCarPair, resolveWalls } from './collision';

const spec = CARS.find((c) => c.id === 'bmw-m4-csl')!;
// 반경 3km 원(거의 직선), 도로 폭 12m, 벽까지 2m → 왼쪽 벽은 중심에서 8m
const track = buildTrack({
  points: Array.from({ length: 300 }, (_, k) => {
    const a = (k / 300) * Math.PI * 2;
    return { x: 3000 * Math.sin(a), z: 3000 * Math.cos(a) };
  }),
  defaultWidth: 12,
  defaultRunoff: 2,
});

function car(lateral: number, yawOffset = 0): Vehicle {
  const v = new Vehicle(deriveParams(spec));
  v.placeAt(track, 100, lateral);
  v.yaw += yawOffset;
  return v;
}

function cornerLaterals(v: Vehicle): number[] {
  const p = v.params;
  const out: number[] = [];
  for (const sx of [1, -1]) {
    for (const sy of [1, -1]) {
      const x = v.x + Math.sin(v.yaw) * p.halfLength * sx + Math.cos(v.yaw) * p.halfWidth * sy;
      const z = v.z + Math.cos(v.yaw) * p.halfLength * sx - Math.sin(v.yaw) * p.halfWidth * sy;
      const q = track.query(x, 0, z, { ...v.q }, v.q.index);
      out.push(q.lateral);
    }
  }
  return out;
}

describe('resolveWalls', () => {
  it('does nothing when the car is clear of the walls', () => {
    const v = car(0);
    v.setSpeed(20);
    const c = createContact();
    expect(resolveWalls(v, track, c)).toBe(0);
    expect(v.speed).toBeCloseTo(20);
  });

  it('pushes a penetrating car back and bounces it off the wall', () => {
    const v = car(7.6, 0.5); // 왼쪽 벽을 향해 틀어진 채 박힘
    v.setSpeed(20);
    const q0 = v.q;
    const h0 = Math.hypot(q0.tx, q0.tz);
    const towardWall = (vx: number, vz: number): number => vx * (q0.tz / h0) + vz * (-q0.tx / h0);
    const before = towardWall(v.vx, v.vz);
    const c = createContact();
    const j = resolveWalls(v, track, c);
    expect(j).toBeGreaterThan(0);
    expect(c.impulse).toBeCloseTo(j);
    for (const lat of cornerLaterals(v)) expect(lat).toBeLessThanOrEqual(8 + 1e-3);
    // 접촉점은 벽에서 멀어지고, 차 중심의 벽 방향 속도는 줄어든다
    const rx = c.x - v.x;
    const rz = c.z - v.z;
    const vcx = v.vx + v.yawRate * rz;
    const vcz = v.vz - v.yawRate * rx;
    expect(vcx * c.nx + vcz * c.nz).toBeGreaterThanOrEqual(-1e-6);
    expect(towardWall(v.vx, v.vz)).toBeLessThan(before * 0.7);
  });

  it('spins the car when only a front corner hits', () => {
    const v = car(6.9, 0.25);
    v.setSpeed(25);
    const before = v.yawRate;
    resolveWalls(v, track, createContact());
    expect(Math.abs(v.yawRate - before)).toBeGreaterThan(0.05);
  });
});

describe('resolveCarPair', () => {
  it('ignores cars that do not overlap', () => {
    const a = car(-3);
    const b = car(3);
    expect(resolveCarPair(a, b, createContact())).toBe(0);
  });

  it('separates overlapping cars and conserves momentum', () => {
    const a = car(0);
    const b = new Vehicle(deriveParams(spec));
    b.placeAt(track, 104, 0.4);
    a.setSpeed(20);
    b.setSpeed(5);
    const ma = a.params.mass;
    const mb = b.params.mass;
    const px = ma * a.vx + mb * b.vx;
    const pz = ma * a.vz + mb * b.vz;
    const j = resolveCarPair(a, b, createContact());
    expect(j).toBeGreaterThan(0);
    expect(ma * a.vx + mb * b.vx).toBeCloseTo(px, 6);
    expect(ma * a.vz + mb * b.vz).toBeCloseTo(pz, 6);
    expect(b.speed).toBeGreaterThan(5);
    expect(a.speed).toBeLessThan(20);
    expect(resolveCarPair(a, b, createContact())).toBe(0);
  });
});
