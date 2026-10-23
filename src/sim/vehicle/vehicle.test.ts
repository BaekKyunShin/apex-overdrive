import { describe, expect, it } from 'vitest';
import { CARS } from '../../data/cars';
import { purePursuitSteer } from '../ai/purePursuit';
import type { Track } from '../track/track';
import { deriveParams } from './params';
import { bankedTrack, bumpyTrack, flatTrack, slopeTrack } from './testTracks';
import { FULL_ASSISTS, NO_ASSISTS, emptyInput, type Assists, type DriverInput } from './types';
import { Vehicle } from './vehicle';

const DT = 1 / 120;
const DEG = Math.PI / 180;
const r8 = CARS.find((c) => c.id === 'audi-r8-v10')!;

function makeCar(track: Track, s = 0): Vehicle {
  const v = new Vehicle(deriveParams(r8));
  v.placeAt(track, s);
  return v;
}

function run(v: Vehicle, track: Track, seconds: number, input: Partial<DriverInput>, assists: Assists = FULL_ASSISTS, each?: () => void): void {
  const inp = { ...emptyInput(), ...input };
  const steps = Math.round(seconds / DT);
  for (let i = 0; i < steps; i++) {
    v.step(DT, inp, { track, gripScale: 1, assists });
    each?.();
  }
}

describe('Vehicle on flat ground', () => {
  const track = flatTrack();

  it('stays still with no input', () => {
    const v = makeCar(track);
    const x0 = v.x;
    const z0 = v.z;
    run(v, track, 2, {});
    expect(Math.abs(v.speed)).toBeLessThan(0.01);
    expect(Math.hypot(v.x - x0, v.z - z0)).toBeLessThan(0.05);
  });

  it('accelerates straight ahead under throttle', () => {
    const v = makeCar(track);
    const yaw0 = v.yaw;
    run(v, track, 4, { throttle: 1 });
    expect(v.speed).toBeGreaterThan(20);
    expect(Math.abs(v.yaw - yaw0)).toBeLessThan(1 * DEG);
    expect(Math.abs(v.lateralSpeed)).toBeLessThan(0.2);
  });

  it('turns left when steering left', () => {
    const v = makeCar(track);
    v.setSpeed(20);
    const yaw0 = v.yaw;
    run(v, track, 1, { steer: -1, throttle: 0.3 });
    expect(v.yawRate).toBeGreaterThan(0.1);
    expect(v.yaw).toBeGreaterThan(yaw0 + 0.1);
  });

  it('stops under braking and stays stopped once released', () => {
    const v = makeCar(track);
    v.setSpeed(25);
    let t = 0;
    while (v.speed > 0.05 && t < 6) {
      run(v, track, DT, { brake: 1 });
      t += DT;
    }
    expect(t).toBeLessThan(6);
    run(v, track, 2, {});
    expect(Math.abs(v.speed)).toBeLessThan(0.05);
  });

  it('engages reverse when the brake is held after stopping', () => {
    const v = makeCar(track);
    run(v, track, 3, { brake: 1 });
    expect(v.gearbox.gear).toBe(-1);
    expect(v.speed).toBeLessThan(-1);
  });

  it('kicks the rear out with handbrake and steering at speed', () => {
    const v = makeCar(track);
    v.setSpeed(25);
    run(v, track, 0.7, { steer: -1, handbrake: true }, NO_ASSISTS);
    expect(Math.abs(v.rearSlipAngle)).toBeGreaterThan(10 * DEG);
    expect(Math.abs(v.bodySlipAngle)).toBeGreaterThan(8 * DEG);
  });

  it('keeps a sudden lane change more stable with the stability assist', () => {
    const peakSlip = (assists: Assists): number => {
      const v = makeCar(track);
      v.setSpeed(45);
      let peak = 0;
      run(v, track, 0.6, { steer: -1 }, assists, () => (peak = Math.max(peak, Math.abs(v.bodySlipAngle))));
      run(v, track, 0.6, { steer: 1 }, assists, () => (peak = Math.max(peak, Math.abs(v.bodySlipAngle))));
      run(v, track, 1.5, {}, assists, () => (peak = Math.max(peak, Math.abs(v.bodySlipAngle))));
      return peak;
    };
    expect(peakSlip(FULL_ASSISTS)).toBeLessThan(peakSlip(NO_ASSISTS));
  });
});

