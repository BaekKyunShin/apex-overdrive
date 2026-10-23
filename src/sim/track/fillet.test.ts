import { describe, expect, it } from 'vitest';
import { filletLoop } from './fillet';
import { buildTrack, createTrackQuery } from './track';

const square = [
  { x: 0, z: 0, r: 20 },
  { x: 0, z: 200, r: 20 },
  { x: 200, z: 200, r: 20 },
  { x: 200, z: 0, r: 20 },
];

describe('filletLoop', () => {
  it('정사각형 + 반지름 20 코너: 트랙 길이 = 둘레 − 모서리 깎인 양(±1%)', () => {
    const { points } = filletLoop(square);
    const track = buildTrack({ points, defaultWidth: 12 });
    const want = 800 - 4 * (2 * 20 - (Math.PI * 20) / 2);
    expect(Math.abs(track.length - want) / want).toBeLessThan(0.01);
  });

  it('코너 한가운데 곡률 ≈ 1/반지름(±12%)', () => {
    const { points, apex } = filletLoop(square);
    const track = buildTrack({ points, defaultWidth: 12 });
    const p = points[apex[1]!]!;
    const q = track.query(p.x, 0, p.z, createTrackQuery());
    expect(Math.abs(Math.abs(q.curvature) - 1 / 20) / (1 / 20)).toBeLessThan(0.12);
  });

  it('직선 구간은 곧다(직선 한가운데 곡률 ≈ 0)', () => {
    const { points } = filletLoop(square);
    const track = buildTrack({ points, defaultWidth: 12 });
    const q = track.query(0, 0, 100, createTrackQuery());
    expect(Math.abs(q.curvature)).toBeLessThan(0.002);
  });

  it('꼭짓점 속성(폭·높이)이 코너 점에 실린다', () => {
    const { points, apex } = filletLoop([
      { x: 0, z: 0, r: 20, y: 0, width: 12 },
      { x: 0, z: 200, r: 20, y: 6, width: 16 },
      { x: 200, z: 200, r: 20, y: 6, width: 12 },
      { x: 200, z: 0, r: 20, y: 0, width: 12 },
    ]);
    expect(points[apex[1]!]!.y).toBeCloseTo(6);
    expect(points[apex[1]!]!.width).toBeCloseTo(16);
  });

  it('코너끼리 겹치면(반지름이 너무 크면) 오류', () => {
    expect(() =>
      filletLoop([
        { x: 0, z: 0, r: 90 },
        { x: 0, z: 100, r: 90 },
        { x: 100, z: 100, r: 90 },
        { x: 100, z: 0, r: 90 },
      ]),
    ).toThrow();
  });
});
