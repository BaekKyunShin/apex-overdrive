import { describe, expect, it } from 'vitest';
import { ENGINE_VOICES, engineBands, firingFrequency, synthEngineLoop } from './engineSynth';

const SR = 22050;

/** Goertzel: 특정 주파수 성분의 세기. */
function power(x: Float32Array, freq: number, sr: number): number {
  const w = (2 * Math.PI * freq) / sr;
  const c = 2 * Math.cos(w);
  let s1 = 0;
  let s2 = 0;
  for (let i = 0; i < x.length; i++) {
    const s0 = x[i]! + c * s1 - s2;
    s2 = s1;
    s1 = s0;
  }
  return s1 * s1 + s2 * s2 - c * s1 * s2;
}

describe('firingFrequency', () => {
  it('fires each cylinder once every two revolutions', () => {
    expect(firingFrequency(6000, 8)).toBeCloseTo(400);
    expect(firingFrequency(6000, 4)).toBeCloseTo(200);
  });
});

describe('engineBands', () => {
  it('covers idle to redline with overlapping bands', () => {
    const b = engineBands(900, 9000);
    expect(b[0]).toBe(900);
    expect(b[b.length - 1]!).toBeGreaterThanOrEqual(9000);
    for (let i = 1; i < b.length; i++) expect(b[i]! / b[i - 1]!).toBeLessThanOrEqual(1.31);
  });
});

describe('synthEngineLoop', () => {
  it('produces a finite, normalized loop made of whole engine cycles', () => {
    const loop = synthEngineLoop(ENGINE_VOICES.i6, 3000, 'on', SR);
    let peak = 0;
    for (const v of loop) {
      expect(Number.isFinite(v)).toBe(true);
      peak = Math.max(peak, Math.abs(v));
    }
    expect(peak).toBeGreaterThan(0.3);
    expect(peak).toBeLessThanOrEqual(1);
    const cycleSamples = (SR * 120) / 3000;
    const cycles = loop.length / cycleSamples;
    expect(Math.abs(cycles - Math.round(cycles))).toBeLessThan(0.02);
  });

  it('puts energy at the firing frequency rather than between harmonics', () => {
    const rpm = 3000;
    const loop = synthEngineLoop(ENGINE_VOICES.i6, rpm, 'on', SR);
    const f = firingFrequency(rpm, 6);
    expect(power(loop, f, SR)).toBeGreaterThan(power(loop, f * 1.5, SR) * 4);
  });

  it('sounds at a higher pitch with more cylinders at the same rpm', () => {
    const rpm = 3000;
    const v12 = synthEngineLoop(ENGINE_VOICES.v12, rpm, 'on', SR);
    const f12 = firingFrequency(rpm, 12);
    expect(power(v12, f12, SR)).toBeGreaterThan(power(v12, f12 / 2, SR));
  });

  it('loops without a click at the seam', () => {
    const loop = synthEngineLoop(ENGINE_VOICES['v8-cross'], 2500, 'on', SR);
    let typical = 0;
    for (let i = 1; i < loop.length; i++) typical += Math.abs(loop[i]! - loop[i - 1]!);
    typical /= loop.length - 1;
    const seam = Math.abs(loop[0]! - loop[loop.length - 1]!);
    expect(seam).toBeLessThan(typical * 6);
  });

  it('makes a quieter, darker off-throttle loop', () => {
    const on = synthEngineLoop(ENGINE_VOICES.v10, 5000, 'on', SR);
    const off = synthEngineLoop(ENGINE_VOICES.v10, 5000, 'off', SR);
    const rms = (x: Float32Array): number => Math.sqrt(x.reduce((a, v) => a + v * v, 0) / x.length);
    expect(rms(off)).toBeLessThan(rms(on));
  });

  it('synthesizes an electric motor whine', () => {
    const loop = synthEngineLoop(ENGINE_VOICES.electric, 8000, 'on', SR);
    expect(loop.length).toBeGreaterThan(SR * 0.3);
    expect(loop.some((v) => Math.abs(v) > 0.2)).toBe(true);
  });
});
