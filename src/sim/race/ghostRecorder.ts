import type { DriverInput } from '../vehicle/types';
import type { Vehicle } from '../vehicle/vehicle';
import { MOTION_EVERY, type InputChange, type InputLog, type MotionFrame } from './ghostTypes';

const TAU = Math.PI * 2;

function wrap(a: number): number {
  return a - TAU * Math.round(a / TAU);
}

export function frameOf(v: Vehicle): MotionFrame {
  return {
    x: v.x,
    y: v.y,
    z: v.z,
    yaw: wrap(v.yaw),
    nx: v.q.nx,
    nz: v.q.nz,
    bodyPitch: v.bodyPitch,
    bodyRoll: v.bodyRoll,
    steer: v.wheels[0]!.steer,
    speed: v.speed,
    brake: v.brake > 0.05,
    reverse: v.gearbox.gear === -1,
  };
}

function same(c: InputChange, i: DriverInput): boolean {
  return c.throttle === i.throttle && c.brake === i.brake && c.steer === i.steer && c.handbrake === i.handbrake && c.nitro === i.nitro && c.steerMode === i.steerMode;
}

/**
 * 기록 도전 한 판의 기록기: 출발 신호 순간 begin, 틱마다 onTick(SoloRun.tick 뒤).
 * 조작은 바뀐 틱만, 움직임은 begin + 틱 MOTION_EVERY개마다 남긴다.
 */
export class GhostRecorder {
  readonly motion: MotionFrame[] = [];
  private changes: InputChange[] = [];
  private recovers: number[] = [];
  private ticks = 0;

  begin(v: Vehicle): void {
    this.motion.length = 0;
    this.changes = [];
    this.recovers = [];
    this.ticks = 0;
    this.motion.push(frameOf(v));
  }

  /** tick = 방금 돈 틱의 번호(0부터, SoloRun.ticks − 1). */
  onTick(tick: number, input: DriverInput, recovered: boolean, v: Vehicle): void {
    const last = this.changes[this.changes.length - 1];
    if (!last || !same(last, input)) {
      this.changes.push({ tick, throttle: input.throttle, brake: input.brake, steer: input.steer, handbrake: input.handbrake, nitro: input.nitro, steerMode: input.steerMode });
    }
    if (recovered) this.recovers.push(tick);
    this.ticks = tick + 1;
    if (this.ticks % MOTION_EVERY === 0) this.motion.push(frameOf(v));
  }

  log(): InputLog {
    return { changes: this.changes.slice(), recovers: this.recovers.slice(), ticks: this.ticks };
  }
}
