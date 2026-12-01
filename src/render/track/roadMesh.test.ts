import { describe, expect, it } from 'vitest';
import type { BufferGeometry } from 'three';
import { COAST_CIRCUIT } from '../../data/tracks/coast';
import { PROVING_GROUND } from '../../data/tracks/proving';
import { buildTrack, createTrackQuery } from '../../sim/track/track';
import { buildRoadGeometry, buildRunoffGeometry, buildCurbGeometry, buildFenceGeometry, buildRailGeometry, buildRetainingGeometry, buildWallGeometry } from './roadMesh';
import { planCity } from './scenery/cityPlan';
import { SEASIDE_KERB, promenadeY } from './seaside';

const track = buildTrack(PROVING_GROUND.layout);

function finite(geo: BufferGeometry): boolean {
  const pos = geo.getAttribute('position').array;
  for (let i = 0; i < pos.length; i++) if (!Number.isFinite(pos[i]!)) return false;
  return true;
}

describe('road geometry', () => {
  const geo = buildRoadGeometry(track);

  it('has one ring of vertices per sample plus a closing ring', () => {
    expect(geo.getAttribute('position').count).toBe((track.count + 1) * 3);
    expect(geo.index!.count).toBe(track.count * 2 * 2 * 3);
    expect(finite(geo)).toBe(true);
  });

  it('places the road surface exactly where physics expects it', () => {
    const pos = geo.getAttribute('position');
    const q = createTrackQuery();
    for (const i of [10, 500, 1500, 2600]) {
      for (let k = 0; k < 3; k++) {
        const v = i * 3 + k;
        track.query(pos.getX(v), pos.getY(v), pos.getZ(v), q, i);
        expect(pos.getY(v)).toBeCloseTo(q.height, 2);
      }
    }
  });

  it('uses unit normals and continuous uv along the road', () => {
    const n = geo.getAttribute('normal');
    for (const v of [0, 33, 999]) expect(Math.hypot(n.getX(v), n.getY(v), n.getZ(v))).toBeCloseTo(1, 4);
    const uv = geo.getAttribute('uv');
    const last = track.count * 3;
    expect(uv.getY(last)).toBeGreaterThan(uv.getY(last - 3));
  });
});

describe('roadside geometry', () => {
  it('builds finite runoff, curb and wall meshes with vertex colors', () => {
    for (const geo of [buildRunoffGeometry(track), buildCurbGeometry(track), buildWallGeometry(track)]) {
      expect(geo.getAttribute('position').count).toBeGreaterThan(0);
      expect(finite(geo)).toBe(true);
    }
    expect(buildRunoffGeometry(track).getAttribute('color')).toBeDefined();
    expect(buildCurbGeometry(track).getAttribute('color')).toBeDefined();
  });
});

/** 삼각형 감김으로 계산한 면 방향이 정점 법선과 같은 쪽인 비율(뒷면 제거로 사라지는 면 검출). */
function windingAgreement(geo: BufferGeometry): number {
  const p = geo.getAttribute('position');
  const n = geo.getAttribute('normal');
  const idx = geo.index!;
  let ok = 0;
  let total = 0;
  for (let t = 0; t < idx.count; t += 3) {
    const a = idx.getX(t);
    const b = idx.getX(t + 1);
    const c = idx.getX(t + 2);
    const e1 = [p.getX(b) - p.getX(a), p.getY(b) - p.getY(a), p.getZ(b) - p.getZ(a)];
    const e2 = [p.getX(c) - p.getX(a), p.getY(c) - p.getY(a), p.getZ(c) - p.getZ(a)];
    const fn = [e1[1]! * e2[2]! - e1[2]! * e2[1]!, e1[2]! * e2[0]! - e1[0]! * e2[2]!, e1[0]! * e2[1]! - e1[1]! * e2[0]!];
    const len = Math.hypot(fn[0]!, fn[1]!, fn[2]!);
    if (len < 1e-9) continue;
    total++;
    if (fn[0]! * n.getX(a) + fn[1]! * n.getY(a) + fn[2]! * n.getZ(a) > 0) ok++;
  }
  return ok / total;
}

