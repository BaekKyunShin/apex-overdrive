import { describe, expect, it } from 'vitest';
import { OCEAN_GRID_DEFAULTS, oceanGrid } from './oceanGrid';

describe('수면 격자(카메라 추종 동심 고리)', () => {
  const grid = oceanGrid(OCEAN_GRID_DEFAULTS);
  const pos = grid.geometry.getAttribute('position');
  const index = grid.geometry.getIndex()!;

  it('기본값: 안쪽 1m, 고리 140, 둘레 256칸, 바깥 8000m', () => {
    expect(OCEAN_GRID_DEFAULTS).toEqual({ inner: 1.0, rings: 140, segments: 256, outer: 8000 });
  });

  it('정점 수 ≤ 40k(중심 1 + 고리 × 둘레), position만 있다', () => {
    expect(pos.count).toBe(1 + 140 * 256);
    expect(pos.count).toBeLessThanOrEqual(40_000);
    expect(Object.keys(grid.geometry.attributes)).toEqual(['position']);
    expect(index.array).toBeInstanceOf(Uint16Array);
  });

  it('모든 정점이 y = 0 평면, 원점 중심', () => {
    for (let i = 0; i < pos.count; i++) expect(pos.getY(i)).toBe(0);
    expect(pos.getX(0)).toBe(0);
    expect(pos.getZ(0)).toBe(0);
  });

  it('첫 고리 간격 ≤ 1.2m, 마지막 반지름 ≥ outer', () => {
    expect(grid.radii.length).toBe(140);
    expect(grid.radii[0]).toBeLessThanOrEqual(1.2);
    expect(grid.radii[139]).toBeGreaterThanOrEqual(8000);
    // 정점의 실제 반지름도 같다.
    expect(Math.hypot(pos.getX(1), pos.getZ(1))).toBeCloseTo(grid.radii[0]!, 4);
    expect(Math.hypot(pos.getX(pos.count - 1), pos.getZ(pos.count - 1))).toBeCloseTo(grid.radii[139]!, 0);
  });

  it('고리 간격이 바깥으로 기하급수 증가(이웃 간격 비가 일정, 1~1.1)', () => {
    let prevGap = grid.radii[0]!;
    for (let j = 1; j < grid.radii.length; j++) {
      const gap = grid.radii[j]! - grid.radii[j - 1]!;
      const ratio = gap / prevGap;
      expect(ratio).toBeGreaterThan(1);
      expect(ratio).toBeLessThan(1.1);
      expect(ratio).toBeCloseTo(grid.ratio, 6);
      prevGap = gap;
    }
  });

  it('모든 삼각형이 위(+y)를 향하고 넓이가 있다', () => {
    const n = index.count / 3;
    expect(n).toBe(256 + 139 * 256 * 2);
    for (let t = 0; t < n; t++) {
      const a = index.getX(t * 3);
      const b = index.getX(t * 3 + 1);
      const c = index.getX(t * 3 + 2);
      const ux = pos.getX(b) - pos.getX(a);
      const uz = pos.getZ(b) - pos.getZ(a);
      const vx = pos.getX(c) - pos.getX(a);
      const vz = pos.getZ(c) - pos.getZ(a);
      // (b−a) × (c−a)의 y 성분
      expect(uz * vx - ux * vz).toBeGreaterThan(0);
    }
  });

  it('spacingAt: 고리 위에서 그 바깥 고리 간격, 멀리서는 둘레 간격과 비교해 큰 값', () => {
    for (const j of [0, 10, 50, 100, 138]) {
      const r = grid.radii[j]!;
      const radial = grid.radii[j + 1]! - r;
      const around = (2 * Math.PI * r) / 256;
      expect(grid.spacingAt(r)).toBeCloseTo(Math.max(radial, around), 3);
    }
    expect(grid.spacingAt(0)).toBeCloseTo(1, 6);
    // 운전자 눈높이에서 보는 20m 앞은 2m 안팎(3.5m 잔물결은 LOD로 빠지는 거리).
    expect(grid.spacingAt(20)).toBeGreaterThan(1.5);
    expect(grid.spacingAt(20)).toBeLessThan(2.5);
  });

  it('GLSL seaGridSpacing과 스냅 단위(가장 안쪽 간격)를 준다', () => {
    expect(grid.glsl).toContain('float seaGridSpacing(float r)');
    expect(grid.snap).toBe(1);
  });

  it('옵션을 바꾸면 그대로 따른다(저품질: 성긴 격자)', () => {
    const low = oceanGrid({ inner: 2, rings: 60, segments: 96, outer: 6000 });
    expect(low.geometry.getAttribute('position').count).toBe(1 + 60 * 96);
    expect(low.radii[0]).toBeCloseTo(2, 9);
    expect(low.radii[59]).toBeGreaterThanOrEqual(6000);
  });
});
