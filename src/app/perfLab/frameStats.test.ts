import { describe, expect, it } from 'vitest';
import { compareAb, markerLift, spikeReport, summarize } from './frameStats';

describe('summarize', () => {
  it('평균·중앙값·백분위·최댓값을 낸다', () => {
    const v = Array.from({ length: 100 }, (_, i) => i + 1); // 1..100
    const s = summarize(v);
    expect(s.n).toBe(100);
    expect(s.mean).toBeCloseTo(50.5);
    expect(s.median).toBeCloseTo(50.5);
    expect(s.p95).toBeCloseTo(95, 0);
    expect(s.p99).toBeCloseTo(99, 0);
    expect(s.max).toBe(100);
  });

  it('비어 있으면 모두 0', () => {
    expect(summarize([])).toEqual({ n: 0, mean: 0, median: 0, p95: 0, p99: 0, max: 0 });
  });
});

describe('spikeReport', () => {
  it('중앙값의 배수를 넘는 프레임을 튐으로 보고 가장 흔한 간격(주기)을 찾는다', () => {
    // 8ms 프레임 사이에 10프레임마다 20ms
    const v = Array.from({ length: 200 }, (_, i) => (i % 10 === 9 ? 20 : 8));
    const r = spikeReport(v, 1.6);
    expect(r.threshold).toBeCloseTo(12.8);
    expect(r.count).toBe(20);
    expect(r.rate).toBeCloseTo(0.1);
    expect(r.period).toBe(10);
    expect(r.periodShare).toBeCloseTo(1);
    // 튄 프레임이 늘린 시간: (20 − 8) × 20 / 전체 시간
    expect(r.excessShare).toBeCloseTo((12 * 20) / (180 * 8 + 20 * 20));
  });

  it('주기가 없으면 가장 흔한 간격의 몫이 작다', () => {
    const idx = [3, 5, 12, 30, 31, 60, 77, 90, 140, 141, 190];
    const v = Array.from({ length: 200 }, (_, i) => (idx.includes(i) ? 25 : 8));
    const r = spikeReport(v, 1.6);
    expect(r.count).toBe(idx.length);
    expect(r.periodShare).toBeLessThan(0.3);
  });

  it('튀는 프레임이 없으면 주기 0', () => {
    const r = spikeReport(new Array(50).fill(8), 1.6);
    expect(r.count).toBe(0);
    expect(r.period).toBe(0);
    expect(r.excessShare).toBe(0);
  });
});

describe('markerLift', () => {
  it('표시가 있는 프레임과 없는 프레임의 튐 비율을 견준다', () => {
    const spikes = [true, false, false, true, false, false, true, false, false, false];
    const marker = [true, false, false, true, false, false, false, false, false, true];
    const l = markerLift(spikes, marker);
    expect(l.withMarker).toBeCloseTo(2 / 3);
    expect(l.without).toBeCloseTo(1 / 7);
    expect(l.markedFrames).toBe(3);
  });

  it('표시가 하나도 없으면 withMarker 0', () => {
    const l = markerLift([true, false], [false, false]);
    expect(l.withMarker).toBe(0);
    expect(l.markedFrames).toBe(0);
  });
});

describe('compareAb', () => {
  it('끈 쪽과 켠 쪽의 평균·중앙값 차이와 표준 오차를 낸다', () => {
    const on = [10, 10.2, 9.8, 10.1, 9.9];
    const off = [8, 8.2, 7.8, 8.1, 7.9];
    const r = compareAb(on, off);
    expect(r.on.mean).toBeCloseTo(10);
    expect(r.off.mean).toBeCloseTo(8);
    expect(r.saved).toBeCloseTo(2);
    expect(r.savedMedian).toBeCloseTo(2);
    expect(r.share).toBeCloseTo(0.2);
    expect(r.stderr).toBeGreaterThan(0);
    expect(r.stderr).toBeLessThan(0.2);
  });
});
