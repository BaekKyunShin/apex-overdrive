import { describe, expect, it } from 'vitest';
import type { IntroAerial } from '../../data/tracks/types';
import {
  AERIAL,
  FINISH_CAM,
  INTRO,
  INTRO_DURATION,
  introDuration,
  finishPose,
  introPose,
  introShot,
  newPose,
  type CamPose,
  type CarPose,
  type StartLine,
} from './cinematic';

/** 출발선: 원점, +z 방향. 왼쪽 = +x. */
const LINE: StartLine = { x: 0, y: 0, z: 0, fx: 0, fz: 1 };
/** 플레이어 차: 출발선 38m 뒤, 오른쪽 줄(왼쪽 −3m), +z를 봄. */
const CAR: CarPose = { x: -3, y: 0.02, z: -38, yaw: 0 };

/** 추적 카메라 자세(차 5.6m 뒤 1.7m 위, 차 5m 앞 1m 높이를 봄). */
function chaseOf(car: CarPose): CamPose {
  const fx = Math.sin(car.yaw);
  const fz = Math.cos(car.yaw);
  return {
    position: { x: car.x - fx * 5.6, y: car.y + 1.7, z: car.z - fz * 5.6 },
    look: { x: car.x + fx * 5, y: car.y + 1, z: car.z + fz * 5 },
    fov: 62,
    roll: 0,
  };
}

/** 출발선 좌표계(along = 진행 방향, left = 왼쪽, up = 높이)로 바꾼다. */
function local(line: StartLine, p: { x: number; y: number; z: number }) {
  const dx = p.x - line.x;
  const dz = p.z - line.z;
  return { along: dx * line.fx + dz * line.fz, left: dx * line.fz - dz * line.fx, up: p.y - line.y };
}

function pose(t: number, line = LINE, car = CAR, chase = chaseOf(car)): CamPose {
  return introPose(t, line, car, chase, newPose());
}

const horiz = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);

describe('출발 전 시네마틱 길이와 장면 순서', () => {
  it('전체 4~6초', () => {
    expect(INTRO_DURATION).toBeGreaterThanOrEqual(4);
    expect(INTRO_DURATION).toBeLessThanOrEqual(6);
    expect(INTRO.drone + INTRO.hero + INTRO.swing).toBeCloseTo(INTRO_DURATION, 9);
  });

  it('드론 → 영웅 샷 → 추적 카메라로 이어 붙이기 순서', () => {
    expect(introShot(0)).toBe('drone');
    expect(introShot(INTRO.drone - 0.01)).toBe('drone');
    expect(introShot(INTRO.drone + 0.01)).toBe('hero');
    expect(introShot(INTRO.drone + INTRO.hero + 0.01)).toBe('swing');
    expect(introShot(INTRO_DURATION + 3)).toBe('swing');
  });
});

describe('드론 샷', () => {
  it('그리드 뒤쪽 높은 곳에서 차들을 거의 내려다보며 시작한다', () => {
    const p = pose(0);
    const at = local(LINE, p.position);
    const look = local(LINE, p.look);
    expect(at.up).toBeGreaterThan(20);
    expect(at.along).toBeLessThan(-50);
    // 그리드(출발선 6~62m 뒤)를 본다.
    expect(look.along).toBeGreaterThan(-70);
    expect(look.along).toBeLessThan(0);
    // 45도보다 가파르게 내려다본다(오버헤드 그리드 샷).
    expect(Math.atan2(at.up - look.up, Math.hypot(look.along - at.along, look.left - at.left))).toBeGreaterThan(Math.PI / 4);
  });

  it('앞으로 나아가며 내려오고, 고개를 들어 출발 게이트와 거리를 드러낸다', () => {
    let prev = local(LINE, pose(0).position);
    let prevLook = local(LINE, pose(0).look);
    for (let t = 0.1; t < INTRO.drone; t += 0.1) {
      const now = local(LINE, pose(t).position);
      const look = local(LINE, pose(t).look);
      expect(now.up).toBeLessThan(prev.up);
      expect(now.along).toBeGreaterThan(prev.along);
      expect(look.along).toBeGreaterThan(prevLook.along);
      prev = now;
      prevLook = look;
    }
    // 끝에서도 그리드 뒤쪽 차들 머리 위에 있고, 출발선 쪽을 본다.
    expect(prev.up).toBeGreaterThan(6);
    expect(prev.along).toBeLessThan(-40);
    expect(prevLook.along).toBeGreaterThan(-20);
  });

  it('드론 샷 내내 시야 위쪽 끝이 지평선 위 2도를 넘지 않는다(먼 도시 전체를 그리지 않아 그리기 예산 안)', () => {
    for (let t = 0; t < INTRO.drone; t += 0.05) {
      const p = pose(t);
      const pitch = Math.atan2(p.position.y - p.look.y, horiz(p.look, p.position));
      const topEdge = (p.fov / 2) * (Math.PI / 180) - pitch;
      expect(topEdge).toBeLessThan(2 * (Math.PI / 180));
    }
  });
});

