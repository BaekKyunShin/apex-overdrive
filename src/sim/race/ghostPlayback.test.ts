import { describe, expect, it } from 'vitest';
import { SIM_STEP } from '../step';
import { GhostPlayback, createGhostPose } from './ghostPlayback';
import { MOTION_EVERY, type MotionFrame } from './ghostTypes';

const PERIOD = MOTION_EVERY * SIM_STEP * 1000;
const f = (x: number, yaw = 0, speed = 10): MotionFrame => ({ x, y: 0, z: 0, yaw, nx: 0, nz: 0, bodyPitch: 0, bodyRoll: 0, steer: 0, speed, brake: false, reverse: false });

describe('GhostPlayback', () => {
  it('프레임 사이를 선형 보간한다', () => {
    const p = new GhostPlayback([f(0), f(10)], [0], 100);
    expect(p.poseAt(PERIOD / 2, createGhostPose()).x).toBeCloseTo(5, 9);
  });

  it('방향은 가까운 쪽으로 돈다(±π 경계)', () => {
    const p = new GhostPlayback([f(0, 3.1), f(0, -3.1)], [0], 100);
    const yaw = p.poseAt(PERIOD / 2, createGhostPose()).yaw;
    expect(Math.abs(Math.abs(yaw) - Math.PI)).toBeLessThan(1e-6);
  });

  it('0 전이면 첫 자세', () => {
    const p = new GhostPlayback([f(0), f(10), f(20)], [0], 100);
    expect(p.poseAt(-5, createGhostPose()).x).toBe(0);
  });

  it('끝을 넘으면 위치만 마지막 두 프레임의 속도로 1초까지 이어 가고(결승선에 못 미쳐 서지 않게), 그 뒤 멈춘다', () => {
    const end = 2 * PERIOD;
    const p = new GhostPlayback([f(0), { ...f(10), z: 4, yaw: 0.1 }, { ...f(20), z: 8, y: 1, yaw: 0.2, speed: 30 }], [0], 100);
    const half = p.poseAt(end + PERIOD / 2, createGhostPose());
    expect(half.x).toBeCloseTo(25, 9);
    expect(half.z).toBeCloseTo(10, 9);
    expect(half.y).toBeCloseTo(1.5, 9);
    // 방향·속도 같은 나머지는 마지막 프레임 그대로
    expect(half.yaw).toBe(0.2);
    expect(half.speed).toBe(30);
    const far = 20 + (10 / PERIOD) * 1000;
    expect(p.poseAt(end + 1000, createGhostPose()).x).toBeCloseTo(far, 9);
    expect(p.poseAt(1e9, createGhostPose()).x).toBeCloseTo(far, 9);
  });

  it('불투명도 배수: 끝 프레임까지 1, 위치를 이어 가는 1초 동안 1 → 0, 그 뒤 0', () => {
    const end = 2 * PERIOD;
    const p = new GhostPlayback([f(0), f(10), f(20)], [0], 100);
    expect(p.fadeAt(-5)).toBe(1);
    expect(p.fadeAt(0)).toBe(1);
    expect(p.fadeAt(end)).toBe(1);
    expect(p.fadeAt(end + 250)).toBeCloseTo(0.75, 9);
    expect(p.fadeAt(end + 500)).toBeCloseTo(0.5, 9);
    expect(p.fadeAt(end + 1000)).toBe(0);
    expect(p.fadeAt(1e9)).toBe(0);
    // 시각이 망가졌으면(NaN) 보이지 않게 한다.
    expect(p.fadeAt(Number.NaN)).toBe(0);
  });

  it('프레임이 하나뿐이면 끝 뒤에도 그 자세', () => {
    const p = new GhostPlayback([f(7)], [0], 100);
    expect(p.poseAt(1e9, createGhostPose()).x).toBe(7);
  });

  it('노면 법선 y를 되살린다', () => {
    const fr = { ...f(0), nx: 0.6, nz: 0 };
    const pose = new GhostPlayback([fr, fr], [0], 100).poseAt(0, createGhostPose());
    expect(pose.ny).toBeCloseTo(0.8, 6);
  });

  it('거리 d를 처음 지난 시각: 10m 표지 사이를 보간한다', () => {
    const p = new GhostPlayback([f(0)], [600, 800, 1000], 3000);
    expect(p.timeAt(15)).toBeCloseTo(900, 9);
    expect(p.timeAt(-1)).toBeUndefined();
    expect(p.timeAt(25)).toBeUndefined();
  });

  it('k번째 10m 표지를 지난 시각을 그대로 돌려준다(시간 차는 표지끼리 견준다), 없는 표지는 undefined', () => {
    const p = new GhostPlayback([f(0)], [600, 800, 1000], 3000);
    expect(p.markAt(0)).toBe(600);
    expect(p.markAt(2)).toBe(1000);
    expect(p.markAt(3)).toBeUndefined();
    expect(p.markAt(-1)).toBeUndefined();
    expect(p.markAt(0.5)).toBeUndefined();
  });
});
