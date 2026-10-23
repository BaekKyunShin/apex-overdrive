import { describe, expect, it } from 'vitest';
import type { BufferGeometry } from 'three';
import { PROVING_GROUND } from '../../data/tracks/proving';
import { buildTrack, createTrackQuery } from '../../sim/track/track';
import { buildRoadGeometry, buildRunoffGeometry, buildCurbGeometry, buildWallGeometry } from './roadMesh';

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
