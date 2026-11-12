import { Box3, Matrix4, Vector3, type Mesh, type Object3D } from 'three';

/**
 * 실사 차 모델에서 바퀴를 찾아 맞출 때 쓰는 계산(modelCar.ts의 autoWheels·loadRig).
 * - 경계상자는 정점으로 잰다: 받은 모델의 바퀴는 축 둘레로 굴려 놓았거나 꺾어 놓은 것이 있어,
 *   three 기본(상자 모서리 8개를 돌리는 방식)으로 재면 실제보다 커진다 → 차가 뜨고 바퀴 반지름·중심이 틀린다.
 * - 바퀴 축 방향은 타이어 정점이 퍼진 모양에서 구한다(가장 납작한 쪽 = 축).
 */

const v = new Vector3();

/** 정점 하나하나로 잰 경계상자(월드 좌표). 부품들의 월드 행렬은 미리 갱신돼 있어야 한다. */
export function preciseBox(parts: readonly Object3D[], out = new Box3()): Box3 {
  out.makeEmpty();
  for (const part of parts) {
    part.traverse((o) => {
      const mesh = o as Mesh;
      if (!mesh.isMesh) return;
      const pos = mesh.geometry.getAttribute('position');
      if (!pos) return;
      for (let i = 0; i < pos.count; i++) out.expandByPoint(v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld));
    });
  }
  return out;
}

/** 부품들의 정점(월드 좌표)을 x, y, z 순서로 out 뒤에 붙인다. */
export function collectPoints(parts: readonly Object3D[], out: number[] = []): number[] {
  for (const part of parts) {
    part.traverse((o) => {
      const mesh = o as Mesh;
      if (!mesh.isMesh) return;
      const pos = mesh.geometry.getAttribute('position');
      if (!pos) return;
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
        out.push(v.x, v.y, v.z);
      }
    });
  }
  return out;
}

/**
 * 바퀴 축 방향(단위벡터, 부호는 정해지지 않음): 정점(x, y, z 나열)이 가장 좁게 퍼진 방향.
 * 타이어는 폭이 지름보다 작은 회전체라, 공분산 행렬의 가장 작은 고유값 쪽이 축이다(야코비 회전으로 푼다).
 */
export function axleOf(points: ArrayLike<number>): Vector3 {
  const n = Math.floor(points.length / 3);
  const mean = [0, 0, 0];
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) mean[k]! += points[i * 3 + k]! / n;
  // 대칭 행렬 a(공분산)와 고유벡터 열 e
  const a = [0, 0, 0, 0, 0, 0, 0, 0, 0];
  for (let i = 0; i < n; i++) {
    for (let r = 0; r < 3; r++) {
      const dr = points[i * 3 + r]! - mean[r]!;
      for (let c = 0; c < 3; c++) a[r * 3 + c]! += dr * (points[i * 3 + c]! - mean[c]!);
    }
  }
  const e = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  for (let sweep = 0; sweep < 32; sweep++) {
    const off = a[1]! * a[1]! + a[2]! * a[2]! + a[5]! * a[5]!;
    const diag = a[0]! * a[0]! + a[4]! * a[4]! + a[8]! * a[8]!;
    if (off <= diag * 1e-24) break;
    for (let p = 0; p < 2; p++) {
      for (let q = p + 1; q < 3; q++) {
        const apq = a[p * 3 + q]!;
        if (apq === 0) continue;
        const theta = (a[q * 3 + q]! - a[p * 3 + p]!) / (2 * apq);
        const t = (theta < 0 ? -1 : 1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1));
        const c = 1 / Math.sqrt(t * t + 1);
        const s = t * c;
        for (let k = 0; k < 3; k++) {
          const kp = a[k * 3 + p]!;
          const kq = a[k * 3 + q]!;
          a[k * 3 + p] = c * kp - s * kq;
          a[k * 3 + q] = s * kp + c * kq;
        }
        for (let k = 0; k < 3; k++) {
          const pk = a[p * 3 + k]!;
          const qk = a[q * 3 + k]!;
          a[p * 3 + k] = c * pk - s * qk;
          a[q * 3 + k] = s * pk + c * qk;
        }
        for (let k = 0; k < 3; k++) {
          const kp = e[k * 3 + p]!;
          const kq = e[k * 3 + q]!;
          e[k * 3 + p] = c * kp - s * kq;
          e[k * 3 + q] = s * kp + c * kq;
        }
      }
    }
  }
  let min = 0;
  for (let k = 1; k < 3; k++) if (a[k * 4]! < a[min * 4]!) min = k;
  return new Vector3(e[min]!, e[3 + min]!, e[6 + min]!).normalize();
}