describe('Vehicle on uneven ground', () => {
  it('rolls downhill with no input and holds with the handbrake', () => {
    const track = slopeTrack();
    const free = makeCar(track);
    run(free, track, 3, {});
    expect(free.speed).toBeLessThan(-0.3);
    const held = makeCar(track);
    run(held, track, 3, { handbrake: true });
    expect(Math.abs(held.speed)).toBeLessThan(0.05);
  });

  it('follows the road height on hills', () => {
    const track = slopeTrack();
    const v = makeCar(track);
    v.setSpeed(20);
    run(v, track, 5, { throttle: 0.5 });
    expect(Math.abs(v.y - v.q.height)).toBeLessThan(0.15);
  });

  it('takes off over a sharp crest at speed and lands again', () => {
    const track = bumpyTrack();
    const v = makeCar(track);
    v.setSpeed(42);
    let flew = false;
    let landedAfter = false;
    run(v, track, 4, { throttle: 0.6 }, FULL_ASSISTS, () => {
      if (v.airborne) flew = true;
      else if (flew) landedAfter = true;
    });
    expect(flew).toBe(true);
    expect(landedAfter).toBe(true);
  });
});

describe('Vehicle on a banked corner', () => {
  const track = bankedTrack();
  const radius = 200;
  const bank = 24 * DEG;

  function averageSideForce(speed: number): number {
    const v = makeCar(track);
    v.setSpeed(speed);
    v.yawRate = speed / radius;
    let sum = 0;
    let n = 0;
    const steps = Math.round(5 / DT);
    for (let i = 0; i < steps; i++) {
      const input: DriverInput = {
        ...emptyInput(),
        steer: purePursuitSteer(v, track, 18, 0),
        steerMode: 'direct',
        throttle: Math.max(0, Math.min(1, (speed - v.speed) * 0.6)),
      };
      v.step(DT, input, { track, gripScale: 1, assists: NO_ASSISTS });
      if (i > steps / 2) {
        sum += v.tireLateralForce;
        n++;
      }
    }
    expect(Math.abs(v.q.lateral)).toBeLessThan(2);
    return sum / n / (v.params.mass * 9.81);
  }

  it('needs almost no tire side force at the neutral speed', () => {
    const neutral = Math.sqrt(9.81 * radius * Math.tan(bank));
    expect(Math.abs(averageSideForce(neutral))).toBeLessThan(0.05);
  });

  it('needs outward tire force when slower than neutral', () => {
    const neutral = Math.sqrt(9.81 * radius * Math.tan(bank));
    expect(averageSideForce(neutral * 0.7)).toBeLessThan(-0.1);
  });
});

describe('drift intent', () => {
  const track = flatTrack();
  const rx7 = CARS.find((c) => c.id === 'mazda-rx7')!;

  function rx7Car(): Vehicle {
    const v = new Vehicle(deriveParams(rx7));
    v.placeAt(track, 0);
    v.setSpeed(18);
    return v;
  }

  it('catches unintended power oversteer when assists are on', () => {
    const v = rx7Car();
    let peak = 0;
    run(v, track, 1.0, { steer: -0.7, throttle: 0.3 });
    run(v, track, 2.5, { steer: -0.7, throttle: 1 }, FULL_ASSISTS, () => (peak = Math.max(peak, Math.abs(v.bodySlipAngle))));
    expect(peak).toBeLessThan(15 * DEG);
  });

  it('lets the player hold a drift started with the handbrake', () => {
    const v = rx7Car();
    v.setSpeed(22);
    run(v, track, 0.35, { steer: -1, handbrake: true });
    let sliding = 0;
    run(v, track, 1.5, { steer: -0.4, throttle: 1 }, FULL_ASSISTS, () => {
      if (Math.abs(v.bodySlipAngle) > 12 * DEG) sliding += DT;
    });
    expect(v.driftMode || sliding > 0.5).toBe(true);
    expect(sliding).toBeGreaterThan(0.5);
  });
});
