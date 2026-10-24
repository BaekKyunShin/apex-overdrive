import { angleDelta, clamp, damp, smoothstep } from '../../core/math';

export interface ChaseConfig {
  distance: number;
  height: number;
  lookHeight: number;
  lookAhead: number;
  /** 속도(m/s)당 늘어나는 거리. */
  distancePerSpeed: number;
  fovBase: number;
  fovMax: number;
  /** 이 속도(m/s)에서 fovMax에 도달. */
  fovSpeed: number;
  nitroKick: number;
  posLambda: number;
  heightLambda: number;
  yawLambda: number;
  /** 드리프트 때 카메라가 차 방향 대신 진행 방향을 따르는 비율. */
  velocityBlend: number;
  /** 횡G 1g당 바깥쪽으로 밀리는 거리(m). */
  lateralShift: number;
  /** 횡G 1g당 기울어지는 각(rad). */
  rollPerG: number;
  shakeAmount: number;
  /** 종가속 1m/s²당 뒤로 밀리는 거리(m, 최대 ±1.2). */
  accelPull: number;
}

/**
 * 상용 레이싱 게임식 추적 카메라: 속도가 오르면 시야각을 크게 넓히면서 카메라는 조금 다가붙어(돌리 줌)
 * 배경이 쏟아지는 느낌을 주고, 코너에서는 원심력 쪽으로 기울고, 가속하면 뒤로 밀린다.
 */
export const DEFAULT_CHASE: ChaseConfig = {
  distance: 5.6,
  height: 1.7,
  lookHeight: 1.0,
  lookAhead: 5,
  distancePerSpeed: -0.008,
  fovBase: 62,
  fovMax: 92,
  fovSpeed: 72,
  nitroKick: 8,
  posLambda: 10,
  heightLambda: 6,
  yawLambda: 8,
  velocityBlend: 0.45,
  lateralShift: 0.5,
  rollPerG: 0.032,
  shakeAmount: 0.06,
  accelPull: 0.12,
};

export interface CameraTarget {
  x: number;
  y: number;
  z: number;
  yaw: number;
  vx: number;
  vz: number;
  speed: number;
  /** 차 기준 횡가속도(m/s², 왼쪽 +). */
  accelLat: number;
  /** 차 기준 종가속도(m/s², 가속 +). 없으면 0. */
  accelLong?: number;
  nitro: boolean;
  /** 추가 흔들림 세기(연석·충돌·착지, 0~1.5). */
  shake: number;
  /** 순간 시야각 반동(도, 니트로 켜는 순간). 빠르게 따라가고 0이 되면 돌아온다. */
  fovKick?: number;
}

function noise(t: number): number {
  return (Math.sin(t) + Math.sin(t * 2.31 + 1.7) * 0.6 + Math.sin(t * 5.13 + 0.3) * 0.3) / 1.9;
}

/** 3인칭 추적 카메라(순수 계산). 렌더 쪽에서 position·look·fov·roll을 THREE 카메라에 적용한다. */
export class ChaseCamera {
  readonly position = { x: 0, y: 0, z: 0 };
  readonly look = { x: 0, y: 0, z: 1 };
  readonly shakeOffset = { x: 0, y: 0 };
  fov: number;
  roll = 0;
  private readonly cfg: ChaseConfig;
  private camYaw = 0;
  private nitroBlend = 0;
  private latG = 0;
  private pull = 0;
  private kick = 0;
  /** 차 기준 카메라 오프셋(감쇠 대상). 절대 위치를 감쇠하면 속도만큼 지연이 쌓인다. */
  private readonly offset = { x: 0, z: 0 };
  private time = 0;
  private ready = false;

  constructor(cfg: ChaseConfig) {
    this.cfg = cfg;
    this.fov = cfg.fovBase;
  }

  private goalYaw(t: CameraTarget): number {
    const sp = Math.abs(t.speed);
    if (sp < 3 || t.speed < 0) return t.yaw;
    const velYaw = Math.atan2(t.vx, t.vz);
    return t.yaw + angleDelta(t.yaw, velYaw) * this.cfg.velocityBlend * smoothstep(3, 15, sp);
  }

  /** 보간 없이 즉시 제자리로(레이스 시작·리셋). */
  snap(t: CameraTarget): void {
    this.camYaw = this.goalYaw(t);
    this.latG = 0;
    this.roll = 0;
    this.pull = 0;
    this.kick = 0;
    const d = this.cfg.distance + this.cfg.distancePerSpeed * Math.abs(t.speed);
    this.offset.x = -Math.sin(this.camYaw) * d;
    this.offset.z = -Math.cos(this.camYaw) * d;
    this.position.x = t.x + this.offset.x;
    this.position.y = t.y + this.cfg.height;
    this.position.z = t.z + this.offset.z;
    this.ready = true;
    this.update(0, t);
  }

  update(dt: number, t: CameraTarget): void {
    if (!this.ready) this.snap(t);
    const cfg = this.cfg;
    this.time += dt;
    const sp = Math.abs(t.speed);
    this.camYaw += angleDelta(this.camYaw, this.goalYaw(t)) * (1 - Math.exp(-cfg.yawLambda * dt));
    const fx = Math.sin(this.camYaw);
    const fz = Math.cos(this.camYaw);
    const lx = Math.cos(this.camYaw);
    const lz = -Math.sin(this.camYaw);
    this.latG = damp(this.latG, t.accelLat / 9.81, 5, dt);

    this.pull = damp(this.pull, clamp((t.accelLong ?? 0) * cfg.accelPull, -1.2, 1.2), 3, dt);
    const dist = cfg.distance + cfg.distancePerSpeed * sp + this.pull;
    const side = -this.latG * cfg.lateralShift;
    this.offset.x = damp(this.offset.x, -fx * dist + lx * side, cfg.posLambda, dt);
    this.offset.z = damp(this.offset.z, -fz * dist + lz * side, cfg.posLambda, dt);
    this.position.x = t.x + this.offset.x;
    this.position.y = damp(this.position.y, t.y + cfg.height, cfg.heightLambda, dt);
    this.position.z = t.z + this.offset.z;
    this.look.x = t.x + fx * cfg.lookAhead;
    this.look.y = t.y + cfg.lookHeight;
    this.look.z = t.z + fz * cfg.lookAhead;

    this.roll = damp(this.roll, -this.latG * cfg.rollPerG, 6, dt);
    this.nitroBlend = damp(this.nitroBlend, t.nitro ? 1 : 0, 4, dt);
    this.kick = damp(this.kick, t.fovKick ?? 0, 25, dt);
    this.fov = cfg.fovBase + (cfg.fovMax - cfg.fovBase) * smoothstep(0, cfg.fovSpeed, sp) + cfg.nitroKick * this.nitroBlend + this.kick;

    const intensity = clamp(t.shake + smoothstep(55, 95, sp) * 0.25, 0, 1.5);
    if (intensity <= 0) {
      this.shakeOffset.x = 0;
      this.shakeOffset.y = 0;
    } else {
      this.shakeOffset.x = noise(this.time * 13.1) * cfg.shakeAmount * intensity;
      this.shakeOffset.y = noise(this.time * 17.3 + 4.7) * cfg.shakeAmount * intensity;
    }
  }
}