describe('영웅 샷', () => {
  it('플레이어 차 앞쪽 낮은 곳에서 차를 올려다본다', () => {
    const p = pose(INTRO.drone + 0.05);
    const fx = Math.sin(CAR.yaw);
    const fz = Math.cos(CAR.yaw);
    // 차 앞쪽
    expect((p.position.x - CAR.x) * fx + (p.position.z - CAR.z) * fz).toBeGreaterThan(1.5);
    // 낮은 각도: 차 지붕(약 1.2m)보다 한참 아래
    expect(p.position.y - CAR.y).toBeLessThan(0.8);
    expect(p.position.y - CAR.y).toBeGreaterThan(0.2);
    // 차를 본다
    expect(horiz(p.look, CAR)).toBeLessThan(1.5);
    // 망원 느낌의 좁은 화각
    expect(p.fov).toBeLessThan(45);
  });

  it('영웅 샷 내내 차 전체가 화면에 들어오는 5~7.5m 거리를 지킨다', () => {
    for (let t = INTRO.drone; t < INTRO.drone + INTRO.hero; t += 0.05) {
      const d = horiz(pose(t).position, CAR);
      expect(d).toBeGreaterThan(5);
      expect(d).toBeLessThan(7.5);
    }
  });

  it('차 앞부분(코)을 겨눈다: 차 가운데보다 앞을 본다', () => {
    const p = pose(INTRO.drone + 0.2);
    const fx = Math.sin(CAR.yaw);
    const fz = Math.cos(CAR.yaw);
    expect((p.look.x - CAR.x) * fx + (p.look.z - CAR.z) * fz).toBeGreaterThan(0.4);
  });
});

describe('추적 카메라로 이어 붙이기', () => {
  it('끝나는 순간 추적 카메라와 자세가 똑같다(튐 없음)', () => {
    const chase = chaseOf(CAR);
    const p = pose(INTRO_DURATION, LINE, CAR, chase);
    expect(p.position.x).toBeCloseTo(chase.position.x, 5);
    expect(p.position.y).toBeCloseTo(chase.position.y, 5);
    expect(p.position.z).toBeCloseTo(chase.position.z, 5);
    expect(p.look.x).toBeCloseTo(chase.look.x, 5);
    expect(p.look.y).toBeCloseTo(chase.look.y, 5);
    expect(p.look.z).toBeCloseTo(chase.look.z, 5);
    expect(p.fov).toBeCloseTo(chase.fov, 5);
    expect(p.roll).toBeCloseTo(chase.roll, 5);
  });

  it('돌아가는 앞 절반 동안은 차를 화면 가운데 가깝게 잡는다(시선이 늦게 앞으로 옮겨 감)', () => {
    const mid = pose(INTRO.drone + INTRO.hero + INTRO.swing * 0.5);
    expect(horiz(mid.look, CAR)).toBeLessThan(2);
  });

  it('끝난 뒤에는 추적 카메라 자세를 그대로 돌려준다', () => {
    const chase = chaseOf(CAR);
    const p = pose(INTRO_DURATION + 2, LINE, CAR, chase);
    expect(p.position).toEqual(chase.position);
    expect(p.look).toEqual(chase.look);
    expect(p.fov).toBe(chase.fov);
  });

  it('영웅 샷부터 끝까지 끊김 없이 움직인다(60fps 한 프레임에 0.35m 이하)', () => {
    let prev = pose(INTRO.drone + 0.001);
    for (let t = INTRO.drone + 1 / 60; t <= INTRO_DURATION; t += 1 / 60) {
      const p = pose(t);
      expect(Math.hypot(p.position.x - prev.position.x, p.position.y - prev.position.y, p.position.z - prev.position.z)).toBeLessThan(0.35);
      expect(Math.abs(p.fov - prev.fov)).toBeLessThan(1.5);
      prev = p;
    }
  });

  /** 차 기준 카메라 방위각(전방 0 → 왼쪽 π/2 → 뒤 π, 0~2π). */
  function bearing(p: CamPose): number {
    const fx = Math.sin(CAR.yaw);
    const fz = Math.cos(CAR.yaw);
    const dx = p.position.x - CAR.x;
    const dz = p.position.z - CAR.z;
    const a = Math.atan2(dx * fz - dz * fx, dx * fx + dz * fz);
    return a < 0 ? a + Math.PI * 2 : a;
  }

  it('차 왼쪽 옆을 돌아 뒤로 간다(한 방향으로만 돌고 차 몸체를 뚫지 않음)', () => {
    let prev = bearing(pose(INTRO.drone + INTRO.hero));
    expect(prev).toBeGreaterThan(0.3);
    expect(prev).toBeLessThan(Math.PI / 2);
    for (let t = INTRO.drone + INTRO.hero + 0.05; t <= INTRO_DURATION; t += 0.05) {
      const p = pose(t);
      const a = bearing(p);
      expect(a).toBeGreaterThanOrEqual(prev - 1e-6);
      prev = a;
      expect(horiz(p.position, CAR)).toBeGreaterThan(2.4);
    }
    expect(prev).toBeCloseTo(Math.PI, 3);
  });

  it('추적 카메라가 차 바로 뒤에서 살짝 오른쪽이어도 차 앞을 돌아가지 않는다', () => {
    const chase = chaseOf(CAR);
    chase.position.x -= 0.4; // 차 기준 오른쪽(−x)
    let prev = 0;
    for (let t = INTRO.drone + INTRO.hero; t <= INTRO_DURATION; t += 0.05) {
      const a = bearing(pose(t, LINE, CAR, chase));
      expect(a).toBeGreaterThanOrEqual(prev - 1e-6);
      prev = a;
    }
    // 오른쪽 뒤(π보다 조금 큼)에서 멈춘다
    expect(prev).toBeGreaterThan(Math.PI);
    const end = pose(INTRO_DURATION, LINE, CAR, chase);
    expect(end.position.x).toBeCloseTo(chase.position.x, 5);
  });
});

