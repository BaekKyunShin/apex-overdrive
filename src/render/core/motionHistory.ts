import { Box3, Matrix4, Vector3, Vector4, type InstancedMesh, type Mesh, type Object3D } from 'three';

/**
 * 카메라 모션 블러의 CPU 쪽 계산(그래픽 없이 시험 가능).
 * 화면 픽셀의 깊이로 현재 뷰 공간 위치를 되살린 뒤, 이 행렬들로 "지난 프레임에 그 점이 화면 어디에 있었나"를 구한다.
 * - 세계(멈춘 물체): 현재 뷰 → 월드 → 지난 프레임 클립.
 * - 몸체(차): 현재 뷰 → 차 로컬 → 지난 프레임의 차 자세로 월드 → 지난 프레임 클립. 카메라가 따라가는 플레이어 차는 거의 0.
 */

/** 따로 움직임을 계산하는 몸체 수: 플레이어 + 가까운 상대 3대. */
export const MAX_BODIES = 4;

export interface TrackedBody {
  /** 지난 프레임 행렬을 찾는 열쇠(보통 차 루트 객체). */
  readonly key: object;
  /** 현재 월드 행렬. */
  readonly matrixWorld: Matrix4;
  /** 몸체 로컬 좌표의 상자(여유 포함). */
  readonly box: Box3;
}

export interface BodyMotion {
  /** 현재 뷰 공간 → 몸체 로컬. */
  readonly toLocal: Matrix4;
  /** 현재 뷰 공간 → 지난 프레임 클립 공간(몸체에 붙은 점). */
  readonly reproject: Matrix4;
  readonly center: Vector3;
  readonly half: Vector3;
}

export interface CameraLike {
  readonly projectionMatrix: Matrix4;
  readonly matrixWorld: Matrix4;
  readonly matrixWorldInverse: Matrix4;
}

export interface MotionHistoryOptions {
  /** 이보다 먼 상대 차는 따로 계산하지 않는다(m). */
  maxDistance: number;
  /** 한 프레임 회전이 이 각(rad)을 넘으면 화면 전환으로 본다. */
  cutAngle: number;
  /**
   * 플레이어 차(0번)가 카메라와 어긋나 움직인 만큼 중 번지게 할 비율(0~1).
   * 추적 카메라가 살짝 늦게 따라가 생기는 움직임까지 다 번지면 내 차가 흐려 보여서 줄인다.
   */
  playerResidual: number;
}

const DEFAULT_OPTIONS: MotionHistoryOptions = { maxDistance: 90, cutAngle: (25 * Math.PI) / 180, playerResidual: 0.3 };

const camPos = new Vector3();
const camFwd = new Vector3();
const bodyPos = new Vector3();
const viewProj = new Matrix4();
const invModel = new Matrix4();
const corner = new Vector4();
const local = new Vector3();

export class MotionHistory {
  /** 현재 뷰 공간 → 지난 프레임 클립 공간(멈춰 있는 세계). */
  readonly worldReproject = new Matrix4();
  readonly bodies: readonly BodyMotion[] = Array.from({ length: MAX_BODIES }, () => ({
    toLocal: new Matrix4(),
    reproject: new Matrix4(),
    center: new Vector3(),
    half: new Vector3(),
  }));
  bodyCount = 0;
  /** 첫 몸체(플레이어 차)를 덮는 화면 사각형(uv 최소 x·y, 최대 x·y). 없으면 빈 사각형. */
  readonly playerRect = new Vector4(2, 2, -1, -1);
  /** 첫 프레임·순간이동·급회전: 이번 프레임은 블러를 쓰면 안 된다. */
  cut = true;
  private readonly opts: MotionHistoryOptions;
  private readonly prevViewProj = new Matrix4();
  private readonly prevProj = new Matrix4();
  private readonly prevPos = new Vector3();
  private readonly prevFwd = new Vector3();
  private prevStep = 0;
  private hasPrev = false;
  private prevModels = new WeakMap<object, Matrix4>();
  private readonly order: number[] = [];
  private readonly dist: number[] = [];

  constructor(opts: Partial<MotionHistoryOptions> = {}) {
    this.opts = { ...DEFAULT_OPTIONS, ...opts };
  }

  /** 기록을 지운다(다음 프레임은 전환). */
  reset(): void {
    this.hasPrev = false;
    this.prevStep = 0;
    this.prevModels = new WeakMap();
  }

