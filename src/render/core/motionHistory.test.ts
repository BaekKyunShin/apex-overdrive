import { Box3, BoxGeometry, Group, Matrix4, Mesh, MeshBasicMaterial, PerspectiveCamera, Vector3, Vector4 } from 'three';
import { describe, expect, it } from 'vitest';
import { bodyBox, MAX_BODIES, MotionHistory, type TrackedBody } from './motionHistory';

function camera(x: number, y: number, z: number, lookZ = z + 10): PerspectiveCamera {
  const c = new PerspectiveCamera(70, 16 / 9, 0.2, 9000);
  c.position.set(x, y, z);
  c.lookAt(x, y, lookZ);
  c.updateMatrixWorld();
  return c;
}

/** 클립 좌표 → 화면 uv. */
function uv(clip: Vector4): [number, number] {
  return [(clip.x / clip.w) * 0.5 + 0.5, (clip.y / clip.w) * 0.5 + 0.5];
}

function viewProj(c: PerspectiveCamera): Matrix4 {
  return new Matrix4().multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse);
}

function body(key: object, x: number, y: number, z: number): TrackedBody {
  return { key, matrixWorld: new Matrix4().makeTranslation(x, y, z), box: new Box3(new Vector3(-1, 0, -2.2), new Vector3(1, 1.3, 2.2)) };
}

describe('MotionHistory 재투영', () => {
  it('첫 프레임은 이전 기록이 없어 전환(cut)으로 본다', () => {
    const h = new MotionHistory();
    h.update(camera(0, 1.7, 0), []);
    expect(h.cut).toBe(true);
  });

  it('멈춰 있는 세계의 점을 지난 프레임 화면 위치로 되돌린다', () => {
    const h = new MotionHistory();
    const a = camera(0, 1.7, 0);
    const prevVP = viewProj(a);
    h.update(a, []);
    const b = camera(0.2, 1.7, 1.1);
    h.update(b, []);
    expect(h.cut).toBe(false);
    const world = new Vector4(4, 0.5, 14, 1);
    const view = world.clone().applyMatrix4(b.matrixWorldInverse);
    const got = uv(view.clone().applyMatrix4(h.worldReproject));
    const want = uv(world.clone().applyMatrix4(prevVP));
    expect(got[0]).toBeCloseTo(want[0], 6);
    expect(got[1]).toBeCloseTo(want[1], 6);
  });

  it('카메라와 함께 움직이는 차 위의 점은 화면에서 거의 움직이지 않는다(세계 점은 움직인다)', () => {
    const h = new MotionHistory();
    const car = {};
    h.update(camera(0, 1.7, -5.6), [body(car, 0, 0, 0)]);
    const b = camera(0, 1.7, -5.6 + 1.2);
    h.update(b, [body(car, 0, 0, 1.2)]);
    expect(h.bodyCount).toBe(1);
    // 차 뒤 범퍼 근처 한 점(현재 위치)
    const world = new Vector4(0.6, 0.8, 1.2 - 2.1, 1);
    const view = world.clone().applyMatrix4(b.matrixWorldInverse);
    const now = uv(world.clone().applyMatrix4(viewProj(b)));
    const onCar = uv(view.clone().applyMatrix4(h.bodies[0]!.reproject));
    const asWorld = uv(view.clone().applyMatrix4(h.worldReproject));
    expect(Math.hypot(onCar[0] - now[0], onCar[1] - now[1])).toBeLessThan(1e-5);
    expect(Math.hypot(asWorld[0] - now[0], asWorld[1] - now[1])).toBeGreaterThan(0.01);
  });

  it('플레이어 차(0번)는 카메라와 어긋난 움직임의 일부만, 상대 차는 전부 번진다', () => {
    const run = (residual: number, index: number): number => {
      const h = new MotionHistory({ playerResidual: residual });
      const keys = [{}, {}];
      const c = camera(0, 1.7, -5.6);
      const at = (x: number) => (index === 0 ? [body(keys[0]!, x, 0, 0), body(keys[1]!, 3, 0, 9)] : [body(keys[0]!, 0, 0, 0), body(keys[1]!, x, 0, 9)]);
      h.update(c, at(0));
      h.update(c, at(0.4));
      const x = index === 0 ? 0.4 : 0.4;
      const world = new Vector4(x + 0.3, 0.8, index === 0 ? -2.1 : 9 - 2.1, 1);
      const view = world.clone().applyMatrix4(c.matrixWorldInverse);
      const now = uv(world.clone().applyMatrix4(viewProj(c)));
      const prev = uv(view.clone().applyMatrix4(h.bodies[index]!.reproject));
      return Math.hypot(prev[0] - now[0], prev[1] - now[1]);
    };
    const full = run(1, 0);
    expect(full).toBeGreaterThan(0.01);
    expect(run(0.3, 0)).toBeCloseTo(full * 0.3, 3);
    expect(run(0, 0)).toBeLessThan(1e-6);
    // 상대 차(1번)는 배수와 상관없이 전부
    expect(run(0.3, 1)).toBeCloseTo(run(1, 1), 6);
  });

  it('현재 뷰 공간 → 차 로컬 변환이 맞다', () => {
    const h = new MotionHistory();
    const car = {};
    const m = new Matrix4().makeRotationY(0.4).setPosition(3, 0.2, 9);
    h.update(camera(0, 1.7, 0), [{ key: car, matrixWorld: m, box: new Box3(new Vector3(-1, 0, -2), new Vector3(1, 1.2, 2)) }]);
    const c = camera(0, 1.7, 0.5);
    h.update(c, [{ key: car, matrixWorld: m, box: new Box3(new Vector3(-1, 0, -2), new Vector3(1, 1.2, 2)) }]);
    const local = new Vector3(0.3, 0.9, -1.4);
    const view = local.clone().applyMatrix4(m).applyMatrix4(c.matrixWorldInverse);
    const back = view.applyMatrix4(h.bodies[0]!.toLocal);
    expect(back.distanceTo(local)).toBeLessThan(1e-6);
    expect(h.bodies[0]!.center.toArray()).toEqual([0, 0.6, 0]);
    expect(h.bodies[0]!.half.toArray()).toEqual([1, 0.6, 2]);
  });
});

