import { describe, expect, it } from 'vitest';
import {
  arcPath,
  dialAngle,
  gMeterDot,
  polarPoint,
  powerFraction,
  powerTicks,
  redZoneFill,
  rpmFraction,
  shiftLightCount,
  tachScale,
  tachTicks,
} from './gauge';

describe('tachScale', () => {
  it('ends the dial on the first whole thousand at least 500 rpm past the redline', () => {
    expect(tachScale(900, 8000)).toEqual({ idle: 900, redline: 8000, max: 9000 });
    expect(tachScale(900, 9500)).toEqual({ idle: 900, redline: 9500, max: 10000 });
    expect(tachScale(750, 7100)).toEqual({ idle: 750, redline: 7100, max: 8000 });
  });
});

describe('rpmFraction', () => {
  const s = tachScale(900, 8000);

  it('maps idle to the start of the dial', () => {
    expect(rpmFraction(900, s)).toBe(0);
  });

  it('maps the redline to the redline mark, before the end of the dial', () => {
    expect(rpmFraction(8000, s)).toBeCloseTo(7100 / 8100, 10);
    expect(rpmFraction(9000, s)).toBe(1);
  });

  it('clamps below idle and above the dial maximum', () => {
    expect(rpmFraction(0, s)).toBe(0);
    expect(rpmFraction(20000, s)).toBe(1);
  });
});

describe('powerFraction', () => {
  it('runs from 0 to 100% of the motor redline and clamps', () => {
    expect(powerFraction(0, 16000)).toBe(0);
    expect(powerFraction(8000, 16000)).toBe(0.5);
    expect(powerFraction(20000, 16000)).toBe(1);
    expect(powerFraction(-100, 16000)).toBe(0);
  });

  it('stays at zero for a missing redline', () => {
    expect(powerFraction(1000, 0)).toBe(0);
  });
});

describe('redZoneFill', () => {
  it('stays empty until the needle reaches the redline mark', () => {
    expect(redZoneFill(0, 0.8)).toBe(0);
    expect(redZoneFill(0.8, 0.8)).toBe(0);
  });

  it('fills the red zone in step with the needle and tops out at the dial end', () => {
    expect(redZoneFill(0.9, 0.8)).toBeCloseTo(0.5, 10);
    expect(redZoneFill(1, 0.8)).toBe(1);
    expect(redZoneFill(1.4, 0.8)).toBe(1);
  });

  it('is always empty for a dial without a red zone', () => {
    expect(redZoneFill(1, 1)).toBe(0);
  });
});

describe('shiftLightCount', () => {
  const lit = (rpm: number): number => shiftLightCount(rpm, 900, 8000, 10);

  it('stays dark well below the redline', () => {
    expect(lit(900)).toBe(0);
    expect(lit(6000)).toBe(0);
  });

  it('lights every LED at the redline and above', () => {
    expect(lit(8000)).toBe(10);
    expect(lit(8200)).toBe(10);
  });

  it('fills one LED at a time and never goes backwards as rpm rises', () => {
    let prev = 0;
    const seen = new Set<number>();
    for (let rpm = 900; rpm <= 8000; rpm += 5) {
      const n = lit(rpm);
      expect(n).toBeGreaterThanOrEqual(prev);
      expect(n - prev).toBeLessThanOrEqual(1);
      seen.add(n);
      prev = n;
    }
    expect(seen.size).toBe(11);
  });
});

describe('dialAngle', () => {
  it('spreads 0..1 over a 240° dial centred on 12 o’clock', () => {
    expect(dialAngle(0)).toBe(-120);
    expect(dialAngle(0.5)).toBe(0);
    expect(dialAngle(1)).toBe(120);
  });
});

