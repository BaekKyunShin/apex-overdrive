import { MARK_M, SIM_STEP } from '../step';
import { MOTION_EVERY, type MotionFrame } from './ghostTypes';

const PERIOD_MS = MOTION_EVERY * SIM_STEP * 1000;
/**
 * 끝 프레임 뒤로 위치를 이어 가는 최대 시간(ms). 움직임은 4틱마다라 마지막 프레임이 결승선 2m쯤 앞일 수 있다 —
 * 그대로 세우면 결승선 앞에서 멈춘 것처럼 보인다.
 */
const EXTRAPOLATE_MS = 1000;
const TAU = Math.PI * 2;

export interface GhostPose {
  x: number;
  y: number;
  z: number;
  yaw: number;
  nx: number;
  ny: number;
  nz: number;
  bodyPitch: number;
  bodyRoll: number;
  steer: number;
  speed: number;
  brake: boolean;
  reverse: boolean;
}

export function createGhostPose(): GhostPose {
  return { x: 0, y: 0, z: 0, yaw: 0, nx: 0, ny: 1, nz: 0, bodyPitch: 0, bodyRoll: 0, steer: 0, speed: 0, brake: false, reverse: false };
}

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/** 저장된 기록 하나의 재생: 출발 신호 뒤 시각 → 자세, 출발선 기준 거리 → 그 거리를 지난 시각. */
export class GhostPlayback {
  readonly lapMs: number;
  private readonly frames: readonly MotionFrame[];
  private readonly marks: ArrayLike<number>;
  /** 마지막 움직임 프레임의 시각(ms). */
  private readonly endMs: number;

  constructor(frames: readonly MotionFrame[], marks: ArrayLike<number>, lapMs: number) {
    if (frames.length === 0) throw new Error('움직임 기록이 비었다');
    this.frames = frames;
    this.marks = marks;
    this.lapMs = lapMs;
    this.endMs = (frames.length - 1) * PERIOD_MS;
  }

  /** 출발 신호 뒤 tMs(ms)의 자세. 0 전이면 첫 자세, 끝 뒤 1초까지는 위치만 이어 가고 그 뒤로는 멈춘다. */
  poseAt(tMs: number, out: GhostPose): GhostPose {
    const last = this.frames.length - 1;
    const k = Math.max(0, Math.min(last, tMs / PERIOD_MS));
    const i = Math.min(last, Math.floor(k));
    const j = Math.min(last, i + 1);
    const t = k - i;
    const a = this.frames[i]!;
    const b = this.frames[j]!;
    out.x = lerp(a.x, b.x, t);
    out.y = lerp(a.y, b.y, t);
    out.z = lerp(a.z, b.z, t);
    let dyaw = b.yaw - a.yaw;
    dyaw -= TAU * Math.round(dyaw / TAU);
    out.yaw = a.yaw + dyaw * t;
    out.nx = lerp(a.nx, b.nx, t);
    out.nz = lerp(a.nz, b.nz, t);
    out.ny = Math.sqrt(Math.max(0, 1 - out.nx * out.nx - out.nz * out.nz));
    out.bodyPitch = lerp(a.bodyPitch, b.bodyPitch, t);
    out.bodyRoll = lerp(a.bodyRoll, b.bodyRoll, t);
    out.steer = lerp(a.steer, b.steer, t);
    out.speed = lerp(a.speed, b.speed, t);
    out.brake = t < 0.5 ? a.brake : b.brake;
    out.reverse = t < 0.5 ? a.reverse : b.reverse;
    // 끝을 넘으면(위에서 마지막 프레임 그대로) 위치만 마지막 두 프레임의 속도로 잠깐 이어 간다.
    const over = Math.min(tMs - this.endMs, EXTRAPOLATE_MS) / PERIOD_MS;
    if (over > 0 && last > 0) {
      const p = this.frames[last - 1]!;
      out.x += (b.x - p.x) * over;
      out.y += (b.y - p.y) * over;
      out.z += (b.z - p.z) * over;
    }
    return out;
  }

  /**
   * 반투명한 차의 불투명도 배수: 끝 프레임까지 1, 위치를 이어 가는 1초 동안 1 → 0으로 줄고 그 뒤 0.
   * 결승선 너머에 멈춰 선 채로 남지 않고 사라진다. 시각이 NaN이면 0.
   */
  fadeAt(tMs: number): number {
    const f = 1 - (tMs - this.endMs) / EXTRAPOLATE_MS;
    return f >= 1 ? 1 : f > 0 ? f : 0;
  }

  /** 출발선 기준 거리 d(m)를 처음 지난 시각(ms). 표지 밖이면 undefined. */
  timeAt(d: number): number | undefined {
    const k = d / MARK_M;
    const n = this.marks.length;
    if (!(k >= 0) || k > n - 1) return undefined;
    const i = Math.min(n - 1, Math.floor(k));
    const j = Math.min(n - 1, i + 1);
    return lerp(this.marks[i]!, this.marks[j]!, k - i);
  }

  /**
   * 출발선에서 k번째 10m 표지(k × MARK_M)를 처음 지난 시각(ms). 없는 표지면 undefined.
   * 시간 차는 같은 SoloRun 코드가 남긴 표지끼리 견준다 — 똑같이 달리면 표지마다 정확히 0.
   */
  markAt(k: number): number | undefined {
    return Number.isInteger(k) && k >= 0 && k < this.marks.length ? this.marks[k] : undefined;
  }
}