describe('MotionHistory 전환 감지', () => {
  it('보통 주행 속도로 움직이면 이어지는 프레임이다', () => {
    const h = new MotionHistory();
    for (let i = 0; i < 5; i++) h.update(camera(0, 1.7, i * 0.9), []);
    expect(h.cut).toBe(false);
  });

  it('갑자기 몇 미터 순간이동하면(카메라 전환·리셋) 전환으로 본다', () => {
    const h = new MotionHistory();
    for (let i = 0; i < 5; i++) h.update(camera(0, 1.7, i * 0.9), []);
    h.update(camera(0, 1.7, 4 * 0.9 + 6), []);
    expect(h.cut).toBe(true);
    h.update(camera(0, 1.7, 4 * 0.9 + 6.9), []);
    expect(h.cut).toBe(false);
  });

  it('한 프레임에 크게 돌면 전환으로 본다', () => {
    const h = new MotionHistory();
    h.update(camera(0, 1.7, 0), []);
    h.update(camera(0, 1.7, 0.5), []);
    const c = camera(0, 1.7, 1.0);
    c.lookAt(10, 1.7, 1.0);
    c.updateMatrixWorld();
    h.update(c, []);
    expect(h.cut).toBe(true);
  });

  it('reset 뒤 첫 프레임은 전환이다', () => {
    const h = new MotionHistory();
    h.update(camera(0, 1.7, 0), []);
    h.update(camera(0, 1.7, 0.5), []);
    h.reset();
    h.update(camera(0, 1.7, 1.0), []);
    expect(h.cut).toBe(true);
  });
});

describe('MotionHistory 몸체 고르기', () => {
  it('첫 몸체(플레이어)는 항상 0번, 나머지는 가까운 순으로 최대 개수까지, 먼 것은 뺀다', () => {
    const h = new MotionHistory();
    const keys = [{}, {}, {}, {}, {}, {}];
    const list = [body(keys[0]!, 0, 0, 5), body(keys[1]!, 0, 0, 200), body(keys[2]!, 3, 0, 10), body(keys[3]!, 0, 0, 30), body(keys[4]!, -3, 0, 50), body(keys[5]!, 0, 0, 20)];
    const c = camera(0, 1.7, 0);
    h.update(c, list);
    expect(h.bodyCount).toBe(MAX_BODIES);
    const z = h.bodies.slice(0, h.bodyCount).map((b) => {
      // toLocal의 역 = 몸체 원점의 뷰 좌표 → 월드 z로 되돌려 어떤 몸체인지 확인
      const origin = new Vector3().applyMatrix4(new Matrix4().copy(b.toLocal).invert()).applyMatrix4(c.matrixWorld);
      return Math.round(origin.z);
    });
    expect(z).toEqual([5, 10, 20, 30]);
  });

  it('이전 기록이 없는 새 몸체(방금 바꿔 낀 차)는 카메라와 함께 움직인 것으로 본다(번지지 않음)', () => {
    const h = new MotionHistory();
    h.update(camera(0, 1.7, 0), []);
    const c = camera(0, 1.7, 1);
    h.update(c, [body({}, 0, 0, 8)]);
    const world = new Vector4(0.4, 0.5, 8, 1);
    const view = world.clone().applyMatrix4(c.matrixWorldInverse);
    const a = uv(view.clone().applyMatrix4(h.bodies[0]!.reproject));
    const now = uv(world.clone().applyMatrix4(viewProj(c)));
    expect(a[0]).toBeCloseTo(now[0], 6);
    expect(a[1]).toBeCloseTo(now[1], 6);
  });
});