describe('방향과 무관', () => {
  it('출발선과 차가 함께 돌면 카메라도 똑같이 돈다', () => {
    const yaw = 1.1;
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    // y축 둘레 회전: (x, z) → (x c + z s, −x s + z c)  (진행 방향 (0,1) → (s, c) = yaw 방향)
    const rot = (p: { x: number; y: number; z: number }) => ({ x: p.x * c + p.z * s, y: p.y, z: -p.x * s + p.z * c });
    const line: StartLine = { x: 0, y: 0, z: 0, fx: s, fz: c };
    const carR = { ...rot(CAR), yaw };
    for (const t of [0, 1, INTRO.drone + 0.3, INTRO.drone + INTRO.hero + 0.5, INTRO_DURATION]) {
      const a = rot(pose(t).position);
      const b = pose(t, line, carR, chaseOf(carR)).position;
      expect(b.x).toBeCloseTo(a.x, 4);
      expect(b.y).toBeCloseTo(a.y, 4);
      expect(b.z).toBeCloseTo(a.z, 4);
    }
  });
});

describe('결승 회전 카메라', () => {
  const car: CarPose = { x: 10, y: 1, z: 50, yaw: 0.4 };
  const fin = (t: number) => finishPose(t, car, newPose());

  it('차 앞 대각선 낮은 곳에서 시작해 차를 본다', () => {
    const p = fin(0);
    const fx = Math.sin(car.yaw);
    const fz = Math.cos(car.yaw);
    expect((p.position.x - car.x) * fx + (p.position.z - car.z) * fz).toBeGreaterThan(2);
    expect(p.position.y - car.y).toBeLessThan(1.6);
    expect(horiz(p.look, car)).toBeLessThan(1);
  });

  /** 카메라 시선 기준 차의 가로 위치(m, 오른쪽 +). */
  function carSide(p: CamPose): number {
    const dx = p.look.x - p.position.x;
    const dz = p.look.z - p.position.z;
    const n = Math.hypot(dx, dz);
    return ((car.x - p.position.x) * -dz + (car.z - p.position.z) * dx) / n;
  }

  it('결과표가 뜰 때쯤 차를 화면 왼쪽으로 옮겨(시선을 오른쪽으로) 오른쪽 결과표와 겹치지 않게 한다', () => {
    expect(Math.abs(carSide(fin(0.5)))).toBeLessThan(0.3);
    expect(carSide(fin(FINISH_CAM.frameShift.to + 0.5))).toBeLessThan(-1.5);
    // 옮기는 동안 끊김 없이
    let prev = carSide(fin(FINISH_CAM.frameShift.from - 0.1));
    for (let t = FINISH_CAM.frameShift.from; t < FINISH_CAM.frameShift.to + 0.2; t += 1 / 60) {
      const s = carSide(fin(t));
      expect(Math.abs(s - prev)).toBeLessThan(0.08);
      prev = s;
    }
  });

  it('차 왼쪽(피트 벽 쪽)에서만 돌다가 왼쪽 뒤 대각선에서 멈춘다(차들이 지나가는 오른쪽으로 넘어가지 않음)', () => {
    const fx = Math.sin(car.yaw);
    const fz = Math.cos(car.yaw);
    for (let t = 0; t < 30; t += 0.25) {
      const p = fin(t);
      const left = (p.position.x - car.x) * fz - (p.position.z - car.z) * fx;
      expect(left).toBeGreaterThan(0.5);
    }
    const a = fin(20).position;
    const b = fin(30).position;
    expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeLessThan(1e-6);
  });

  it('차와 일정한 거리를 두고 돌며, 차를 계속 화면에 담는다', () => {
    let prevAngle = 0;
    for (let t = 0; t < 8; t += 0.1) {
      const p = fin(t);
      const d = horiz(p.position, car);
      expect(d).toBeGreaterThan(FINISH_CAM.radius * 0.8);
      expect(d).toBeLessThan(FINISH_CAM.radius * 1.5);
      if (t < FINISH_CAM.frameShift.from) expect(horiz(p.look, car)).toBeLessThan(1);
      // 시선과 차 방향의 각이 20도 안(화면 안)
      const a = Math.atan2(p.look.x - p.position.x, p.look.z - p.position.z);
      const b = Math.atan2(car.x - p.position.x, car.z - p.position.z);
      expect(Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)))).toBeLessThan(20 * (Math.PI / 180));
      const angle = Math.atan2(p.position.x - car.x, p.position.z - car.z);
      if (t > 0) {
        let da = angle - prevAngle;
        if (da > Math.PI) da -= Math.PI * 2;
        if (da < -Math.PI) da += Math.PI * 2;
        expect(Math.abs(da)).toBeGreaterThan(0.001);
        expect(Math.abs(da)).toBeLessThan(0.2);
      }
      prevAngle = angle;
    }
  });
});

