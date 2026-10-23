import { describe, expect, it } from 'vitest';
import { FixedStepper } from './fixedStep';

describe('FixedStepper', () => {
  it('runs whole steps and reports the leftover as alpha', () => {
    const s = new FixedStepper(1 / 120, 8);
    const r = s.advance(2.5 / 120);
    expect(r.steps).toBe(2);
    expect(r.alpha).toBeCloseTo(0.5);
  });

  it('carries the remainder into the next frame', () => {
    const s = new FixedStepper(0.01, 8);
    s.advance(0.015);
    const r = s.advance(0.006);
    expect(r.steps).toBe(1);
    expect(r.alpha).toBeCloseTo(0.1);
  });

  it('caps the number of steps and drops the backlog', () => {
    const s = new FixedStepper(0.01, 5);
    const r = s.advance(1);
    expect(r.steps).toBe(5);
    const next = s.advance(0.001);
    expect(next.steps).toBe(0);
  });

  it('ignores invalid frame times', () => {
    const s = new FixedStepper(0.01, 5);
    expect(s.advance(-1).steps).toBe(0);
    expect(s.advance(Number.NaN).steps).toBe(0);
  });
});
