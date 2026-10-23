import { approach, clamp, damp, lerp } from '../../core/math';
import { DEFAULT_STEERING, SteeringFilter, steerLockFraction } from '../../input/steeringFilter';
import { SURFACES, surfaceAt, type SurfaceId } from '../track/surfaces';
import { createTrackQuery, type Track, type TrackQuery } from '../track/track';
import { GRAVITY } from './params';
import { Gearbox, torqueShape } from './powertrain';
import { combineEllipse, lateralCurve, type CombinedForce } from './tire';
import type { Assists, DriverInput, VehicleParams } from './types';

export interface VehicleEnv {
  track: Track;
  /** 날씨 그립 배수(맑음 1). */
  gripScale: number;
  assists: Assists;
  /** 공기저항 배수(슬립스트림이면 1보다 작음). */
  dragScale?: number;
}

export interface WheelState {
  /** 차 기준 위치: x 전방, y 왼쪽(m). */
  x: number;
  y: number;
  load: number;
  slipAngle: number;
  usage: number;
  /** 스키드 마크·스퀼 세기(0~1). */
  skid: number;
  locked: boolean;
  spinning: boolean;
  surface: SurfaceId;
  steer: number;
  /** 렌더용 회전각(rad). */
  spin: number;
  spinRate: number;
  /** 렌더용 서스펜션 압축(m, +가 눌림). */
  compression: number;
}

function peakSlipAngle(B: number, C: number, E: number): number {
  let best = 0;
  let at = 0;
  for (let a = 0.005; a < 0.5; a += 0.0025) {
    const x = B * a;
    const v = Math.sin(C * Math.atan(x - E * (x - Math.atan(x))));
    if (v > best) {
      best = v;
      at = a;
    }
  }
  return at;
}

/**
 * 2.5D 차량 모델: 수평면 운동(x·z·요) + 수직 스프링(높이) + 렌더용 차체 피치·롤.
 * 좌표: 전방 = (sin yaw, cos yaw), 왼쪽 = (cos yaw, −sin yaw), yaw가 늘면 왼쪽으로 돈다.
 */
export class Vehicle {
  readonly params: VehicleParams;
  readonly gearbox: Gearbox;
  readonly steering = new SteeringFilter(DEFAULT_STEERING);
  readonly q: TrackQuery = createTrackQuery();
  readonly wheels: WheelState[];

  x = 0;
  y = 0;
  z = 0;
  yaw = 0;
  vx = 0;
  vy = 0;
  vz = 0;
  yawRate = 0;

  /** 전방 속도(m/s, 후진이면 음수). */
  speed = 0;
  lateralSpeed = 0;
  /** 타이어·공기력이 만든 '느껴지는' 가속도(차 기준, m/s²). */
  accelLong = 0;
  accelLat = 0;
  airborne = false;
  airTime = 0;
  /** 이번 스텝 착지 충격 속도(m/s). */
  landingImpact = 0;
  rpm = 0;
  throttle = 0;
  brake = 0;
  steerAngle = 0;
  nitro = 1;
  nitroActive = false;
  drifting = false;
  bodyPitch = 0;
  bodyRoll = 0;
  rearSlipAngle = 0;
  frontSlipAngle = 0;
  bodySlipAngle = 0;
  /** 네 바퀴 횡력 합(차 기준 왼쪽 +, N). */
  tireLateralForce = 0;
  loadFactor = 1;
  /** 레브 리미터가 걸린 순간 true(소리용). */
  limiter = false;

  private accelX = 0;
  private accelZ = 0;
  private pitchVel = 0;
  private rollVel = 0;
  private limiterTimer = 0;
  private reverseTimer = 0;
  private brakeRamp = 0;
  private prevGround = 0;
  private hasPrevGround = false;
  private readonly slipPeak: number;
  private readonly force: CombinedForce = { fx: 0, fy: 0, usage: 0 };

