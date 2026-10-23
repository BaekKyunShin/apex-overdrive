import { describe, expect, it } from 'vitest';
import { Gearbox, gearRedlineSpeeds, torqueShape, type EngineSpec } from './powertrain';

const na: EngineSpec = { electric: false, cylinders: 6, idleRpm: 900, redlineRpm: 9000, peakTorqueRpm: 6300, peakPowerRpm: 8400, turbo: false };
const turbo: EngineSpec = { electric: false, cylinders: 8, idleRpm: 800, redlineRpm: 7200, peakTorqueRpm: 2500, peakPowerRpm: 6700, turbo: true };
const ev: EngineSpec = { electric: true, cylinders: 0, idleRpm: 0, redlineRpm: 16000, peakTorqueRpm: 5500, peakPowerRpm: 5500, turbo: false };

function argmax(fn: (rpm: number) => number, from: number, to: number): number {
  let best = -Infinity;
  let at = from;
  for (let r = from; r <= to; r += 10) {
    const v = fn(r);
    if (v > best) {
      best = v;
      at = r;
    }
  }
  return at;
}

describe('torqueShape', () => {
  it('reaches peak torque at the peak torque rpm', () => {
    expect(argmax((r) => torqueShape(r, na), 900, 9000)).toBeCloseTo(6300, -2);
    expect(torqueShape(6300, na)).toBeCloseTo(1, 5);
  });

  it('reaches peak power at the peak power rpm', () => {
    for (const e of [na, turbo]) {
      const at = argmax((r) => torqueShape(r, e) * r, e.idleRpm, e.redlineRpm);
      expect(Math.abs(at - e.peakPowerRpm)).toBeLessThan(150);
    }
  });

  it('keeps a turbo torque plateau and makes some torque at idle', () => {
    expect(torqueShape(3500, turbo)).toBeGreaterThan(0.97);
    expect(torqueShape(turbo.idleRpm, turbo)).toBeGreaterThan(0.2);
    expect(torqueShape(na.idleRpm, na)).toBeGreaterThan(0.3);
  });

  it('gives an electric motor constant torque then constant power', () => {
    expect(torqueShape(1000, ev)).toBeCloseTo(1);
    expect(torqueShape(11000, ev) * 11000).toBeCloseTo(5500, -1);
  });
});

describe('gearRedlineSpeeds', () => {
  it('spreads gears geometrically up to the top gear speed', () => {
    const v = gearRedlineSpeeds(7, 100, 0.3);
    expect(v).toHaveLength(7);
    expect(v[6]).toBeCloseTo(100);
    expect(v[0]).toBeCloseTo(30);
    const q = v[1]! / v[0]!;
    for (let i = 1; i < 7; i++) expect(v[i]! / v[i - 1]!).toBeCloseTo(q, 6);
  });
});

describe('Gearbox', () => {
  const speeds = gearRedlineSpeeds(6, 90, 0.3);

  it('maps road speed to engine rpm in the current gear', () => {
    const g = new Gearbox(speeds, 7000, 900, 0.15);
    expect(g.rpmAt(speeds[0]!, 1)).toBeCloseTo(7000);
    expect(g.rpmAt(speeds[0]! / 2, 1)).toBeCloseTo(3500);
  });

  it('upshifts near the redline and cuts drive while shifting', () => {
    const g = new Gearbox(speeds, 7000, 900, 0.15);
    g.updateAuto(speeds[0]! * 0.98, 1, 1 / 120);
    expect(g.gear).toBe(2);
    expect(g.shifting).toBe(true);
    for (let i = 0; i < 20; i++) g.updateAuto(speeds[0]! * 0.98, 1, 1 / 120);
    expect(g.shifting).toBe(false);
  });

  it('does not hunt between gears right after an upshift', () => {
    const g = new Gearbox(speeds, 7000, 900, 0.15);
    const v = speeds[0]! * 0.98;
    for (let i = 0; i < 240; i++) g.updateAuto(v, 1, 1 / 120);
    expect(g.gear).toBe(2);
  });

  it('downshifts when the rpm falls low', () => {
    const g = new Gearbox(speeds, 7000, 900, 0.15);
    g.gear = 4;
    for (let i = 0; i < 120; i++) g.updateAuto(speeds[3]! * 0.3, 0, 1 / 120);
    expect(g.gear).toBeLessThan(4);
  });

  it('supports manual shifts within range', () => {
    const g = new Gearbox(speeds, 7000, 900, 0.15);
    g.shiftDown();
    expect(g.gear).toBe(1);
    g.shiftUp();
    expect(g.gear).toBe(2);
    g.gear = 6;
    g.shiftUp();
    expect(g.gear).toBe(6);
  });
});

describe('Gearbox.tick', () => {
  it('finishes a manual shift over time without auto shifting', () => {
    const g = new Gearbox(gearRedlineSpeeds(6, 90, 0.3), 7000, 900, 0.1);
    g.shiftUp();
    expect(g.shifting).toBe(true);
    for (let i = 0; i < 15; i++) g.tick(1 / 120);
    expect(g.shifting).toBe(false);
    expect(g.gear).toBe(2);
  });
});
