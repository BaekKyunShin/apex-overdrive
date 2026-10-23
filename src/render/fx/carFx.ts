import { Vector3, type Scene } from 'three';
import type { Conditions } from '../../data/conditions';
import type { Contact } from '../../sim/collision/collision';
import { SURFACES } from '../../sim/track/surfaces';
import type { Vehicle } from '../../sim/vehicle/vehicle';
import type { CarModel } from '../car/buildCar';
import { ParticlePool, type SpawnParams } from './fxCore';
import { ParticleRenderer } from './particleRenderer';
import { SkidMarks } from './skidMarks';

const tmp = new Vector3();
const fwd = new Vector3();
const spawn: SpawnParams = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 1, size0: 0.3, size1: 1, r: 1, g: 1, b: 1, a: 1, drag: 1, gravity: 0, glow: false };

/**
 * 차 한 대의 이펙트: 스키드 마크, 타이어 연기, 흙먼지, 빗물 보라, 벽 불꽃, 니트로 화염, 변속 역화.
 * 시뮬레이션 상태를 읽어 입자를 뿌리기만 한다.
 */
export class CarFx {
  private readonly pool: ParticlePool;
  private readonly renderer: ParticleRenderer;
  private readonly skids: SkidMarks;
  private time = 0;
  private lastGear = 1;
  private wet = 0;
  private snow = 0;
  private emitCarry = new Float32Array(16);

  constructor(scene: Scene, maxParticles: number) {
    this.pool = new ParticlePool(maxParticles);
    this.renderer = new ParticleRenderer(scene, maxParticles);
    this.skids = new SkidMarks(scene, 4, 6000);
  }

  apply(c: Conditions): void {
    this.wet = c.wetness;
    this.snow = c.snowCover;
    const night = c.time === 'night';
    const k = night ? 0.28 : c.time === 'sunset' ? 0.75 : 0.95;
    this.renderer.setLight(k, k * (night ? 1.05 : 0.97), k * (night ? 1.2 : 0.95));
  }

  /** 프레임당 n개(소수점은 다음 프레임으로 이월). */
  private count(slot: number, rate: number, dt: number): number {
    const v = this.emitCarry[slot]! + rate * dt;
    const n = Math.floor(v);
    this.emitCarry[slot] = v - n;
    return n;
  }

  private emit(p: Partial<SpawnParams>): void {
    Object.assign(spawn, p);
    this.pool.spawn(spawn);
  }

