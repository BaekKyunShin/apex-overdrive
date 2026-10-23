import { describe, expect, it } from 'vitest';
import { buildTrack } from '../../sim/track/track';
import { CITY_CIRCUIT } from './city';

const track = buildTrack(CITY_CIRCUIT.layout);

describe('Neo City Circuit 레이아웃', () => {
  it('길이 3.4km ±5%', () => {
    expect(track.length).toBeGreaterThan(3400 * 0.95);
    expect(track.length).toBeLessThan(3400 * 1.05);
  });

  it('가장 좁은 코너 반지름이 12m 이상(시케인 포함)', () => {
    let minR = Infinity;
    for (let i = 0; i < track.count; i++) {
      const k = Math.abs(track.curvature[i]!);
      if (k > 1e-6) minR = Math.min(minR, 1 / k);
    }
    expect(minR).toBeGreaterThan(12);
  });

  it('서로 다른 구간의 도로·벽이 겹치지 않는다(입체 교차 없음)', () => {
    let overlaps = 0;
    for (let i = 0; i < track.count; i += 3) {
      for (let j = i + 3; j < track.count; j += 3) {
        const sep = Math.min(j - i, track.count - (j - i)) * track.spacing;
        if (sep < 120) continue;
        const d = Math.hypot(track.px[i]! - track.px[j]!, track.pz[i]! - track.pz[j]!);
        const need = Math.max(track.wallLeft[i]!, track.wallRight[i]!) + Math.max(track.wallLeft[j]!, track.wallRight[j]!) + 2;
        if (d < need) overlaps++;
      }
    }
    expect(overlaps).toBe(0);
  });

  it('출발선이 직선 위에 있다(곡률 거의 0)', () => {
    const i = Math.round(CITY_CIRCUIT.startS / track.spacing);
    for (let k = -60; k <= 60; k += 10) expect(Math.abs(track.curvature[i + k]!)).toBeLessThan(0.002);
  });
});
