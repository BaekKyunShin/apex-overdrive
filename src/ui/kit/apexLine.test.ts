import { describe, expect, it } from 'vitest';
import { apexCurve, apexOffCorner, apexPathD, apexTailEnd } from './apexLine';

const start = { x: 0, y: 0 };
const apex = { x: 300, y: 60 };
const end = { x: 380, y: 240 };
const opts = { entry: { x: 1, y: 0 }, exit: { x: 0.2, y: 1 } };

describe('apexCurve — 에이펙스 라인(진입 → 정점 → 탈출)', () => {
  it('세 점을 지나는 3차 베지어 두 구간을 준다', () => {
    const c = apexCurve(start, apex, end, opts);
    expect(c.segments).toHaveLength(2);
    expect(c.segments[0]!.p0).toEqual(start);
    expect(c.segments[0]!.p3).toEqual(apex);
    expect(c.segments[1]!.p0).toEqual(apex);
    expect(c.segments[1]!.p3).toEqual(end);
  });

  it('정점에서 꺾이지 않는다(앞 구간의 끝 접선과 뒤 구간의 첫 접선이 같은 방향)', () => {
    const [a, b] = apexCurve(start, apex, end, opts).segments;
    const inDir = { x: a!.p3.x - a!.p2.x, y: a!.p3.y - a!.p2.y };
    const outDir = { x: b!.p1.x - b!.p0.x, y: b!.p1.y - b!.p0.y };
    const cross = inDir.x * outDir.y - inDir.y * outDir.x;
    const dot = inDir.x * outDir.x + inDir.y * outDir.y;
    expect(Math.abs(cross)).toBeLessThan(1e-6);
    expect(dot).toBeGreaterThan(0);
  });

  it('진입은 entry 방향으로 나가고 탈출은 exit 방향으로 들어온다', () => {
    const [a, b] = apexCurve(start, apex, end, opts).segments;
    // 진입 접선: p0 → p1 이 entry(가로)와 나란하다.
    expect(a!.p1.y - a!.p0.y).toBeCloseTo(0, 6);
    expect(a!.p1.x - a!.p0.x).toBeGreaterThan(0);
    // 탈출 접선: p2 → p3 이 exit과 나란하다.
    const ex = { x: b!.p3.x - b!.p2.x, y: b!.p3.y - b!.p2.y };
    expect(ex.x * 1 - ex.y * 0.2).toBeCloseTo(0, 6);
    expect(ex.y).toBeGreaterThan(0);
  });

  it('방향을 주지 않으면 양 끝은 정점을 향한 직선 방향', () => {
    const [a, b] = apexCurve(start, apex, end).segments;
    const chord = { x: apex.x - start.x, y: apex.y - start.y };
    const t = { x: a!.p1.x - a!.p0.x, y: a!.p1.y - a!.p0.y };
    expect(t.x * chord.y - t.y * chord.x).toBeCloseTo(0, 6);
    const chord2 = { x: end.x - apex.x, y: end.y - apex.y };
    const t2 = { x: b!.p3.x - b!.p2.x, y: b!.p3.y - b!.p2.y };
    expect(t2.x * chord2.y - t2.y * chord2.x).toBeCloseTo(0, 6);
  });
});

describe('apexCurve — 접선 길이', () => {
  const len = (a: { x: number; y: number }, b: { x: number; y: number }): number => Math.hypot(b.x - a.x, b.y - a.y);

  it('tension은 양 끝, apexTension은 정점 쪽 접선 길이(구간 길이의 배수)', () => {
    const [a, b] = apexCurve(start, apex, end, { ...opts, tension: 0.5, apexTension: 0.2 }).segments;
    const d1 = len(start, apex);
    const d2 = len(apex, end);
    expect(len(a!.p0, a!.p1)).toBeCloseTo(0.5 * d1, 6);
    expect(len(a!.p2, a!.p3)).toBeCloseTo(0.2 * d1, 6);
    expect(len(b!.p0, b!.p1)).toBeCloseTo(0.2 * d2, 6);
    expect(len(b!.p2, b!.p3)).toBeCloseTo(0.5 * d2, 6);
  });

  it('apexTension을 주지 않으면 tension과 같다', () => {
    const [a] = apexCurve(start, apex, end, { ...opts, tension: 0.3 }).segments;
    expect(len(a!.p2, a!.p3)).toBeCloseTo(len(a!.p0, a!.p1), 6);
  });
});

describe('apexPathD — SVG path 글자', () => {
  it('M 시작점 + C 두 구간, 소수 둘째 자리까지', () => {
    const d = apexPathD(apexCurve(start, apex, end, opts));
    expect(d.startsWith('M0 0C')).toBe(true);
    expect(d.endsWith(' 380 240')).toBe(true);
    expect(d.match(/C/g)).toHaveLength(2);
    expect(d).toContain(' 300 60C');
    expect(d).not.toMatch(/\.\d{3,}/);
  });
});

describe('apexOffCorner — 정점(점)을 글자 모서리에서 띄울 자리', () => {
  const corner = { x: 700, y: 500 };

  it('점의 가장자리가 모서리에서 gap만큼 떨어진다(오른쪽 위 대각선 바깥)', () => {
    const p = apexOffCorner(corner, 5, 14);
    expect(Math.hypot(p.x - corner.x, p.y - corner.y) - 5).toBeCloseTo(14, 6);
    expect(p.x).toBeGreaterThan(corner.x);
    expect(p.y).toBeLessThan(corner.y);
    expect(p.x - corner.x).toBeCloseTo(corner.y - p.y, 6);
  });

  it('점이 커져도 가장자리 간격은 그대로다(글자에 붙지 않는다)', () => {
    for (const r of [3, 5.6, 9]) {
      const p = apexOffCorner(corner, r, 12);
      expect(Math.hypot(p.x - corner.x, p.y - corner.y) - r).toBeGreaterThanOrEqual(12 - 1e-9);
    }
  });

  it('띄울 방향을 줄 수 있다', () => {
    const p = apexOffCorner(corner, 4, 10, { x: 1, y: 0 });
    expect(p).toEqual({ x: 714, y: 500 });
  });
});

describe('apexTailEnd — 꼬리가 끝나는 자리', () => {
  it('정점에서 탈출 방향으로 뻗어 주어진 높이에서 끝난다', () => {
    const p = apexTailEnd({ x: 100, y: 50 }, { x: 0.4, y: 1 }, 250);
    expect(p.y).toBe(250);
    expect(p.x).toBeCloseTo(100 + 0.4 * 200, 6);
  });

  it('끝 높이가 정점보다 위거나 탈출 방향이 내려가지 않으면 정점에서 끝난다(거꾸로 그리지 않는다)', () => {
    expect(apexTailEnd({ x: 100, y: 50 }, { x: 0.4, y: 1 }, 20)).toEqual({ x: 100, y: 50 });
    expect(apexTailEnd({ x: 100, y: 50 }, { x: 1, y: 0 }, 250)).toEqual({ x: 100, y: 50 });
  });
});
