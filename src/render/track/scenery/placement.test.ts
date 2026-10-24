import { describe, expect, it } from 'vitest';
import { CITY_CIRCUIT } from '../../../data/tracks/city';
import { buildTrack } from '../../../sim/track/track';
import { Footprints, TrackField, nearestSampleGrid } from './placement';

const track = buildTrack(CITY_CIRCUIT.layout);
const field = new TrackField(track);

describe('TrackField', () => {
  it('도로 중심은 막혀 있고, 벽에서 충분히 먼 곳은 비어 있다', () => {
    const i = 500;
    expect(field.clear(track.px[i]!, track.pz[i]!, 0)).toBe(false);
    const far = field.distance(track.px[i]! + track.lx[i]! * 200, track.pz[i]! + track.lz[i]! * 200);
    expect(far).toBeGreaterThan(100);
  });

  it('벽 바로 바깥 + 여유보다 가까우면 막힌다', () => {
    const i = 800;
    const wall = track.wallLeft[i]!;
    const x = (d: number) => track.px[i]! + track.lx[i]! * d;
    const z = (d: number) => track.pz[i]! + track.lz[i]! * d;
    expect(field.clear(x(wall + 1), z(wall + 1), 3)).toBe(false);
    expect(field.clear(x(wall + 6), z(wall + 6), 3)).toBe(true);
  });

  it('사각 부지(회전 포함)가 트랙 어디와도 겹치지 않는지 판정한다', () => {
    const i = 300;
    const yaw = Math.atan2(track.tx[i]!, track.tz[i]!);
    const cx = track.px[i]!;
    const cz = track.pz[i]!;
    expect(field.rectClear(cx, cz, yaw, 20, 20, 2)).toBe(false);
    const off = track.wallLeft[i]! + 30;
    expect(field.rectClear(cx + track.lx[i]! * off, cz + track.lz[i]! * off, yaw, 20, 20, 2)).toBe(true);
  });
});

describe('Footprints', () => {
  it('겹치는 부지는 거부하고 떨어진 부지는 받는다', () => {
    const f = new Footprints();
    expect(f.tryAdd(0, 0, 0, 20, 10)).toBe(true);
    expect(f.tryAdd(5, 3, 0.3, 20, 10)).toBe(false);
    expect(f.tryAdd(40, 0, 0, 20, 10)).toBe(true);
    expect(f.tryAdd(0, 40, Math.PI / 4, 10, 10)).toBe(true);
  });

  it('add는 겹쳐도 부지를 더하고, 이후 겹침 판정에 쓰인다', () => {
    const f = new Footprints();
    f.tryAdd(0, 0, 0, 20, 10);
    f.add(5, 0, 0, 20, 10);
    expect(f.count).toBe(2);
    // x 11~17: 첫 부지(−10~10)와는 안 겹치고 더한 부지(−5~15)와만 겹친다.
    expect(f.overlaps(14, 0, 0, 6, 6)).toBe(true);
  });
});

describe('nearestSampleGrid (점프 플러딩)', () => {
  it('격자 칸마다 가장 가까운 트랙 샘플을 무차별 탐색과 거의 같게 찾는다', () => {
    const g = nearestSampleGrid(track, -400, -700, 12, 160, 160);
    let worse = 0;
    for (let k = 0; k < 300; k++) {
      const cx = (k * 37) % 160;
      const cz = (k * 91) % 160;
      const x = -400 + (cx + 0.5) * 12;
      const z = -700 + (cz + 0.5) * 12;
      let best = Infinity;
      for (let i = 0; i < track.count; i += 2) best = Math.min(best, Math.hypot(x - track.px[i]!, z - track.pz[i]!));
      const j = g.index[cz * 160 + cx]!;
      const got = Math.hypot(x - track.px[j]!, z - track.pz[j]!);
      if (got > best + 6) worse++;
    }
    expect(worse).toBeLessThan(6);
  });
});
