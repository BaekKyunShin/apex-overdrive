import { clamp } from '../../core/math';
import type { Track } from '../track/track';
import { steadyStateLateralG } from '../vehicle/calibrate';
import { GRAVITY } from '../vehicle/params';
import type { DriverInput } from '../vehicle/types';
import type { Vehicle } from '../vehicle/vehicle';
import { purePursuitSteer } from './purePursuit';
import { speedProfile, type RacingLine } from './racingLine';

export interface AiOptions {
  /** 실력: 목표 속도 배수(0.8 느림 ~ 1 한계). */
  pace: number;
  /** 차마다 다른 버릇(추월 방향 등)을 정하는 시드. */
  seed?: number;
  /** 날씨 그립 배수. */
  gripScale?: number;
}

/** 앞차를 의식하는 거리(m)와 차선 간격(m). */
const LOOK_TRAFFIC = 38;
const LANE_GAP = 3.3;

/**
 * AI 운전자: 레이싱 라인을 앞을 보며 따라가고(조향), 차에 맞춘 목표 속도로 가속·제동하며,
 * 앞차가 느리면 옆으로 비켜 추월하고 막히면 속도를 맞춘다. 사람과 같은 입력만 만든다.
 */
export class AiDriver {
  /** 레이싱 라인에서 옆으로 비킨 거리(m, 왼쪽 +). */
  lane = 0;
  private laneTarget = 0;
  private readonly track: Track;
  private readonly line: RacingLine;
  private readonly vehicle: Vehicle;
  private readonly pace: number;
  private readonly speed: Float32Array;
  private readonly sideBias: number;

  constructor(track: Track, line: RacingLine, vehicle: Vehicle, opts: AiOptions) {
    this.track = track;
    this.line = line;
    this.vehicle = vehicle;
    this.pace = opts.pace;
    this.sideBias = (opts.seed ?? 0) % 2 === 0 ? 1 : -1;
    const p = vehicle.params;
    const grip = opts.gripScale ?? 1;
    // 차가 실제로 낼 수 있는 선회·제동 가속도에 여유를 두고 목표 속도를 만든다.
    this.speed = speedProfile(track, line.curvature, {
      lateralAccel: steadyStateLateralG(p) * GRAVITY * grip * 0.94,
      brakeAccel: Math.min(p.brakeForce / p.mass, p.muLong * GRAVITY) * grip * 0.8,
      topSpeed: p.topSpeed,
    });
  }

  /** 앞뒤 거리(m, 앞 +)를 트랙 길이 기준으로 접어서 구한다. */
  private along(other: Vehicle): number {
    const L = this.track.length;
    let d = other.q.s - this.vehicle.q.s;
    if (d > L / 2) d -= L;
    if (d < -L / 2) d += L;
    return d;
  }

  update(dt: number, others: readonly Vehicle[], input: DriverInput): void {
    const v = this.vehicle;
    const track = this.track;
    const n = track.count;
    const i = Math.max(0, v.q.index);
    const speedNow = Math.abs(v.speed);

    // ── 교통: 바로 앞의 느린 차 ──
    let blocker: Vehicle | undefined;
    let blockerGap = Infinity;
    for (const o of others) {
      if (o === v) continue;
      const d = this.along(o);
      if (d <= 0 || d > LOOK_TRAFFIC) continue;
      const myLat = v.q.lateral;
      if (Math.abs(o.q.lateral - myLat) > 2.6) continue;
      if (d < blockerGap) {
        blocker = o;
        blockerGap = d;
      }
    }
    const lineOff = this.line.offset[i]!;
    if (blocker && v.speed > blocker.speed - 0.5) {
      // 길이 넓은 쪽(벽에서 먼 쪽)으로 비켜 선다.
      const hw = track.halfWidth[i]! - 1.4;
      const left = blocker.q.lateral + LANE_GAP;
      const right = blocker.q.lateral - LANE_GAP;
      const leftRoom = hw - left;
      const rightRoom = right + hw;
      let side = leftRoom > rightRoom ? 1 : -1;
      if (Math.abs(leftRoom - rightRoom) < 0.5) side = this.sideBias;
      const want = clamp(side > 0 ? left : right, -hw, hw);
      this.laneTarget = want - lineOff;
    } else {
      // 옆이나 뒤에 차가 남아 있으면 바로 돌아가지 않는다.
      let alongside = false;
      for (const o of others) {
        if (o === v) continue;
        const d = this.along(o);
        if (Math.abs(d) < 7 && Math.abs(o.q.lateral - (lineOff + this.lane - Math.sign(this.lane) * LANE_GAP)) < 2.2) alongside = true;
      }
      if (!alongside) this.laneTarget = 0;
    }
    this.lane += clamp(this.laneTarget - this.lane, -2.2 * dt, 2.2 * dt);

    // ── 조향: 앞을 보며 주행선(+차선) 위 점을 향한다 ──
    const look = clamp(7 + speedNow * 0.42, 8, 38);
    const j = (i + Math.round(look / track.spacing)) % n;
    const hwj = track.halfWidth[j]! - 1.3;
    const lateral = clamp(this.line.offset[j]! + this.lane, -hwj, hwj);
    input.steerMode = 'direct';
    input.steer = purePursuitSteer(v, track, look, lateral);

    // ── 속도: 조금 앞의 목표 속도 × 실력. 주행선을 벗어나면 조금 느리게, 막히면 앞차에 맞춘다 ──
    const lead = (i + Math.max(3, Math.round((speedNow * 0.3) / track.spacing))) % n;
    let target = this.speed[lead]! * this.pace * (1 - Math.min(0.05, Math.abs(this.lane) * 0.012));
    if (blocker && blockerGap < 16 && Math.abs(blocker.q.lateral - v.q.lateral) < 2.2) target = Math.min(target, blocker.speed - 0.6 + (blockerGap - 9) * 0.3);
    const err = target - v.speed;
    const slip = Math.abs(v.bodySlipAngle);
    input.throttle = clamp(err * 0.45 + 0.05, 0, 1) * clamp(1 - (slip - 0.06) / 0.08, 0.15, 1);
    input.brake = clamp(-err * 0.28, 0, 1);
    input.handbrake = false;
    input.shiftUp = false;
    input.shiftDown = false;

    // ── 니트로: 앞 150m가 직선이고 아직 빨라질 수 있을 때 ──
    let straight = v.nitro > 0.2 && err > 4;
    for (let d = 0; straight && d < 150; d += 10) {
      const k = (i + Math.round(d / track.spacing)) % n;
      if (Math.abs(this.line.curvature[k]!) > 0.004) straight = false;
    }
    input.nitro = straight;
  }
}