  update(dt: number, v: Vehicle, model: CarModel, contact: Contact | null, roadY: number): void {
    this.time += dt;
    const root = model.root;
    root.updateMatrixWorld();
    const speed = Math.abs(v.speed);
    fwd.set(Math.sin(v.yaw), 0, Math.cos(v.yaw));

    for (let i = 0; i < 4; i++) {
      const w = v.wheels[i]!;
      const wp = model.wheels[i]!;
      tmp.set(wp.x, 0, wp.z).applyMatrix4(root.matrixWorld);
      const surf = SURFACES[w.surface];
      const onRoad = w.surface === 'asphalt' || w.surface === 'curb';
      const sliding = !v.airborne && onRoad && w.skid > 0.32 && speed > 2.5;
      const heading = v.yaw + (i < 2 ? w.steer : 0);
      this.skids.add(i, sliding, tmp.x, tmp.y + 0.015, tmp.z, Math.sin(heading), Math.cos(heading), wp.width * 0.42, (w.skid - 0.25) * 1.4, this.time);

      // 타이어 연기(마른 노면), 젖으면 물보라, 눈이면 눈가루.
      if (sliding && w.skid > 0.42) {
        const rate = (w.skid - 0.35) * 70 * Math.min(1, speed / 12 + 0.3);
        const n = this.count(i, rate, dt);
        for (let k = 0; k < n; k++) {
          const white = this.wet > 0.5 || this.snow > 0.5;
          this.emit({
            x: tmp.x + (Math.random() - 0.5) * 0.3,
            y: tmp.y + 0.15,
            z: tmp.z + (Math.random() - 0.5) * 0.3,
            vx: v.vx * 0.25 + (Math.random() - 0.5) * 1.6,
            vy: 0.6 + Math.random() * 1.2,
            vz: v.vz * 0.25 + (Math.random() - 0.5) * 1.6,
            life: 1.6 + Math.random() * 1.6,
            size0: 0.5,
            size1: 3.6 + Math.random() * 1.5,
            r: white ? 0.95 : 0.86,
            g: white ? 0.96 : 0.86,
            b: white ? 1 : 0.88,
            a: white ? 0.28 : 0.42,
            drag: 1.4,
            gravity: 0.35,
            glow: false,
          });
        }
      }
      // 흙·자갈·잔디 먼지
      if (!v.airborne && surf.dust > 0 && speed > 4) {
        const n = this.count(4 + i, surf.dust * speed * 1.6, dt);
        for (let k = 0; k < n; k++) {
          this.emit({
            x: tmp.x,
            y: tmp.y + 0.2,
            z: tmp.z,
            vx: v.vx * 0.15 + (Math.random() - 0.5) * 2,
            vy: 0.8 + Math.random() * 1.5,
            vz: v.vz * 0.15 + (Math.random() - 0.5) * 2,
            life: 1.4 + Math.random(),
            size0: 0.6,
            size1: 3.2,
            r: 0.55,
            g: 0.45,
            b: 0.33,
            a: 0.38,
            drag: 1.6,
            gravity: -0.4,
            glow: false,
          });
        }
      }
      // 빗길 뒷바퀴 물보라
      if (i >= 2 && this.wet > 0.4 && speed > 12 && !v.airborne) {
        const n = this.count(8 + i, speed * this.wet * 0.9, dt);
        for (let k = 0; k < n; k++) {
          this.emit({
            x: tmp.x,
            y: tmp.y + 0.25,
            z: tmp.z,
            vx: v.vx * 0.55 + (Math.random() - 0.5) * 2.5 - fwd.x * 4,
            vy: 1.2 + Math.random() * 1.6,
            vz: v.vz * 0.55 + (Math.random() - 0.5) * 2.5 - fwd.z * 4,
            life: 0.7 + Math.random() * 0.5,
            size0: 0.4,
            size1: 2.6,
            r: 0.85,
            g: 0.88,
            b: 0.92,
            a: 0.22,
            drag: 2.2,
            gravity: -3,
            glow: false,
          });
        }
      }
    }
    this.skids.flush(this.time);

    // 벽에 부딪히거나 긁으면 불꽃
    if (contact && (contact.impulse > 600 || contact.slide > 4)) {
      const n = Math.min(40, Math.round(4 + contact.slide * 1.5 + contact.impulse / 900));
      for (let k = 0; k < n; k++) {
        const a = Math.random() * Math.PI * 2;
        const sp = 3 + Math.random() * 9;
        this.emit({
          x: contact.x,
          y: roadY + 0.3 + Math.random() * 0.4,
          z: contact.z,
          vx: v.vx * 0.6 + Math.cos(a) * sp + contact.nx * 3,
          vy: 1 + Math.random() * 5,
          vz: v.vz * 0.6 + Math.sin(a) * sp + contact.nz * 3,
          life: 0.25 + Math.random() * 0.45,
          size0: 0.06,
          size1: 0.02,
          r: 1.6,
          g: 0.9,
          b: 0.35,
          a: 1,
          drag: 0.8,
          gravity: -9.8,
          glow: true,
        });
      }
    }

    // 니트로 화염 / 변속 역화
    const gear = v.gearbox.gear;
    const backfire = gear > this.lastGear && v.rpm > v.params.engine.redlineRpm * 0.75 && !v.params.engine.electric;
    this.lastGear = gear;
    if (v.nitroActive || backfire) {
      for (const e of model.exhausts) {
        tmp.copy(e).applyMatrix4(root.matrixWorld);
        const n = backfire ? 10 : this.count(12, 90, dt);
        for (let k = 0; k < n; k++) {
          const sp = 6 + Math.random() * 6;
          const hot = v.nitroActive;
          this.emit({
            x: tmp.x,
            y: tmp.y,
            z: tmp.z,
            vx: v.vx - fwd.x * sp + (Math.random() - 0.5),
            vy: (Math.random() - 0.3) * 0.8,
            vz: v.vz - fwd.z * sp + (Math.random() - 0.5),
            life: 0.08 + Math.random() * 0.1,
            size0: hot ? 0.22 : 0.3,
            size1: 0.05,
            r: hot ? 0.55 : 1.8,
            g: hot ? 0.75 : 0.7,
            b: hot ? 2.2 : 0.2,
            a: 1,
            drag: 3,
            gravity: 0,
            glow: true,
          });
        }
      }
    }

    this.pool.update(dt);
    this.renderer.sync(this.pool);
  }

  dispose(): void {
    this.skids.dispose();
  }
}