  /** 렌더 직후(행렬이 이번 프레임 값일 때) 한 번 부른다. bodies[0]은 플레이어 차. */
  update(camera: CameraLike, bodies: readonly TrackedBody[]): void {
    camPos.setFromMatrixPosition(camera.matrixWorld);
    camFwd.set(0, 0, -1).transformDirection(camera.matrixWorld);
    if (!this.hasPrev) {
      this.cut = true;
      this.prevStep = 0;
    } else {
      const step = camPos.distanceTo(this.prevPos);
      const turned = camFwd.dot(this.prevFwd) < Math.cos(this.opts.cutAngle);
      // 평소 이동량의 몇 배를 한 번에 건너뛰면 카메라 전환·리셋이다.
      this.cut = turned || step > Math.max(this.prevStep * 3, 1.5) + 1;
      this.prevStep = step;
    }
    viewProj.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    // 전환 프레임에는 "움직임 없음"(지난 프레임 = 지금)으로 둔다.
    const prevVP = this.cut ? viewProj : this.prevViewProj;
    const prevProj = this.cut || !this.hasPrev ? camera.projectionMatrix : this.prevProj;
    this.worldReproject.multiplyMatrices(prevVP, camera.matrixWorld);

    this.selectBodies(bodies);
    for (let k = 0; k < this.bodyCount; k++) {
      const b = bodies[this.order[k]!]!;
      const out = this.bodies[k]!;
      invModel.copy(b.matrixWorld).invert();
      out.toLocal.multiplyMatrices(invModel, camera.matrixWorld);
      const prev = this.prevModels.get(b.key);
      if (prev && !this.cut) {
        // 지난 프레임 클립 = prevVP · prevModel · model⁻¹ · cameraWorld · (현재 뷰 위치)
        out.reproject.multiplyMatrices(prevVP, prev).multiply(out.toLocal);
        if (k === 0 && this.order[0] === 0) lerpMatrix(out.reproject, prevProj, out.reproject, this.opts.playerResidual);
      } else {
        // 처음 보는 몸체(방금 바꿔 낀 차): 카메라와 함께 움직였다고 본다(번지지 않게).
        out.reproject.copy(prevProj);
      }
      b.box.getCenter(out.center);
      b.box.getSize(out.half).multiplyScalar(0.5);
    }
    for (const b of bodies) {
      const m = this.prevModels.get(b.key);
      if (m) m.copy(b.matrixWorld);
      else this.prevModels.set(b.key, b.matrixWorld.clone());
    }
    this.updatePlayerRect(bodies[0]);

    this.prevViewProj.copy(viewProj);
    this.prevProj.copy(camera.projectionMatrix);
    this.prevPos.copy(camPos);
    this.prevFwd.copy(camFwd);
    this.hasPrev = true;
  }

  /** 0번(플레이어)은 항상, 나머지는 가까운 순으로 최대 개수까지(먼 것은 뺀다). */
  private selectBodies(bodies: readonly TrackedBody[]): void {
    const order = this.order;
    const dist = this.dist;
    order.length = 0;
    dist.length = bodies.length;
    for (let i = 0; i < bodies.length; i++) {
      bodyPos.setFromMatrixPosition(bodies[i]!.matrixWorld);
      dist[i] = bodyPos.distanceTo(camPos);
      if (i === 0 || dist[i]! <= this.opts.maxDistance) order.push(i);
    }
    const first = order[0] === 0 ? order.shift() : undefined;
    order.sort((a, b) => dist[a]! - dist[b]!);
    if (first !== undefined) order.unshift(first);
    order.length = Math.min(order.length, MAX_BODIES);
    this.bodyCount = order.length;
  }

  /** 플레이어 상자 8꼭짓점을 화면에 투영한 사각형. 일부가 카메라 뒤면 화면 전체. */
  private updatePlayerRect(player: TrackedBody | undefined): void {
    const r = this.playerRect;
    if (!player || player.box.isEmpty()) {
      r.set(2, 2, -1, -1);
      return;
    }
    r.set(Infinity, Infinity, -Infinity, -Infinity);
    const { min, max } = player.box;
    for (let i = 0; i < 8; i++) {
      local.set(i & 1 ? max.x : min.x, i & 2 ? max.y : min.y, i & 4 ? max.z : min.z).applyMatrix4(player.matrixWorld);
      corner.set(local.x, local.y, local.z, 1).applyMatrix4(viewProj);
      if (corner.w < 0.05) {
        r.set(0, 0, 1, 1);
        return;
      }
      const u = (corner.x / corner.w) * 0.5 + 0.5;
      const v = (corner.y / corner.w) * 0.5 + 0.5;
      r.set(Math.min(r.x, u), Math.min(r.y, v), Math.max(r.z, u), Math.max(r.w, v));
    }
    r.set(r.x - 0.01, r.y - 0.01, r.z + 0.01, r.w + 0.01);
  }
}

/** out = a + (b − a)·t (원소별). 같은 점에 곱하면 두 클립 위치 사이를 잇는다. */
function lerpMatrix(out: Matrix4, a: Matrix4, b: Matrix4, t: number): void {
  const o = out.elements;
  const x = a.elements;
  const y = b.elements;
  for (let i = 0; i < 16; i++) o[i] = x[i]! + (y[i]! - x[i]!) * t;
}

/**
 * 상자에 넣을 메시: 불투명 재질, 또는 투명해도 `userData.treatAsOpaque`인 메시(깊이를 쓰는 반투명한 차 — 그 깊이가
 * 화면 깊이 버퍼에 남으므로 차와 같이 움직이게 해야 멈춘 세계로 번지지 않는다).
 */
function solid(mesh: Mesh): boolean {
  if (mesh.userData['treatAsOpaque'] === true) return true;
  const m = mesh.material;
  return Array.isArray(m) ? m.some((x) => !x.transparent) : !m.transparent;
}

/**
 * 몸체(차) 루트 기준 상자: 보이는 불투명 메시(와 treatAsOpaque 메시)만 모아 여유를 더한다. 접지 그림자 같은 투명 판은 뺀다.
 * 바닥 가까운 부분(floor 아래)은 노면과 함께 흐르는 게 맞으므로 상자에서 뺀다.
 */
export function bodyBox(root: Object3D, margin = 0.12, floor = 0.04): Box3 {
  root.updateWorldMatrix(true, true);
  const inv = new Matrix4().copy(root.matrixWorld).invert();
  const out = new Box3();
  const box = new Box3();
  const m = new Matrix4();
  root.traverse((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh || !mesh.visible || !solid(mesh)) return;
    const inst = mesh as unknown as InstancedMesh;
    if (inst.isInstancedMesh) {
      inst.computeBoundingBox();
      box.copy(inst.boundingBox!);
    } else {
      if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
      box.copy(mesh.geometry.boundingBox!);
    }
    out.union(box.applyMatrix4(m.multiplyMatrices(inv, mesh.matrixWorld)));
  });
  if (out.isEmpty()) return out;
  out.expandByScalar(margin);
  out.min.y = Math.max(out.min.y, floor);
  return out;
}