  constructor(params: VehicleParams) {
    this.params = params;
    this.gearbox = new Gearbox(params.gearSpeeds, params.engine.redlineRpm, params.engine.idleRpm, params.shiftTime);
    this.slipPeak = peakSlipAngle(params.tire.B, params.tire.C, params.tire.E);
    const a = params.cgToFront;
    const b = params.cgToRear;
    const tf = params.trackFront / 2;
    const tr = params.trackRear / 2;
    const make = (x: number, y: number): WheelState => ({
      x, y, load: 0, slipAngle: 0, usage: 0, skid: 0, locked: false, spinning: false,
      surface: 'asphalt', steer: 0, spin: 0, spinRate: 0, compression: 0,
    });
    this.wheels = [make(a, tf), make(a, -tf), make(-b, tr), make(-b, -tr)];
    this.rpm = params.engine.idleRpm;
  }

  /** 트랙 진행거리 s, 횡오프셋 lateral 위치에 정지 상태로 놓는다. */
  placeAt(track: Track, s: number, lateral = 0): void {
    const i = Math.round(s / track.spacing) % track.count;
    const tx = track.tx[i]!;
    const tz = track.tz[i]!;
    const h = Math.hypot(tx, tz) || 1;
    this.x = track.px[i]! + (tz / h) * lateral;
    this.z = track.pz[i]! + (-tx / h) * lateral;
    this.yaw = Math.atan2(tx, tz);
    this.vx = 0;
    this.vy = 0;
    this.vz = 0;
    this.yawRate = 0;
    this.q.index = -1;
    track.query(this.x, track.py[i]!, this.z, this.q);
    this.y = this.q.height;
    this.prevGround = this.y;
    this.hasPrevGround = false;
    this.accelX = 0;
    this.accelZ = 0;
    this.accelLong = 0;
    this.accelLat = 0;
    this.bodyPitch = 0;
    this.bodyRoll = 0;
    this.pitchVel = 0;
    this.rollVel = 0;
    this.airborne = false;
    this.gearbox.gear = 1;
    this.steering.reset();
    this.brakeRamp = 0;
    this.reverseTimer = 0;
    this.speed = 0;
    this.lateralSpeed = 0;
  }

  /** 현재 방향으로 속도를 준다(테스트·리셋용). */
  setSpeed(speed: number): void {
    this.vx = Math.sin(this.yaw) * speed;
    this.vz = Math.cos(this.yaw) * speed;
    this.speed = speed;
    if (!this.params.engine.electric) {
      for (let g = 1; g <= this.gearbox.count; g++) {
        this.gearbox.gear = g;
        if (this.gearbox.rpmAt(speed, g) < this.params.engine.redlineRpm * 0.9) break;
      }
    }
  }

  /** 외부에서 속도를 바꾼 뒤(충돌 등) 전방·횡 속도 값을 다시 계산한다. */
  refreshSpeed(): void {
    const s = Math.sin(this.yaw);
    const c = Math.cos(this.yaw);
    this.speed = this.vx * s + this.vz * c;
    this.lateralSpeed = this.vx * c - this.vz * s;
  }

