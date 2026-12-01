import { describe, expect, it } from 'vitest';
import { measureFramePeriod, minInterval } from './framePeriod';

/** 정해 둔 시각을 차례로 주는 가짜 rAF(다음 콜백은 비동기로 부른다). */
function fakeRaf(times: readonly number[]): { raf: (cb: FrameRequestCallback) => number; calls: () => number } {
  let i = 0;
  const raf = (cb: FrameRequestCallback): number => {
    const t = times[i++];
    if (t !== undefined) queueMicrotask(() => cb(t));
    return i;
  };
  return { raf, calls: () => i };
}

describe('minInterval — rAF 시각들에서 가장 짧은 간격', () => {
  it('60Hz는 16.7, 30Hz 상한은 33.3, 50Hz는 20', () => {
    expect(minInterval([0, 16.7, 33.4, 50.1])).toBeCloseTo(16.7, 5);
    expect(minInterval([0, 33.3, 66.7, 133.3])).toBeCloseTo(33.3, 5);
    expect(minInterval([100, 120, 140, 180])).toBeCloseTo(20, 5);
  });
  it('긴 간격(멈칫한 프레임)이 섞여도 가장 짧은 것', () => {
    expect(minInterval([0, 50, 66.7, 200, 216.7])).toBeCloseTo(16.7, 5);
  });
  it('간격이 없으면 Infinity, 0 이하 간격은 무시', () => {
    expect(minInterval([])).toBe(Infinity);
    expect(minInterval([5])).toBe(Infinity);
    expect(minInterval([5, 5, 5])).toBe(Infinity);
    expect(minInterval([0, 0, 8.3])).toBeCloseTo(8.3, 5);
  });
});

describe('measureFramePeriod — 빈 rAF 몇 번으로 화면(브라우저)이 허락하는 가장 짧은 주기', () => {
  it('frames번 rAF를 받아 가장 짧은 간격을 낸다', async () => {
    const f = fakeRaf([1000, 1033.3, 1050, 1066.7, 1100]);
    await expect(measureFramePeriod(5, f.raf)).resolves.toBeCloseTo(16.7, 5);
    expect(f.calls()).toBe(5);
  });
  it('120Hz 화면은 8.3', async () => {
    const times = Array.from({ length: 12 }, (_, i) => 500 + i * 8.33);
    await expect(measureFramePeriod(12, fakeRaf(times).raf)).resolves.toBeCloseTo(8.33, 5);
  });
  it('한 번뿐이면 간격이 없어 Infinity', async () => {
    await expect(measureFramePeriod(1, fakeRaf([10]).raf)).resolves.toBe(Infinity);
  });
});