/**
 * 꺾인 바퀴를 펴는 Y축 회전각(rad): 이만큼 돌리면 축의 수평 성분이 차의 가로축과 나란해진다.
 * longIsZ = 차가 z 방향으로 길다(가로 = x). 캠버(축의 위아래 기울기)는 건드리지 않는다.
 */
export function unsteerAngle(axle: Vector3, longIsZ: boolean): number {
  const side = longIsZ ? axle.x : axle.z;
  const s = side < 0 ? -1 : 1;
  return longIsZ ? Math.atan2(s * axle.z, s * axle.x) : Math.atan2(-s * axle.x, s * axle.z);
}

/** 이 각(rad)보다 많이 꺾여 있어야 꺾은 자세로 본다(그 아래는 토·측정 잡음). */
const STEER_POSE_MIN = (4 * Math.PI) / 180;

/**
 * 한 축(앞 또는 뒤)의 두 바퀴가 같은 쪽으로 뚜렷이 꺾여 있는가: 바퀴를 꺾은 자세로 만든 모델이다.
 * 그대로 쓰면 직진 중에도 바퀴가 꺾여 보이고, 굴릴 때 축이 어긋나 바퀴가 비틀거린다.
 */
export function isSteerPose(yawA: number, yawB: number): boolean {
  return yawA * yawB > 0 && Math.min(Math.abs(yawA), Math.abs(yawB)) > STEER_POSE_MIN;
}

const turn = new Matrix4();
const tmp = new Matrix4();

/** 부품을 월드의 한 점(center)을 지나는 수직축 둘레로 angle(rad)만큼 돌린다(부모 변환은 그대로). */
export function turnAboutY(part: Object3D, center: Vector3, angle: number): void {
  part.updateWorldMatrix(true, false);
  turn
    .makeTranslation(center.x, center.y, center.z)
    .multiply(tmp.makeRotationY(angle))
    .multiply(tmp.makeTranslation(-center.x, -center.y, -center.z))
    .multiply(part.matrixWorld);
  if (part.parent) turn.premultiply(tmp.copy(part.parent.matrixWorld).invert());
  turn.decompose(part.position, part.quaternion, part.scale);
  part.updateMatrixWorld(true);
}

/**
 * 부품이 타이어 원통 안에 들어 있는가(림·디스크·캘리퍼 등 바퀴와 같이 움직일 부품).
 * radial·lateral = 부품 중심이 바퀴 중심에서 떨어진 거리(반지름 방향·축 방향), diameter = 부품의 반지름 방향 크기.
 */
export function insideWheel(part: { radial: number; lateral: number; diameter: number }, wheel: { radius: number; halfWidth: number }): boolean {
  const r = wheel.radius;
  return part.radial <= r * 0.9 && part.lateral <= wheel.halfWidth + r * 0.35 && part.diameter <= r * 2.2;
}

/** 브레이크 캘리퍼 재질인가(바퀴와 같이 조향되지만 구르지는 않는다). 모델에 따라 caliper·calliper 두 철자가 쓰인다. */
export function isCaliper(materialName: string): boolean {
  return /call?ip/i.test(materialName);
}