describe('polarPoint', () => {
  it('measures angles clockwise from 12 o’clock in screen space (y down)', () => {
    const at = (deg: number): [number, number] => {
      const p = polarPoint(100, 100, 50, deg);
      return [Math.round(p.x * 1e6) / 1e6, Math.round(p.y * 1e6) / 1e6];
    };
    expect(at(0)).toEqual([100, 50]);
    expect(at(90)).toEqual([150, 100]);
    expect(at(180)).toEqual([100, 150]);
    expect(at(-90)).toEqual([50, 100]);
  });
});

describe('arcPath', () => {
  it('draws a clockwise half circle over the top', () => {
    expect(arcPath(100, 100, 50, -90, 90)).toBe('M50 100A50 50 0 0 1 150 100');
  });

  it('sets the large-arc flag for the 240° dial', () => {
    expect(arcPath(120, 120, 100, -120, 120)).toBe('M33.4 170A100 100 0 1 1 206.6 170');
  });

  it('draws counter-clockwise when the range runs backwards', () => {
    // 오른쪽에서 위를 지나 왼쪽으로(sweep 0)
    expect(arcPath(100, 100, 50, 90, -90)).toBe('M150 100A50 50 0 0 0 50 100');
    // 아래쪽 틈을 왼쪽에서 오른쪽으로
    expect(arcPath(100, 100, 50, 225, 135)).toBe('M64.64 135.36A50 50 0 0 0 135.36 135.36');
  });

  it('draws nothing for an empty range', () => {
    expect(arcPath(100, 100, 50, 30, 30)).toBe('');
  });
});

describe('tachTicks', () => {
  const s = tachScale(900, 8000);
  const ticks = tachTicks(s);
  const majors = ticks.filter((t) => t.major);

  it('puts a labelled major tick on every thousand from idle to the dial end', () => {
    expect(majors.map((t) => t.label)).toEqual(['1', '2', '3', '4', '5', '6', '7', '8', '9']);
    expect(majors[0]!.fraction).toBeCloseTo(rpmFraction(1000, s), 10);
    expect(majors.at(-1)!.fraction).toBe(1);
  });

  it('adds an unlabelled minor tick halfway between majors', () => {
    const minors = ticks.filter((t) => !t.major);
    expect(minors).toHaveLength(8);
    expect(minors.every((t) => t.label === undefined)).toBe(true);
  });

  it('marks ticks at and past the redline as red, in dial order', () => {
    expect(ticks.filter((t) => t.red).map((t) => Math.round(s.idle + t.fraction * (s.max - s.idle)))).toEqual([
      8000, 8500, 9000,
    ]);
    for (let i = 1; i < ticks.length; i++) expect(ticks[i]!.fraction).toBeGreaterThan(ticks[i - 1]!.fraction);
  });
});

describe('powerTicks', () => {
  it('ticks every 10% with labels at 0, 50 and 100', () => {
    const ticks = powerTicks();
    expect(ticks).toHaveLength(11);
    expect(ticks.filter((t) => t.major).map((t) => [t.fraction, t.label])).toEqual([
      [0, '0'],
      [0.5, '50'],
      [1, '100'],
    ]);
    expect(ticks.some((t) => t.red)).toBe(false);
  });
});

describe('gMeterDot', () => {
  it('rests in the centre with no load', () => {
    expect(gMeterDot(0, 0, 1.5)).toEqual({ x: 0, y: 0 });
  });

  it('moves the way the driver is pushed', () => {
    // 오른쪽으로 쏠림 → 오른쪽, 가속 → 뒤(화면 아래), 제동 → 앞(위)
    expect(gMeterDot(0.75, 0, 1.5)).toEqual({ x: 0.5, y: 0 });
    expect(gMeterDot(0, 0.75, 1.5)).toEqual({ x: 0, y: 0.5 });
    expect(gMeterDot(0, -1.5, 1.5)).toEqual({ x: 0, y: -1 });
  });

  it('stays on the rim beyond the range, keeping the direction', () => {
    const d = gMeterDot(3, 3, 1.5);
    expect(d.x).toBeCloseTo(Math.SQRT1_2, 10);
    expect(d.y).toBeCloseTo(Math.SQRT1_2, 10);
  });
});
