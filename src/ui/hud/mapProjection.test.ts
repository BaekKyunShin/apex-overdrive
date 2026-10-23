import { describe, expect, it } from 'vitest';
import {
  enclosingCircle,
  fitMap,
  mapPoint,
  mapRotationDeg,
  markerRotationDeg,
  projectToMap,
  simplifyIndices,
  simplifyLoop,
  startLine,
} from './mapProjection';

function circleTrack(n: number, r: number, cx = 0, cz = 0): { xs: number[]; zs: number[] } {
  const xs: number[] = [];
  const zs: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    xs.push(cx + Math.cos(a) * r);
    zs.push(cz + Math.sin(a) * r);
  }
  return { xs, zs };
}

/** 직선 두 개 + 반원 두 개인 경기장형 트랙(약 1m 간격). */
function stadiumTrack(): { xs: number[]; zs: number[] } {
  const xs: number[] = [];
  const zs: number[] = [];
  const half = 600;
  const r = 200;
  for (let z = -half; z < half; z++) {
    xs.push(r);
    zs.push(z);
  }
  for (let a = 0; a < Math.PI; a += 1 / r) {
    xs.push(Math.cos(a) * r);
    zs.push(half + Math.sin(a) * r);
  }
  for (let z = half; z > -half; z--) {
    xs.push(-r);
    zs.push(z);
  }
  for (let a = Math.PI; a < Math.PI * 2; a += 1 / r) {
    xs.push(Math.cos(a) * r);
    zs.push(-half + Math.sin(a) * r);
  }
  return { xs, zs };
}

function bounds(xs: readonly number[], zs: readonly number[]): [number, number, number, number] {
  return [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
}

describe('simplifyIndices', () => {
  it('drops collinear points but keeps both ends', () => {
    expect(simplifyIndices([0, 1, 2, 3, 4], [0, 0, 0, 0, 0], 0.01)).toEqual([0, 4]);
  });

  it('keeps a corner that sticks out more than the tolerance', () => {
    expect(simplifyIndices([0, 1, 2, 2, 2], [0, 0, 0, 1, 2], 0.1)).toEqual([0, 2, 4]);
  });
});

describe('simplifyLoop', () => {
  it('fits a dense closed loop under the point budget', () => {
    const t = circleTrack(5000, 400);
    const s = simplifyLoop(t.xs, t.zs, 300);
    expect(s.xs.length).toBeLessThanOrEqual(300);
    expect(s.xs.length).toBeGreaterThan(30);
    expect(s.zs.length).toBe(s.xs.length);
  });

  it('keeps the first point, the overall bounds and only original points', () => {
    const t = stadiumTrack();
    const s = simplifyLoop(t.xs, t.zs, 300);
    expect(s.xs.length).toBeLessThanOrEqual(300);
    expect([s.xs[0], s.zs[0]]).toEqual([t.xs[0], t.zs[0]]);
    const a = bounds(t.xs, t.zs);
    const b = bounds(s.xs, s.zs);
    for (let i = 0; i < 4; i++) expect(Math.abs(a[i]! - b[i]!)).toBeLessThan(2);
    const original = new Set(t.xs.map((x, i) => `${x},${t.zs[i]}`));
    expect(s.xs.every((x, i) => original.has(`${x},${s.zs[i]}`))).toBe(true);
  });

  it('returns a short loop unchanged and ignores a repeated closing point', () => {
    const s = simplifyLoop([0, 10, 10, 0, 0], [0, 0, 10, 10, 0], 300);
    expect(s).toEqual({ xs: [0, 10, 10, 0], zs: [0, 0, 10, 10] });
  });
});

describe('enclosingCircle', () => {
  it('finds the circle through the corners of a square', () => {
    const c = enclosingCircle([0, 1, 1, 0], [0, 0, 1, 1]);
    expect(c.x).toBeCloseTo(0.5, 9);
    expect(c.z).toBeCloseTo(0.5, 9);
    expect(c.r).toBeCloseTo(Math.SQRT1_2, 9);
  });

  it('uses the longest side as the diameter for an obtuse triangle', () => {
    const c = enclosingCircle([0, 10, 5], [0, 0, 1]);
    expect(c.x).toBeCloseTo(5, 9);
    expect(c.z).toBeCloseTo(0, 9);
    expect(c.r).toBeCloseTo(5, 9);
  });

  it('recovers a circle from points on it', () => {
    const t = circleTrack(300, 250, 40, -70);
    const c = enclosingCircle(t.xs, t.zs);
    expect(c.x).toBeCloseTo(40, 6);
    expect(c.z).toBeCloseTo(-70, 6);
    expect(c.r).toBeCloseTo(250, 6);
  });

  it('contains every point of a scattered cloud and touches at least two', () => {
    let seed = 12345;
    const rand = (): number => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648) * 2 - 1;
    const xs: number[] = [];
    const zs: number[] = [];
    for (let i = 0; i < 400; i++) {
      xs.push(rand() * 300 + 50);
      zs.push(rand() * 120 - 20);
    }
    const c = enclosingCircle(xs, zs);
    let touching = 0;
    for (let i = 0; i < xs.length; i++) {
      const d = Math.hypot(xs[i]! - c.x, zs[i]! - c.z);
      expect(d).toBeLessThanOrEqual(c.r + 1e-9);
      if (c.r - d < 1e-6) touching++;
    }
    expect(touching).toBeGreaterThanOrEqual(2);
  });
});

