import { describe, expect, it } from 'vitest';
import { buildTrack, createTrackQuery, type ControlPoint } from './track';

const DEG = Math.PI / 180;

function circle(radius: number, n: number, extra: Partial<ControlPoint> = {}): ControlPoint[] {
  return Array.from({ length: n }, (_, k) => {
    const a = (k / n) * Math.PI * 2;
    return { x: radius * Math.sin(a), z: radius * Math.cos(a), y: 0, ...extra };
  });
}

/** 원점에서 두 번 교차하는 8자. θ=0 교차점은 높이 8m(다리), θ=π 교차점은 0m. */
function figureEight(): ControlPoint[] {
  const n = 48;
  return Array.from({ length: n }, (_, k) => {
    const a = (k / n) * Math.PI * 2;
    return { x: 150 * Math.sin(a), z: 70 * Math.sin(a) * Math.cos(a) * 2, y: 4 + 4 * Math.cos(a) };
  });
}

describe('buildTrack', () => {
  const R = 100;
  const track = buildTrack({ points: circle(R, 24), defaultWidth: 12 });

  it('measures the loop length and samples it about every meter', () => {
    expect(track.length).toBeGreaterThan(2 * Math.PI * R * 0.995);
    expect(track.length).toBeLessThan(2 * Math.PI * R * 1.005);
    expect(track.spacing).toBeGreaterThan(0.95);
    expect(track.spacing).toBeLessThan(1.05);
    expect(track.count).toBe(Math.round(track.length / track.spacing));
  });

  it('closes the loop without a gap at the seam', () => {
    const last = track.count - 1;
    const gap = Math.hypot(track.px[0]! - track.px[last]!, track.pz[0]! - track.pz[last]!);
    expect(gap).toBeGreaterThan(track.spacing * 0.9);
    expect(gap).toBeLessThan(track.spacing * 1.1);
  });

  it('reports positive curvature of about 1/R for a left-turning circle', () => {
    // 제어점이 촘촘해야 스플라인이 원에 가깝다.
    const fine = buildTrack({ points: circle(R, 72), defaultWidth: 12 });
    for (const i of [0, 100, 300]) {
      expect(fine.curvature[i]!).toBeGreaterThan((1 / R) * 0.97);
      expect(fine.curvature[i]!).toBeLessThan((1 / R) * 1.03);
    }
  });

  it('builds unit tangent, left and normal vectors', () => {
    const i = 50;
    const t = [track.tx[i]!, track.ty[i]!, track.tz[i]!];
    const l = [track.lx[i]!, track.ly[i]!, track.lz[i]!];
    const n = [track.nx[i]!, track.ny[i]!, track.nz[i]!];
    for (const v of [t, l, n]) expect(Math.hypot(...v)).toBeCloseTo(1, 5);
    expect(t[0]! * l[0]! + t[1]! * l[1]! + t[2]! * l[2]!).toBeCloseTo(0, 5);
    expect(n[1]!).toBeCloseTo(1, 5);
  });
});

describe('track query', () => {
  const R = 100;
  const track = buildTrack({ points: circle(R, 24), defaultWidth: 12 });

  it('projects a centerline point to lateral 0 at the matching distance', () => {
    const q = createTrackQuery();
    const i = 200;
    track.query(track.px[i]!, 0, track.pz[i]!, q);
    expect(q.lateral).toBeCloseTo(0, 2);
    expect(q.s).toBeCloseTo(i * track.spacing, 1);
  });

  it('measures lateral offset positive to the left (inside of a left turn)', () => {
    const q = createTrackQuery();
    // 원의 안쪽(중심 방향)으로 5m
    const i = 120;
    const px = track.px[i]!;
    const pz = track.pz[i]!;
    const r = Math.hypot(px, pz);
    track.query(px * (1 - 5 / r), 0, pz * (1 - 5 / r), q);
    expect(q.lateral).toBeCloseTo(5, 1);
  });

  it('follows a moving point continuously with an index hint', () => {
    const q = createTrackQuery();
    track.query(track.px[10]!, 0, track.pz[10]!, q);
    let prevS = q.s;
    for (let i = 11; i < track.count + 20; i++) {
      const k = i % track.count;
      track.query(track.px[k]!, 0, track.pz[k]!, q, q.index);
      const ds = (q.s - prevS + track.length) % track.length;
      expect(ds).toBeGreaterThan(0.5);
      expect(ds).toBeLessThan(1.5);
      prevS = q.s;
    }
  });

  it('computes banked road height (left side lower for positive bank)', () => {
    const banked = buildTrack({ points: circle(R, 24, { bank: 10 }), defaultWidth: 12 });
    const q = createTrackQuery();
    const i = 120;
    const px = banked.px[i]!;
    const pz = banked.pz[i]!;
    const r = Math.hypot(px, pz);
    banked.query(px * (1 - 5 / r), 0, pz * (1 - 5 / r), q);
    expect(q.lateral).toBeCloseTo(5, 1);
    expect(q.height).toBeCloseTo(-5 * Math.tan(10 * DEG), 2);
    expect(q.ny).toBeCloseTo(Math.cos(10 * DEG), 3);
  });
});

describe('overlapping sections', () => {
  const track = buildTrack({ points: figureEight(), defaultWidth: 12 });

  it('picks the lower or upper road at a crossing by height', () => {
    const q = createTrackQuery();
    track.query(0, 0.5, 0, q);
    const lowerS = q.s;
    track.query(0, 8.5, 0, q);
    const upperS = q.s;
    expect(Math.abs(lowerS - upperS)).toBeGreaterThan(track.length * 0.3);
    track.query(0, 0.5, 0, q);
    expect(q.height).toBeLessThan(1.5);
  });

  it('stays on the same branch when a hint is given', () => {
    const q = createTrackQuery();
    track.query(0, 0.5, 0, q);
    const lowerIndex = q.index;
    // 힌트가 있으면 높이와 무관하게 연속 추적
    track.query(0.5, 8.5, 0.2, q, lowerIndex);
    expect(Math.abs(q.index - lowerIndex)).toBeLessThan(5);
  });
});
