import { describe, expect, it } from 'vitest';
import { buildTrack, type ControlPoint } from './track';
import { SURFACES, surfaceAt } from './surfaces';

function circle(radius: number, n: number): ControlPoint[] {
  return Array.from({ length: n }, (_, k) => {
    const a = (k / n) * Math.PI * 2;
    return { x: radius * Math.sin(a), z: radius * Math.cos(a) };
  });
}

describe('surfaceAt', () => {
  it('returns asphalt on the road and grass runoff by default', () => {
    const t = buildTrack({ points: circle(400, 48), defaultWidth: 12 });
    expect(surfaceAt(t, 10, 0)).toBe('asphalt');
    expect(surfaceAt(t, 10, 5.9)).toBe('asphalt');
    expect(surfaceAt(t, 10, -9)).toBe('grass');
  });

  it('adds curbs automatically on the inside of a tight corner', () => {
    const t = buildTrack({ points: circle(60, 36), defaultWidth: 12 });
    // 왼쪽으로 도는 원: 안쪽 = 왼쪽(+)
    expect(surfaceAt(t, 50, 6.5)).toBe('curb');
    expect(surfaceAt(t, 50, 8.5)).toBe('grass');
  });

  it('applies section overrides for road and runoff surfaces', () => {
    const t = buildTrack({
      points: circle(400, 40),
      defaultWidth: 12,
      sections: [{ from: 0, to: 20, road: 'dirt', runoffRight: 'gravel', curbs: 'none' }],
    });
    const inSection = 5;
    const outside = Math.floor(t.count * 0.75);
    expect(surfaceAt(t, inSection, 0)).toBe('dirt');
    expect(surfaceAt(t, inSection, -9)).toBe('gravel');
    expect(surfaceAt(t, outside, 0)).toBe('asphalt');
    expect(surfaceAt(t, outside, -9)).toBe('grass');
  });

  it('gives lower grip and higher rolling drag off the road', () => {
    expect(SURFACES.grass.grip).toBeLessThan(SURFACES.asphalt.grip);
    expect(SURFACES.gravel.rolling).toBeGreaterThan(SURFACES.asphalt.rolling);
    expect(SURFACES.curb.rumble).toBeGreaterThan(0);
  });
});
