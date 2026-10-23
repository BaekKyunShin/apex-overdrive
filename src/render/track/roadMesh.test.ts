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