describe('fitMap', () => {
  it('scales the smallest enclosing circle to the map radius', () => {
    const t = circleTrack(400, 400, 100, 30);
    const fit = fitMap(t.xs, t.zs, 80);
    expect(fit.cx).toBeCloseTo(100, 6);
    expect(fit.cz).toBeCloseTo(30, 6);
    expect(fit.scale).toBeCloseTo(0.2, 9);
  });

  it('keeps every track point inside the map radius at any heading', () => {
    const t = stadiumTrack();
    const fit = fitMap(t.xs, t.zs, 90);
    for (const yaw of [0, 0.7, 2, -2.5, Math.PI]) {
      for (let i = 0; i < t.xs.length; i += 7) {
        const p = projectToMap(t.xs[i]!, t.zs[i]!, fit, yaw);
        expect(Math.hypot(p.x, p.y)).toBeLessThanOrEqual(90 + 1e-6);
      }
    }
  });
});

describe('projectToMap', () => {
  const fit = { cx: 50, cz: -20, scale: 0.5 };

  it('puts the fit centre at the map origin', () => {
    const p = projectToMap(50, -20, fit, 1.3);
    expect(p.x).toBeCloseTo(0, 9);
    expect(p.y).toBeCloseTo(0, 9);
  });

  it('at yaw 0 shows +Z up and +X on the left (seen from above, not mirrored)', () => {
    const ahead = projectToMap(50, -10, fit, 0);
    expect(ahead.x).toBeCloseTo(0, 9);
    expect(ahead.y).toBeCloseTo(-5, 9);
    const plusX = projectToMap(60, -20, fit, 0);
    expect(plusX.x).toBeCloseTo(-5, 9);
    expect(plusX.y).toBeCloseTo(0, 9);
  });

  it('turns the map so the car always points up and its left stays on the left', () => {
    const px = 120;
    const pz = 40;
    for (const yaw of [0, 0.5, Math.PI / 2, 2.4, -1.1, Math.PI]) {
      const car = projectToMap(px, pz, fit, yaw);
      const ahead = projectToMap(px + Math.sin(yaw) * 10, pz + Math.cos(yaw) * 10, fit, yaw);
      expect(ahead.x - car.x).toBeCloseTo(0, 9);
      expect(ahead.y - car.y).toBeCloseTo(-5, 9);
      // 차의 왼쪽 = (cos yaw, -sin yaw)
      const left = projectToMap(px + Math.cos(yaw) * 10, pz - Math.sin(yaw) * 10, fit, yaw);
      expect(left.x - car.x).toBeCloseTo(-5, 9);
      expect(left.y - car.y).toBeCloseTo(0, 9);
    }
  });

  it('matches the unrotated map point turned by the SVG rotate() angle', () => {
    const yaw = 0.83;
    const a = mapRotationDeg(yaw) * (Math.PI / 180);
    const m = mapPoint(80, 5, fit);
    // SVG rotate(a): x' = x cos a − y sin a, y' = x sin a + y cos a
    const p = projectToMap(80, 5, fit, yaw);
    expect(p.x).toBeCloseTo(m.x * Math.cos(a) - m.y * Math.sin(a), 9);
    expect(p.y).toBeCloseTo(m.x * Math.sin(a) + m.y * Math.cos(a), 9);
  });

  it('writes into the given output object without allocating', () => {
    const out = { x: 0, y: 0 };
    expect(projectToMap(50, -10, fit, 0, out)).toBe(out);
  });
});

describe('markerRotationDeg', () => {
  const fit = { cx: 0, cz: 0, scale: 1 };

  it('points the marker along its own heading on the turned map', () => {
    for (const viewYaw of [0, 1, -2.2]) {
      for (const yaw of [0, 0.4, Math.PI / 2, -2.9]) {
        const from = projectToMap(30, 10, fit, viewYaw);
        const to = projectToMap(30 + Math.sin(yaw), 10 + Math.cos(yaw), fit, viewYaw);
        const r = markerRotationDeg(yaw, viewYaw) * (Math.PI / 180);
        // 위쪽(0,-1)을 시계 방향으로 r 돌린 방향
        expect(to.x - from.x).toBeCloseTo(Math.sin(r), 9);
        expect(to.y - from.y).toBeCloseTo(-Math.cos(r), 9);
      }
    }
  });

  it('is zero for the car the map is turned for', () => {
    expect(markerRotationDeg(1.7, 1.7)).toBe(0);
  });
});

describe('startLine', () => {
  it('returns the point and the unit direction of travel, wrapping around the loop', () => {
    const t = circleTrack(360, 100);
    const s0 = startLine(t.xs, t.zs, 0);
    expect(s0.x).toBeCloseTo(100, 9);
    expect(s0.z).toBeCloseTo(0, 9);
    expect(s0.tx).toBeCloseTo(0, 9);
    expect(s0.tz).toBeCloseTo(1, 9);
    const sEnd = startLine(t.xs, t.zs, 359);
    expect(Math.hypot(sEnd.tx, sEnd.tz)).toBeCloseTo(1, 9);
    expect(sEnd.tz).toBeGreaterThan(0.99);
  });
});