describe('트랙별 첫 컷: 항공 샷(해안 코스의 바다)', () => {
  const AIR: IntroAerial = { from: [200, 9, -100], to: [160, 10, -104], lookFrom: [0, 1, -40], lookTo: [-30, 1, -30], fov: [44, 40] };
  const air = (t: number): CamPose => introPose(t, LINE, CAR, chaseOf(CAR), newPose(), AIR);

  it('항공 샷이 없으면 지금 시네마틱 그대로(도심 코스 불변)', () => {
    expect(introDuration()).toBe(INTRO_DURATION);
    for (const t of [0, 0.7, 2.3, 3, 4.4, INTRO_DURATION - 0.01]) {
      expect(introPose(t, LINE, CAR, chaseOf(CAR), newPose(), undefined)).toEqual(pose(t));
    }
    expect(introShot(1)).toBe('drone');
  });

  it('항공 샷이 있으면 그만큼 길어지고, 맨 앞에 항공 샷 → 컷 → 드론·영웅·이어 붙이기는 그대로', () => {
    expect(introDuration(AIR)).toBeCloseTo(INTRO_DURATION + AERIAL.duration, 6);
    expect(introShot(0.5, AIR)).toBe('aerial');
    expect(introShot(AERIAL.duration + 0.5, AIR)).toBe('drone');
    for (const t of [0.2, 1.5, 3, INTRO_DURATION - 0.01]) {
      const a = air(AERIAL.duration + t);
      const b = pose(t);
      for (const k of ['x', 'y', 'z'] as const) {
        expect(a.position[k]).toBeCloseTo(b.position[k], 6);
        expect(a.look[k]).toBeCloseTo(b.look[k], 6);
      }
      expect(a.fov).toBeCloseTo(b.fov, 6);
    }
  });

  it('항공 샷: from → to로 천천히 움직이며 lookFrom → lookTo를 본다(처음·끝 자세가 정확하다)', () => {
    const a = air(0);
    expect([a.position.x, a.position.y, a.position.z]).toEqual(AIR.from);
    expect([a.look.x, a.look.y, a.look.z]).toEqual(AIR.lookFrom);
    expect(a.fov).toBe(AIR.fov[0]);
    const b = air(AERIAL.duration - 1e-9);
    expect(b.position.x).toBeCloseTo(AIR.to[0], 3);
    expect(b.look.z).toBeCloseTo(AIR.lookTo[2], 3);
    // 천천히: 60fps 한 프레임에 0.5m 이하.
    let worst = 0;
    for (let t = 0; t + 1 / 60 < AERIAL.duration; t += 1 / 60) {
      const p = air(t).position;
      const q = air(t + 1 / 60).position;
      worst = Math.max(worst, Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z));
    }
    expect(worst).toBeLessThan(0.5);
  });
});
