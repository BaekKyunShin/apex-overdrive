import { describe, expect, it } from 'vitest';
import { SOLO_STEP } from './soloRun';
import { GhostPlayback, createGhostPose } from './ghostPlayback';
import { MOTION_EVERY, type MotionFrame } from './ghostTypes';

const PERIOD = MOTION_EVERY * SOLO_STEP * 1000;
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

  it('끝을 넘으면 마지막 자세, 0 전이면 첫 자세', () => {
    const p = new GhostPlayback([f(0), f(10), f(20)], [0], 100);
    expect(p.poseAt(1e9, createGhostPose()).x).toBe(20);
    expect(p.poseAt(-5, createGhostPose()).x).toBe(0);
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

  it('시간 차 = 지금 시각 − 같은 거리를 지난 시각(음수 = 앞섬)', () => {
    const p = new GhostPlayback([f(0)], [600, 800, 1000], 3000);
    expect(p.gapMs(10, 750)).toBeCloseTo(-50, 9);
    expect(p.gapMs(10, 900)).toBeCloseTo(100, 9);
    expect(p.gapMs(-3, 100)).toBeUndefined();
  });
});