describe('면 방향(뒷면 제거)', () => {
  it('도로·런오프·벽의 삼각형 앞면이 법선 쪽(보이는 쪽)을 향한다', () => {
    expect(windingAgreement(buildRoadGeometry(track))).toBeGreaterThan(0.99);
    expect(windingAgreement(buildRunoffGeometry(track))).toBeGreaterThan(0.99);
    expect(windingAgreement(buildWallGeometry(track))).toBeGreaterThan(0.99);
  });
});

describe('해안 도로: 바다 쪽 낮은 방호벽 + 유리 난간', () => {
  const coast = buildTrack(COAST_CIRCUIT.layout);
  const low = planCity(coast, COAST_CIRCUIT, 7, 1).seaside;
  const rings = coast.count + 1;
  const blendAt = (side: 1 | -1, r: number): number => (side > 0 ? low.left : low.right)[r % coast.count]!;
  /** 벽 정점 묶음(쪽별 링마다 4개: 안쪽 아래·안쪽 위·윗면 안·윗면 밖)에서 안쪽 면 높이. */
  const wallRise = (geo: BufferGeometry, side: 1 | -1, r: number): number => {
    const p = geo.getAttribute('position');
    const base = (side > 0 ? 0 : rings * 4) + r * 4;
    return p.getY(base + 1) - p.getY(base);
  };
  const plain = buildWallGeometry(coast);
  const wall = buildWallGeometry(coast, 0.95, 0.35, low);
  const sea = (side: 1 | -1): number[] => {
    const out: number[] = [];
    for (let r = 0; r < coast.count; r++) if (blendAt(side, r) >= 1) out.push(r);
    return out;
  };
  const seaSide: 1 | -1 = sea(-1).length > sea(1).length ? -1 : 1;

  it('구간 정보가 없거나 다 0이면 지금 벽과 똑같다(도심 코스 불변)', () => {
    const zero = { left: new Float32Array(coast.count), right: new Float32Array(coast.count) };
    expect(buildWallGeometry(coast, 0.95, 0.35, zero).getAttribute('position').array).toEqual(plain.getAttribute('position').array);
    expect(buildFenceGeometry(coast, 0.95, 2.6, zero).getAttribute('position').array).toEqual(buildFenceGeometry(coast).getAttribute('position').array);
    const board = plain.getAttribute('aBoard');
    for (let v = 0; v < board.count; v++) expect(board.getX(v)).toBe(1);
  });

  it('바다 쪽 구간 한가운데는 낮은 방호벽(광고판 없음), 반대쪽과 구간 밖은 원래 높이(광고판 있음)', () => {
    const board = wall.getAttribute('aBoard');
    const r = sea(seaSide)[Math.floor(sea(seaSide).length / 2)]!;
    expect(wallRise(wall, seaSide, r)).toBeCloseTo(SEASIDE_KERB, 3);
    expect(board.getX((seaSide > 0 ? 0 : rings * 4) + r * 4 + 1)).toBe(0);
    expect(wallRise(wall, (-seaSide) as 1 | -1, r)).toBeCloseTo(0.95, 3);
    let far = 0;
    while (blendAt(seaSide, far) > 0) far += 50;
    expect(wallRise(wall, seaSide, far)).toBeCloseTo(0.95, 3);
    expect(board.getX((seaSide > 0 ? 0 : rings * 4) + far * 4 + 1)).toBe(1);
    expect(windingAgreement(wall)).toBeGreaterThan(0.99);
  });

  it('철망 펜스는 낮은 방호벽 구간에서 끝난다', () => {
    const fence = buildFenceGeometry(coast, 0.95, 2.6, low);
    const p = fence.getAttribute('position');
    const idx = fence.index!;
    const seaSet = new Set(sea(seaSide).map((r) => (seaSide > 0 ? 0 : rings * 2) + r * 2));
    for (let t = 0; t < idx.count; t++) {
      const v = idx.getX(t);
      const ringStart = v - (v % 2);
      expect(seaSet.has(ringStart), `fence vertex ${v}`).toBe(false);
    }
    expect(p.count).toBeGreaterThan(0);
  });

  it('유리 난간: 낮은 방호벽 위(벽 두께 가운데)에만, 벽 윗면에서 약 1m', () => {
    const rail = buildRailGeometry(coast, low)!;
    expect(rail).toBeDefined();
    const g = rail.glass.getAttribute('position');
    expect(g.count).toBeGreaterThan(0);
    const q = createTrackQuery();
    let hint = -1;
    for (let v = 0; v < g.count; v += 7) {
      coast.query(g.getX(v), g.getY(v), g.getZ(v), q, hint);
      hint = q.index;
      expect(blendAt(seaSide, q.index)).toBeGreaterThanOrEqual(0.5);
      const wallDist = seaSide > 0 ? coast.wallLeft[q.index]! : coast.wallRight[q.index]!;
      expect(Math.abs(Math.abs(q.lateral) - (wallDist + 0.175))).toBeLessThan(0.3);
      expect(Math.sign(q.lateral)).toBe(seaSide);
    }
    // 유리 판 한 장의 높이 ≈ 1m(연석 위).
    expect(g.getY(3) - g.getY(0)).toBeGreaterThan(0.9);
    expect(g.getY(3) - g.getY(0)).toBeLessThan(1.05);
    expect(rail.frame.getAttribute('position').count).toBeGreaterThan(0);
    expect(finite(rail.glass) && finite(rail.frame)).toBe(true);
  });

  it('옹벽: 바다 쪽 구간의 방호벽 바깥면이 노면(+받침)에서 낮춘 산책로 아래까지 내려간다', () => {
    const geo = buildRetainingGeometry(coast, low)!;
    const p = geo.getAttribute('position');
    expect(p.count).toBeGreaterThan(0);
    const q = createTrackQuery();
    let hint = -1;
    let lowest = Infinity;
    let inside = 0;
    let total = 0;
    for (let v = 0; v < p.count; v += 5) {
      coast.query(p.getX(v), p.getY(v), p.getZ(v), q, hint);
      hint = q.index;
      total++;
      if (blendAt(seaSide, q.index) > 0) inside++;
      expect(Math.sign(q.lateral)).toBe(seaSide);
      const wallDist = seaSide > 0 ? coast.wallLeft[q.index]! : coast.wallRight[q.index]!;
      expect(Math.abs(Math.abs(q.lateral) - (wallDist + 0.35))).toBeLessThan(0.3);
      lowest = Math.min(lowest, p.getY(v) - promenadeY(coast.py[q.index]!, blendAt(seaSide, q.index)));
    }
    expect(lowest).toBeLessThan(0);
    // 끝(구간 경계) 몇 점 말고는 모두 바다 쪽 구간 안.
    expect(inside / total).toBeGreaterThan(0.98);
    // 바다 쪽(산책로)에서 보이는 앞면: 삼각형 감김이 바깥(바다 쪽) 법선과 같은 쪽.
    expect(windingAgreement(geo)).toBeGreaterThan(0.99);
    const n = geo.getAttribute('normal');
    const q2 = createTrackQuery();
    coast.query(p.getX(0), p.getY(0), p.getZ(0), q2);
    expect(n.getX(0) * coast.lx[q2.index]! * seaSide + n.getZ(0) * coast.lz[q2.index]! * seaSide).toBeGreaterThan(0.9);
    expect(finite(geo)).toBe(true);
    expect(geo.getAttribute('aBoard').getX(0)).toBe(0);
  });

  it('바다가 없는 트랙에는 난간이 없다', () => {
    const zero = { left: new Float32Array(coast.count), right: new Float32Array(coast.count) };
    expect(buildRailGeometry(coast, zero)).toBeUndefined();
    expect(buildRetainingGeometry(coast, zero)).toBeUndefined();
  });
});
