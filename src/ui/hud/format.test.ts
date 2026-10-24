import { describe, expect, it } from 'vitest';
import { deltaSign, driftGrade, formatDelta, formatDriftAngle, formatLapTime, formatPoints, gearLabel, speedDigits } from './format';

describe('formatLapTime', () => {
  it('formats minutes, seconds and milliseconds', () => {
    expect(formatLapTime(83456)).toBe('1:23.456');
    expect(formatLapTime(5000)).toBe('0:05.000');
    expect(formatLapTime(60000)).toBe('1:00.000');
    expect(formatLapTime(754321)).toBe('12:34.321');
  });

  it('truncates so it never shows time that has not elapsed yet', () => {
    expect(formatLapTime(59999.9)).toBe('0:59.999');
  });

  it('shows a placeholder when there is no time', () => {
    expect(formatLapTime(undefined)).toBe('--:--.---');
    expect(formatLapTime(Number.NaN)).toBe('--:--.---');
  });

  it('clamps negative times to zero', () => {
    expect(formatLapTime(-5)).toBe('0:00.000');
  });
});

describe('formatDelta', () => {
  it('shows a sign and hundredths of a second', () => {
    expect(formatDelta(420)).toBe('+0.42');
    // 음수는 + 와 폭이 같은 수학 기호 마이너스(U+2212)
    expect(formatDelta(-1200)).toBe('−1.20');
    expect(formatDelta(12345)).toBe('+12.35');
  });

  it('shows an unsigned zero when the delta rounds to zero', () => {
    expect(formatDelta(4)).toBe('±0.00');
    expect(formatDelta(-4)).toBe('±0.00');
  });
});

describe('deltaSign', () => {
  it('follows the displayed (rounded) value', () => {
    expect(deltaSign(-6)).toBe(-1);
    expect(deltaSign(-4)).toBe(0);
    expect(deltaSign(0)).toBe(0);
    expect(deltaSign(420)).toBe(1);
  });
});

describe('speedDigits', () => {
  it('pads to three digits and splits off the leading zeros', () => {
    expect(speedDigits(0)).toEqual({ lead: '00', value: '0' });
    expect(speedDigits(7.4)).toEqual({ lead: '00', value: '7' });
    expect(speedDigits(48.6)).toEqual({ lead: '0', value: '49' });
    expect(speedDigits(312)).toEqual({ lead: '', value: '312' });
  });

  it('uses the magnitude of a negative speed and grows past three digits', () => {
    expect(speedDigits(-20)).toEqual({ lead: '0', value: '20' });
    expect(speedDigits(1234)).toEqual({ lead: '', value: '1234' });
  });
});

describe('gearLabel', () => {
  it('names reverse, neutral and forward gears', () => {
    expect(gearLabel(-1, false)).toBe('R');
    expect(gearLabel(0, false)).toBe('N');
    expect(gearLabel(3, false)).toBe('3');
  });

  it('shows D for any forward gear of an electric car', () => {
    expect(gearLabel(1, true)).toBe('D');
    expect(gearLabel(2, true)).toBe('D');
    expect(gearLabel(-1, true)).toBe('R');
    expect(gearLabel(0, true)).toBe('N');
  });
});

describe('formatDriftAngle', () => {
  it('rounds the magnitude to whole degrees', () => {
    expect(formatDriftAngle(33.6)).toBe('34°');
    expect(formatDriftAngle(-12.2)).toBe('12°');
  });
});

describe('formatPoints', () => {
  it('rounds to whole points and groups thousands', () => {
    expect(formatPoints(0)).toBe('0');
    expect(formatPoints(999.4)).toBe('999');
    expect(formatPoints(1234.6)).toBe('1,235');
    expect(formatPoints(1234567)).toBe('1,234,567');
  });
});

describe('driftGrade', () => {
  it('names a banked drift by how many points it earned', () => {
    expect(driftGrade(120)).toBe('DRIFT');
    expect(driftGrade(300)).toBe('GOOD DRIFT');
    expect(driftGrade(800)).toBe('GREAT DRIFT');
    expect(driftGrade(2000)).toBe('INSANE DRIFT');
    expect(driftGrade(5000)).toBe('LEGENDARY DRIFT');
  });
});
