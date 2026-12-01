import { describe, expect, it } from 'vitest';
import { PROVING_GROUND } from '../../data/tracks/proving';
import { buildTrack } from '../../sim/track/track';
import { SEAWALL } from '../water/seawall';
import { SEASIDE_KERB, SEASIDE, SEASIDE_PROMENADE, promenadeY, seasideProfile, wallHeightAt } from './seaside';

const track = buildTrack(PROVING_GROUND.layout);
const n = track.count;
const sp = track.spacing;

/** 트랙 점 i의 side 쪽 벽 + d 지점. */
function out(i: number, side: 1 | -1, d: number): [number, number] {
  const wall = side > 0 ? track.wallLeft[i]! : track.wallRight[i]!;
  return [track.px[i]! + track.lx[i]! * side * (wall + d), track.pz[i]! + track.lz[i]! * side * (wall + d)];
}

/** 진행거리 [s0, s1) 구간의 오른쪽(side −1)만 바다인 가짜 바다(점이 어느 트랙 점의 오른쪽 바깥인지로 판정). */
function seaRightOf(ranges: [number, number][]): (x: number, z: number) => boolean {
  const marks = new Set<string>();
  for (const [s0, s1] of ranges) {
    for (let s = s0; s < s1; s += sp) {
      const i = Math.round(s / sp) % n;
      const [x, z] = out(i, -1, SEASIDE.probe);
      marks.add(`${Math.round(x)},${Math.round(z)}`);
    }
  }
  return (x, z) => marks.has(`${Math.round(x)},${Math.round(z)}`);
}

const at = (a: Float32Array, s: number): number => a[Math.round(s / sp) % n]!;

describe('seasideProfile — 바다 쪽 낮은 방호벽 구간', () => {
  it('바다가 없으면 어디도 낮추지 않는다', () => {
    const p = seasideProfile(track, () => false);
    expect(Math.max(...p.left, ...p.right)).toBe(0);
  });

  it('바다 쪽(벽 + 40m가 바다)만, 그 구간 한가운데는 다 낮춘다', () => {
    const p = seasideProfile(track, seaRightOf([[300, 700]]));
    expect(Math.max(...p.left)).toBe(0);
    expect(at(p.right, 500)).toBe(1);
    expect(at(p.right, 100)).toBe(0);
    expect(at(p.right, 900)).toBe(0);
  });

  it('구간 끝에서 높이가 20~30m에 걸쳐 부드럽게 바뀐다', () => {
    const p = seasideProfile(track, seaRightOf([[300, 700]]));
    let maxStep = 0;
    for (let i = 0; i < n; i++) maxStep = Math.max(maxStep, Math.abs(p.right[(i + 1) % n]! - p.right[i]!));
    expect(maxStep).toBeLessThanOrEqual(sp / 20 + 1e-6);
    // 0에서 1까지 30m 안에 다 오른다.
    let first0 = -1;
    let first1 = -1;
    for (let s = 200; s < 500; s += sp) {
      if (at(p.right, s) > 0 && first0 < 0) first0 = s;
      if (at(p.right, s) >= 1 && first1 < 0) first1 = s;
    }
    expect(first1 - first0).toBeLessThanOrEqual(30);
    expect(first1 - first0).toBeGreaterThanOrEqual(20);
  });

  it('짧은 틈(40m 미만)은 메우고, 짧은 조각(40m 미만)은 버린다', () => {
    const gap = seasideProfile(track, seaRightOf([[300, 600], [625, 900]]));
    expect(at(gap.right, 612)).toBe(1);
    const bit = seasideProfile(track, seaRightOf([[300, 325]]));
    expect(Math.max(...bit.right)).toBe(0);
  });

  it('바다 쪽 방호벽은 연석 수준 받침(0.12~0.15m): 그 위 유리 너머로 수평선 아래 8° 넘게 열린다(눈 1.7m, 벽까지 약 10.8m)', () => {
    expect(SEASIDE_KERB).toBeGreaterThanOrEqual(0.12);
    expect(SEASIDE_KERB).toBeLessThanOrEqual(0.15);
    expect((Math.atan((1.7 - SEASIDE_KERB) / 10.8) * 180) / Math.PI).toBeGreaterThan(8);
  });

  it('바다 쪽 산책로는 노면보다 낮다: 구간 한가운데 SEASIDE_PROMENADE, 구간 밖은 노면, 노면보다 높아지지 않는다', () => {
    expect(promenadeY(2.8, 1)).toBeCloseTo(SEASIDE_PROMENADE, 6);
    expect(promenadeY(2.8, 0)).toBe(2.8);
    expect(promenadeY(2.8, 0.5)).toBeCloseTo((2.8 + SEASIDE_PROMENADE) / 2, 6);
    expect(promenadeY(0.3, 1)).toBe(0.3);
    // 안벽 갓돌(보도 + 0.05 + 솟음)은 잔잔한 수면(−1.2) 위 1.8m 이상: 파 마루·물거품이 보도에 닿지 않는다.
    expect(SEASIDE_PROMENADE + 0.05 + SEAWALL.capRise - -1.2).toBeGreaterThanOrEqual(1.8);
  });

  it('벽 높이: 0이면 원래 높이, 1이면 낮은 방호벽', () => {
    expect(wallHeightAt(0.95, 0)).toBe(0.95);
    expect(wallHeightAt(0.95, 1)).toBe(SEASIDE_KERB);
    expect(wallHeightAt(0.95, 0.5)).toBeCloseTo((0.95 + SEASIDE_KERB) / 2, 6);
  });
});