describe('MotionHistory 플레이어 화면 사각형', () => {
  it('앞에 있는 차는 화면 안 사각형으로, 투영된 중심을 포함한다', () => {
    const h = new MotionHistory();
    const c = camera(0, 1.7, -5.6);
    h.update(c, [body({}, 0, 0, 0)]);
    const r = h.playerRect;
    expect(r.x).toBeGreaterThan(0.2);
    expect(r.z).toBeLessThan(0.8);
    expect(r.x).toBeLessThan(r.z);
    expect(r.y).toBeLessThan(r.w);
    const center = uv(new Vector4(0, 0.65, 0, 1).applyMatrix4(viewProj(c)));
    expect(center[0]).toBeGreaterThan(r.x);
    expect(center[0]).toBeLessThan(r.z);
    expect(center[1]).toBeGreaterThan(r.y);
    expect(center[1]).toBeLessThan(r.w);
  });

  it('차 일부가 카메라 뒤에 있으면 화면 전체로 본다', () => {
    const h = new MotionHistory();
    h.update(camera(0, 1.7, 0), [body({}, 0, 0, 0.5)]);
    expect(h.playerRect.toArray()).toEqual([0, 0, 1, 1]);
  });

  it('몸체가 없으면 화면 밖(빈 사각형)', () => {
    const h = new MotionHistory();
    h.update(camera(0, 1.7, 0), []);
    expect(h.playerRect.x).toBeGreaterThan(h.playerRect.z);
  });
});

describe('bodyBox', () => {
  it('불투명 메시만 루트 기준 상자로 모으고, 여유를 더하고, 바닥 가까이는 뺀다', () => {
    const root = new Group();
    root.position.set(50, 3, -20);
    root.rotation.y = 1.1;
    const shell = new Mesh(new BoxGeometry(2, 1.2, 4.4), new MeshBasicMaterial());
    shell.position.set(0, 0.6, 0.1);
    const shadow = new Mesh(new BoxGeometry(3, 0.01, 6), new MeshBasicMaterial({ transparent: true }));
    root.add(shell, shadow);
    root.updateMatrixWorld(true);
    const b = bodyBox(root, 0.1, 0.05);
    expect(b.min.x).toBeCloseTo(-1.1, 5);
    expect(b.max.x).toBeCloseTo(1.1, 5);
    expect(b.min.z).toBeCloseTo(-2.2 + 0.1 - 0.1, 5);
    expect(b.max.z).toBeCloseTo(2.2 + 0.1 + 0.1, 5);
    expect(b.min.y).toBeCloseTo(0.05, 5);
    expect(b.max.y).toBeCloseTo(1.3, 5);
  });

  it('투명해도 userData.treatAsOpaque인 메시(깊이를 쓰는 반투명한 차)는 상자에 넣는다', () => {
    const root = new Group();
    const ghost = new Mesh(new BoxGeometry(2, 1.2, 4.4), new MeshBasicMaterial({ transparent: true }));
    ghost.position.set(0, 0.6, 0);
    ghost.userData['treatAsOpaque'] = true;
    // 표시가 없는 투명 판(접지 그림자 등)은 여전히 뺀다.
    const shadow = new Mesh(new BoxGeometry(6, 0.01, 9), new MeshBasicMaterial({ transparent: true }));
    root.add(ghost, shadow);
    root.updateMatrixWorld(true);
    const b = bodyBox(root, 0.1, 0.05);
    expect(b.isEmpty()).toBe(false);
    expect(b.min.x).toBeCloseTo(-1.1, 5);
    expect(b.max.x).toBeCloseTo(1.1, 5);
    expect(b.max.z).toBeCloseTo(2.3, 5);
    expect(b.max.y).toBeCloseTo(1.3, 5);
  });

  it('표시 없는 투명 메시만 있으면 빈 상자', () => {
    const root = new Group();
    root.add(new Mesh(new BoxGeometry(2, 1, 4), new MeshBasicMaterial({ transparent: true })));
    root.updateMatrixWorld(true);
    expect(bodyBox(root).isEmpty()).toBe(true);
  });
});
