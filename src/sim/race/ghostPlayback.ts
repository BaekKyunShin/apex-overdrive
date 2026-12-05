import { SOLO_MARK, SOLO_STEP } from './soloRun';
import { MOTION_EVERY, type MotionFrame } from './ghostTypes';

const PERIOD_MS = MOTION_EVERY * SOLO_STEP * 1000;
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

  constructor(frames: readonly MotionFrame[], marks: ArrayLike<number>, lapMs: number) {
    if (frames.length === 0) throw new Error('움직임 기록이 비었다');
    this.frames = frames;
    this.marks = marks;
    this.lapMs = lapMs;
  }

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
    return out;
  }

  /** 출발선 기준 거리 d(m)를 처음 지난 시각(ms). 표지 밖이면 undefined. */
  timeAt(d: number): number | undefined {
    const k = d / SOLO_MARK;
    const n = this.marks.length;
    if (!(k >= 0) || k > n - 1) return undefined;
    const i = Math.min(n - 1, Math.floor(k));
    const j = Math.min(n - 1, i + 1);
    return lerp(this.marks[i]!, this.marks[j]!, k - i);
  }

  /** 시간 차(ms) = 지금 시각 − 이 기록이 같은 거리를 지난 시각. 음수 = 앞섬. */
  gapMs(distance: number, nowMs: number): number | undefined {
    const at = this.timeAt(distance);
    return at === undefined ? undefined : nowMs - at;
  }
}
