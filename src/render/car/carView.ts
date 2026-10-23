import { Group, Matrix4, Quaternion, Vector3, type Material, type MeshStandardMaterial, type Object3D } from 'three';
import type { Vehicle } from '../../sim/vehicle/vehicle';

/** 차 모델의 움직이는 부분. 모델은 +Z가 전방, +X가 왼쪽, 원점은 바닥 중앙. */
export interface CarModel {
  root: Group;
  /** 서스펜션 위 차체(피치·롤 적용). */
  body: Group;
  /** FL, FR, RL, RR 순서. 각 바퀴는 회전축이 X인 그룹. */
  wheels: Object3D[];
  brakeLight: MeshStandardMaterial;
  headLight: MeshStandardMaterial;
  materials: Material[];
}

export interface Pose {
  x: number;
  y: number;
  z: number;
  yaw: number;
}

const up = new Vector3();
const fwd = new Vector3();
const left = new Vector3();
const basis = new Matrix4();
const q = new Quaternion();

/** 시뮬레이션 상태를 모델 변환으로 옮긴다(이전·현재 스텝 사이 보간). */
export class CarView {
  readonly model: CarModel;
  private readonly wheelBaseY: number[];

  constructor(model: CarModel) {
    this.model = model;
    this.wheelBaseY = model.wheels.map((w) => w.position.y);
  }

  update(v: Vehicle, prev: Pose, alpha: number): void {
    const root = this.model.root;
    const x = prev.x + (v.x - prev.x) * alpha;
    const y = prev.y + (v.y - prev.y) * alpha;
    const z = prev.z + (v.z - prev.z) * alpha;
    let dyaw = v.yaw - prev.yaw;
    if (dyaw > Math.PI) dyaw -= Math.PI * 2;
    if (dyaw < -Math.PI) dyaw += Math.PI * 2;
    const yaw = prev.yaw + dyaw * alpha;
    root.position.set(x, y, z);

    // 노면 법선에 맞춰 기울이고, 그 위에서 yaw 방향을 본다.
    const g = v.q;
    up.set(g.nx, g.ny, g.nz).normalize();
    fwd.set(Math.sin(yaw), 0, Math.cos(yaw));
    fwd.addScaledVector(up, -fwd.dot(up)).normalize();
    left.crossVectors(up, fwd).normalize();
    basis.makeBasis(left, up, fwd);
    q.setFromRotationMatrix(basis);
    root.quaternion.slerp(q, v.airborne ? 0.05 : 1);

    const body = this.model.body;
    body.rotation.set(-v.bodyPitch, 0, v.bodyRoll, 'YXZ');

    for (let i = 0; i < 4; i++) {
      const w = v.wheels[i]!;
      const obj = this.model.wheels[i]!;
      obj.rotation.set(w.spin, w.steer, 0, 'YXZ');
      obj.position.y = this.wheelBaseY[i]! + Math.max(-0.06, Math.min(0.06, -w.compression * 0.5));
    }
    this.model.brakeLight.emissiveIntensity = v.brake > 0.05 ? 6 : 1.2;
  }
}

export function emptyGroup(): Group {
  return new Group();
}
