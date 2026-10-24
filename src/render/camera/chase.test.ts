import { describe, expect, it } from 'vitest';
import { ChaseCamera, DEFAULT_CHASE, type CameraTarget } from './chase';

function target(over: Partial<CameraTarget> = {}): CameraTarget {
  return { x: 0, y: 0, z: 0, yaw: 0, vx: 0, vz: 0, speed: 0, accelLat: 0, nitro: false, shake: 0, ...over };
}

function settle(cam: ChaseCamera, t: CameraTarget, seconds: number, dt = 1 / 120): void {
  for (let s = 0; s < seconds; s += dt) cam.update(dt, t);
}

describe('ChaseCamera', () => {
  it('sits behind and above the car', () => {
    const cam = new ChaseCamera(DEFAULT_CHASE);
    cam.snap(target());
    settle(cam, target(), 2);
    // yaw 0 → 전방 +Z, 카메라는 -Z 쪽
    expect(cam.position.z).toBeLessThan(-DEFAULT_CHASE.distance * 0.8);
    expect(cam.position.y).toBeGreaterThan(DEFAULT_CHASE.height * 0.8);
    expect(Math.abs(cam.position.x)).toBeLessThan(0.05);
  });

  it('widens the field of view with speed and nitro, up to a cap', () => {
    const cam = new ChaseCamera(DEFAULT_CHASE);
    settle(cam, target({ speed: 0 }), 1);
    const slow = cam.fov;
    settle(cam, target({ speed: 60, vz: 60 }), 2);
    const fast = cam.fov;
    settle(cam, target({ speed: 200, vz: 200, nitro: true }), 2);
    expect(fast).toBeGreaterThan(slow + 5);
    expect(cam.fov).toBeLessThanOrEqual(DEFAULT_CHASE.fovMax + DEFAULT_CHASE.nitroKick + 1e-6);
  });

  it('follows the same way at different frame rates', () => {
    const run = (dt: number): number => {
      const cam = new ChaseCamera(DEFAULT_CHASE);
      cam.snap(target());
      let z = 0;
      for (let t = 0; t < 2; t += dt) {
        z += 30 * dt;
        cam.update(dt, target({ z, vz: 30, speed: 30 }));
      }
      return cam.position.z - z;
    };
    expect(run(1 / 30)).toBeCloseTo(run(1 / 240), 0);
  });

  it('slides toward the outside of a turn under lateral g', () => {
    const neutral = new ChaseCamera(DEFAULT_CHASE);
    const turning = new ChaseCamera(DEFAULT_CHASE);
    settle(neutral, target({ speed: 30, vz: 30 }), 2);
    settle(turning, target({ speed: 30, vz: 30, accelLat: 12 }), 2);
    // 왼쪽 선회(accelLat>0) → 카메라는 오른쪽(-X)으로 밀린다
    expect(turning.position.x).toBeLessThan(neutral.position.x - 0.1);
    expect(Math.abs(turning.roll)).toBeGreaterThan(0.005);
  });

  it('does not shake when shake intensity is zero and the car is slow', () => {
    const cam = new ChaseCamera(DEFAULT_CHASE);
    settle(cam, target(), 1);
    expect(cam.shakeOffset.x).toBe(0);
    expect(cam.shakeOffset.y).toBe(0);
    settle(cam, target({ shake: 1 }), 0.5);
    expect(Math.abs(cam.shakeOffset.x) + Math.abs(cam.shakeOffset.y)).toBeGreaterThan(0);
  });
});

describe('ChaseCamera 거리 유지', () => {
  it('일정 속도로 달리면 속도와 상관없이 정해진 거리 뒤에 머문다(지연이 쌓이지 않음)', () => {
    for (const v of [20, 60, 90]) {
      const cam = new ChaseCamera(DEFAULT_CHASE);
      let z = 0;
      cam.snap(target({ vz: v, speed: v }));
      for (let t = 0; t < 3; t += 1 / 120) {
        z += v / 120;
        cam.update(1 / 120, target({ z, vz: v, speed: v }));
      }
      const want = DEFAULT_CHASE.distance + DEFAULT_CHASE.distancePerSpeed * v;
      expect(Math.abs(z - cam.position.z - want), `v=${v}`).toBeLessThan(0.3);
    }
  });

  it('세게 가속하면 조금(최대 1.2m) 뒤로 밀린다', () => {
    const cam = new ChaseCamera(DEFAULT_CHASE);
    let z = 0;
    let v = 30;
    cam.snap(target({ vz: v, speed: v }));
    for (let t = 0; t < 2; t += 1 / 120) {
      v += 12 / 120;
      z += v / 120;
      cam.update(1 / 120, target({ z, vz: v, speed: v, accelLong: 12 }));
    }
    const base = DEFAULT_CHASE.distance + DEFAULT_CHASE.distancePerSpeed * v;
    const extra = z - cam.position.z - base;
    expect(extra).toBeGreaterThan(0.4);
    expect(extra).toBeLessThan(1.3);
  });
});

describe('상용 레이싱 게임 같은 속도감', () => {
  it('시속 250km에서는 정지 때보다 시야각이 25° 이상 넓다', () => {
    const cam = new ChaseCamera(DEFAULT_CHASE);
    settle(cam, target({ speed: 0 }), 1);
    const still = cam.fov;
    const v = 250 / 3.6;
    settle(cam, target({ speed: v, vz: v }), 3);
    expect(cam.fov - still).toBeGreaterThan(25);
  });

  it('빨라질수록 카메라가 조금 다가붙는다(시야각 확대와 함께 배경이 쏟아지는 느낌)', () => {
    expect(DEFAULT_CHASE.distancePerSpeed).toBeLessThan(0);
    expect(DEFAULT_CHASE.distance + DEFAULT_CHASE.distancePerSpeed * 70).toBeGreaterThan(4.5);
  });

  it('코너에서 원심력 방향으로 화면이 더 기운다(1g에 1.5° 이상)', () => {
    expect(DEFAULT_CHASE.rollPerG).toBeGreaterThan((1.5 * Math.PI) / 180);
  });
});

describe('니트로 순간 반동(fovKick)', () => {
  it('반동이 들어오면 0.1초 안에 시야각이 대부분 넓어지고, 반동이 0이 되면 원래대로 돌아온다', () => {
    const cam = new ChaseCamera(DEFAULT_CHASE);
    const base = target({ speed: 40, vz: 40 });
    settle(cam, base, 2);
    const before = cam.fov;
    settle(cam, { ...base, fovKick: 5 }, 0.1);
    expect(cam.fov - before).toBeGreaterThan(3.5);
    expect(cam.fov - before).toBeLessThanOrEqual(5 + 1e-9);
    settle(cam, base, 1);
    expect(Math.abs(cam.fov - before)).toBeLessThan(0.05);
  });

  it('반동을 주지 않으면 시야각은 그대로다(기존 동작 유지)', () => {
    const a = new ChaseCamera(DEFAULT_CHASE);
    const b = new ChaseCamera(DEFAULT_CHASE);
    settle(a, target({ speed: 50, vz: 50 }), 1);
    settle(b, target({ speed: 50, vz: 50, fovKick: 0 }), 1);
    expect(a.fov).toBe(b.fov);
  });
});