  step(dt: number, input: DriverInput, env: VehicleEnv): void {
    const p = this.params;
    const m = p.mass;
    const track = env.track;
    const assists = env.assists;
    const q = this.q;
    track.query(this.x, this.y, this.z, q, q.index);

    const groundY = q.height;
    const groundVy = this.hasPrevGround ? (groundY - this.prevGround) / dt : 0;
    this.prevGround = groundY;
    this.hasPrevGround = true;

    const sinY = Math.sin(this.yaw);
    const cosY = Math.cos(this.yaw);
    const fwdX = sinY;
    const fwdZ = cosY;
    const leftX = cosY;
    const leftZ = -sinY;
    const u = this.vx * fwdX + this.vz * fwdZ;
    const w = this.vx * leftX + this.vz * leftZ;
    const absU = Math.abs(u);

    // ── 수직: 노면을 따라가는 스프링, 크레스트에서는 뜬다 ──
    const k = m * (2 * Math.PI * p.springFreq) ** 2;
    const c = 2 * p.springDamping * Math.sqrt(k * m);
    const gap = this.y - groundY;
    let springF = 0;
    const touching = gap < p.travelExtend;
    if (touching) springF = Math.max(0, m * GRAVITY - k * gap + c * (groundVy - this.vy));
    this.vy += (springF / m - GRAVITY) * dt;
    this.y += this.vy * dt;
    this.landingImpact = 0;
    const floor = groundY - p.travelCompress;
    if (this.y < floor) {
      if (this.vy < groundVy) {
        this.landingImpact = groundVy - this.vy;
        this.vy = groundVy;
      }
      this.y = floor;
    }
    const wasAirborne = this.airborne;
    this.airborne = this.y - groundY > p.travelExtend;
    if (this.airborne) this.airTime += dt;
    else if (wasAirborne) this.airTime = 0;
    this.loadFactor = touching ? clamp(springF / (m * GRAVITY), 0, 3) : 0;
    const onGround = !this.airborne;

    // ── 수직 하중: 중력·뱅크(a·n)·다운포스 ──
    const vh2 = this.vx * this.vx + this.vz * this.vz;
    const vh = Math.sqrt(vh2);
    const normalLoad = onGround ? this.loadFactor * m * Math.max(0, GRAVITY * q.ny + this.accelX * q.nx + this.accelZ * q.nz) : 0;
    const down = onGround ? p.downforceK * vh2 : 0;
    const L = p.cgToFront + p.cgToRear;
    const frontStatic = p.cgToRear / L;
    const longShift = (m * this.accelLong * p.cgHeight) / L;
    const front = Math.max(0, normalLoad * frontStatic - longShift + down * p.downforceFront);
    const rear = Math.max(0, normalLoad * (1 - frontStatic) + longShift + down * (1 - p.downforceFront));
    const dWf = (p.rollFront * m * this.accelLat * p.cgHeight) / p.trackFront;
    const dWr = ((1 - p.rollFront) * m * this.accelLat * p.cgHeight) / p.trackRear;
    const wh = this.wheels;
    wh[0]!.load = Math.max(0, front / 2 - dWf);
    wh[1]!.load = Math.max(0, front / 2 + dWf);
    wh[2]!.load = Math.max(0, rear / 2 - dWr);
    wh[3]!.load = Math.max(0, rear / 2 + dWr);

    // ── 기어·후진 ──
    const gb = this.gearbox;
    let throttle = clamp(input.throttle, 0, 1);
    let brake = clamp(input.brake, 0, 1);
    if (gb.gear >= 1 && u < 0.6 && brake > 0.5 && throttle < 0.1) {
      this.reverseTimer += dt;
      if (this.reverseTimer > 0.25) {
        gb.gear = -1;
        this.reverseTimer = 0;
      }
    } else if (gb.gear === -1 && throttle > 0.5 && u > -0.6) {
      gb.gear = 1;
    } else {
      this.reverseTimer = 0;
    }
    if (gb.gear === -1) [throttle, brake] = [brake, throttle];
    if (gb.gear >= 1) {
      if (assists.autoGear) gb.updateAuto(u, throttle, dt);
      else {
        if (input.shiftUp) gb.shiftUp();
        if (input.shiftDown) gb.shiftDown();
        gb.tick(dt);
      }
    }

    // ── 조향 ──
    let steerInput = input.steer;
    let delta: number;
    if (input.steerMode === 'direct') {
      delta = -clamp(steerInput, -1, 1) * p.maxSteer;
    } else {
      steerInput = this.steering.update(steerInput, u, dt, input.steerMode === 'analog');
      delta = -steerInput * p.maxSteer * steerLockFraction(u, DEFAULT_STEERING);
    }
    const frontLatVel = w + this.yawRate * p.cgToFront;
    const betaFront = Math.atan2(frontLatVel, Math.max(absU, 0.5));
    this.bodySlipAngle = Math.atan2(w, Math.max(absU, 1));
    this.drifting = onGround && absU > 8 && Math.abs(this.bodySlipAngle) > 0.17;
    if (u > 4) {
      if (assists.drift && this.drifting) {
        // 자동 카운터스티어: 앞바퀴를 진행 방향 쪽으로 끌어 준다.
        const pull = Math.abs(steerInput) > 0.1 ? 0.35 : 0.7;
        delta = lerp(delta, betaFront, pull);
      }
      if (assists.stability) {
        const lim = this.slipPeak * 1.15;
        delta = clamp(delta, betaFront - lim, betaFront + lim);
      }
    }
    delta = clamp(delta, -p.maxSteer * 1.2, p.maxSteer * 1.2);
    this.steerAngle = delta;

    // ── 엔진·구동력 ──
    const e = p.engine;
    let rpm: number;
    if (e.electric) {
      rpm = gb.rpmAt(u, 1);
    } else {
      rpm = gb.rpmAt(u, Math.max(1, gb.gear));
      if (gb.gear === 1 || gb.gear === -1) {
        const clutchRpm = lerp(e.idleRpm, p.launchRpm, throttle);
        if (rpm < clutchRpm) rpm = clutchRpm;
      }
      rpm = Math.max(rpm, e.idleRpm);
    }
    this.limiter = false;
    if (!e.electric && rpm >= e.redlineRpm) {
      this.limiterTimer = 0.05;
      this.limiter = true;
    }
    let torque = 0;
    if (!gb.shifting && this.limiterTimer <= 0) torque = p.peakTorque * torqueShape(rpm, e) * throttle;
    this.limiterTimer -= dt;
    if (throttle < 0.05 && absU > 1) {
      torque -= e.electric ? p.engineBrake * p.peakTorque * Math.min(1, absU / 10) : p.engineBrake * p.peakTorque * (rpm / e.redlineRpm);
    }
    let drive = torque * gb.forcePerTorque(gb.gear) * p.driveEfficiency;
    if (gb.gear === -1) drive = -drive;
    if (e.electric) {
      const over = (u - p.topSpeed) / (p.topSpeed * 0.01);
      if (over > -1 && drive > 0) drive *= clamp(-over, 0, 1);
    }
    if (gb.gear === -1 && u < -12 && drive < 0) drive = 0;
    this.nitroActive = input.nitro && this.nitro > 0 && throttle > 0.1 && gb.gear >= 1;
    if (this.nitroActive) {
      this.nitro = Math.max(0, this.nitro - p.nitroDrain * dt);
      if (drive > 0) drive *= 1 + p.nitroBoost;
    }
    // ESC: 과도한 오버스티어면 출력을 줄인다.
    if (assists.stability && !assists.drift && Math.abs(this.bodySlipAngle) > 0.2 && drive > 0) drive *= 0.5;

    let frontShare = 0;
    if (p.drivetrain === 'AWD') frontShare = p.awdFrontShare;
    const driveWheel = [drive * frontShare * 0.5, drive * frontShare * 0.5, drive * (1 - frontShare) * 0.5, drive * (1 - frontShare) * 0.5];

    this.brakeRamp = approach(this.brakeRamp, brake, dt / p.brakeRampTime);
    const brakeTotal = this.brakeRamp * p.brakeForce;
    this.throttle = throttle;
    this.brake = this.brakeRamp;

    // ── 바퀴별 타이어 힘 ──
    const tq = Math.hypot(q.tx, q.tz) || 1;
    const tlx = q.tz / tq;
    const tlz = -q.tx / tq;
    const fwdDotLeft = fwdX * tlx + fwdZ * tlz;
    const leftDotLeft = leftX * tlx + leftZ * tlz;
    const nominal = (m * GRAVITY) / 4;
    let sumFx = 0;
    let sumFy = 0;
    let moment = 0;
    let frontSlip = 0;
    let rearSlip = 0;

    for (let i = 0; i < 4; i++) {
      const wheel = wh[i]!;
      const isFront = i < 2;
      const steer = isFront ? delta : 0;
      wheel.steer = steer;
      const vxw = u - this.yawRate * wheel.y;
      const vyw = w + this.yawRate * wheel.x;
      const cs = Math.cos(steer);
      const sn = Math.sin(steer);
      const vLong = vxw * cs + vyw * sn;
      const vLat = -vxw * sn + vyw * cs;
      const slip = -Math.atan2(vLat, Math.max(Math.abs(vLong), 2));
      wheel.slipAngle = slip;
      if (isFront) frontSlip += slip / 2;
      else rearSlip += slip / 2;

      const lat = q.lateral + fwdDotLeft * wheel.x + leftDotLeft * wheel.y;
      wheel.surface = surfaceAt(track, q.index, lat);
      const surf = SURFACES[wheel.surface];
      if (!onGround) {
        wheel.usage = 0;
        wheel.skid = 0;
        wheel.locked = false;
        wheel.spinning = false;
        wheel.spinRate = damp(wheel.spinRate, 0, 0.5, dt);
        wheel.spin += wheel.spinRate * dt;
        continue;
      }
      const sens = clamp(1 - p.loadSensitivity * (wheel.load / nominal - 1), 0.75, 1.15);
      const grip = surf.grip * env.gripScale * sens;
      const fyMax = p.muLat * (isFront ? 1 : p.rearGrip) * grip * wheel.load;
      const fxMaxBrake = p.muLong * grip * wheel.load;
      const fxMaxDrive = fxMaxBrake * p.driveGrip;
      let fyRaw = fyMax * lateralCurve(slip, p.tire);

      // 구동
      let fx = driveWheel[i]!;
      let spinning = false;
      if (fx > 0) {
        const avail = fxMaxDrive * Math.sqrt(Math.max(0, 1 - (fyRaw / Math.max(fyMax, 1)) ** 2));
        if (assists.traction) fx = Math.min(fx, Math.max(avail, fxMaxDrive * 0.25) * 0.98);
        spinning = fx > fxMaxDrive * 1.02;
      }

      // 제동(진행 방향 반대). 거의 멈췄으면 정지 마찰로 붙잡는다.
      let brakeF = brakeTotal * (isFront ? p.brakeBias : 1 - p.brakeBias) * 0.5;
      let locked = false;
      const handbrake = !isFront && input.handbrake;
      if (handbrake) brakeF = Math.max(brakeF, fxMaxBrake * 1.5);
      if (brakeF > 0) {
        if (Math.abs(vLong) < 0.25) {
          const hold = Math.min(brakeF, (Math.abs(vLong) / dt) * (m / 4));
          fx -= Math.sign(vLong) * hold;
        } else {
          let applied = brakeF;
          if (handbrake) {
            locked = true;
            applied = fxMaxBrake * 0.75;
            fyRaw *= 0.4;
          } else if (assists.abs) {
            applied = Math.min(applied, fxMaxBrake * 0.97);
          } else if (applied > fxMaxBrake) {
            locked = true;
            applied = fxMaxBrake * 0.8;
            fyRaw *= 0.25;
          }
          fx -= Math.sign(vLong) * applied;
        }
      }

      combineEllipse(fx, fyRaw, fx > 0 ? fxMaxDrive : fxMaxBrake, fyMax, this.force);
      let fxOut = this.force.fx;
      const fyOut = this.force.fy;
      // 구름저항
      if (Math.abs(vLong) > 0.1) fxOut -= Math.sign(vLong) * surf.rolling * wheel.load;

      const fcx = fxOut * cs - fyOut * sn;
      const fcy = fxOut * sn + fyOut * cs;
      sumFx += fcx;
      sumFy += fcy;
      moment += wheel.x * fcy - wheel.y * fcx;

      wheel.usage = this.force.usage;
      wheel.locked = locked;
      wheel.spinning = spinning;
      const slideSpeed = Math.abs(vLat) + (locked ? Math.abs(vLong) : 0) + (spinning ? 6 : 0);
      wheel.skid = clamp((this.force.usage - 0.8) / 0.2, 0, 1) * clamp(slideSpeed / 4, 0, 1);
      const roll = locked ? 0 : vLong / p.wheelRadius + (spinning ? 25 : 0);
      wheel.spinRate = roll;
      wheel.spin += roll * dt;
      wheel.compression = (wheel.load - nominal) / (k / 4) + (this.y - groundY < 0 ? groundY - this.y : 0);
    }
    this.frontSlipAngle = frontSlip;
    this.rearSlipAngle = rearSlip;
    this.tireLateralForce = sumFy;

    // 저속 안정화: 거의 멈춘 차가 옆으로 미끄러지거나 도는 것을 막는다.
    if (onGround && absU < 3) {
      const s = (3 - absU) / 3;
      sumFy -= w * m * 4 * s;
      moment -= this.yawRate * p.inertiaYaw * 4 * s;
    }

    // ── 안정성·드리프트 보조(요 모멘트) ──
    if (onGround && absU > 5) {
      const beta = this.bodySlipAngle;
      if (assists.stability && !input.handbrake && !(assists.drift && this.drifting)) {
        const rMax = (p.muLat * GRAVITY * 1.15) / absU;
        if (Math.abs(this.yawRate) > rMax) moment -= (this.yawRate - Math.sign(this.yawRate) * rMax) * p.inertiaYaw * 10;
        if (Math.abs(beta) > 0.1) moment += (beta - Math.sign(beta) * 0.1) * p.inertiaYaw * 30;
      }
      if (assists.drift && this.drifting) {
        const lim = 0.75;
        if (Math.abs(beta) > lim) moment += (beta - Math.sign(beta) * lim) * p.inertiaYaw * 40;
        if (throttle > 0.3) sumFx += m * 1.5 * Math.abs(Math.sin(beta));
      }
    }

    // ── 적분 ──
    let fwX = sumFx * fwdX + sumFy * leftX;
    let fwZ = sumFx * fwdZ + sumFy * leftZ;
    const drag = p.dragK * (env.dragScale ?? 1) * vh;
    fwX -= drag * this.vx;
    fwZ -= drag * this.vz;
    fwX += normalLoad * q.nx;
    fwZ += normalLoad * q.nz;
    const ax = fwX / m;
    const az = fwZ / m;
    this.vx += ax * dt;
    this.vz += az * dt;
    this.x += this.vx * dt;
    this.z += this.vz * dt;
    if (onGround) this.yawRate += (moment / p.inertiaYaw) * dt;
    else this.yawRate *= Math.exp(-0.6 * dt);
    this.yaw += this.yawRate * dt;
    this.accelX = ax;
    this.accelZ = az;

    const feltLong = (sumFx - drag * u) / m;
    const feltLat = (sumFy - drag * w) / m;
    this.accelLong = damp(this.accelLong, feltLong, 16, dt);
    this.accelLat = damp(this.accelLat, feltLat, 16, dt);

    // 정지 직전 미세 떨림 제거
    if (onGround && throttle < 0.02 && vh < 0.04 && Math.abs(this.yawRate) < 0.02) {
      const slope = Math.hypot(q.nx, q.nz) * GRAVITY;
      if (slope < 0.05 || brake > 0.1 || input.handbrake) {
        this.vx = 0;
        this.vz = 0;
        this.yawRate = 0;
      }
    }

    const nu = this.vx * fwdX + this.vz * fwdZ;
    this.speed = nu;
    this.lateralSpeed = this.vx * leftX + this.vz * leftZ;
    this.rpm = damp(this.rpm, gb.shifting ? this.rpm : rpm, 30, dt);

    // ── 렌더용 차체 움직임(감쇠가 약한 스프링 → 출렁임) ──
    const pitchTarget = clamp(this.accelLong * 0.0042, -0.07, 0.07);
    const rollTarget = clamp(this.accelLat * 0.0055, -0.09, 0.09);
    const omega = 2 * Math.PI * 1.6;
    this.pitchVel += (omega * omega * (pitchTarget - this.bodyPitch) - 2 * 0.35 * omega * this.pitchVel) * dt;
    this.bodyPitch += this.pitchVel * dt;
    this.rollVel += (omega * omega * (rollTarget - this.bodyRoll) - 2 * 0.35 * omega * this.rollVel) * dt;
    this.bodyRoll += this.rollVel * dt;
  }
}
