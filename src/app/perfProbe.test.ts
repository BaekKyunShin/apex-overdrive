import { describe, expect, it } from 'vitest';
import { PROBE, PerfProbe, median } from './perfProbe';

const DT = 1 / 60;
/** 조용한 프레임 n개(간격 16.7ms). 표본으로 쓴 프레임 수를 돌려준다. */
function run(p: PerfProbe, n: number, quiet = true, interval = 16.7, cpu = 3, gpu?: number): number {
  let used = 0;
  for (let i = 0; i < n; i++) {
    if (!p.tick(DT, interval, quiet)) continue;
    used++;
    p.addCpu(cpu);
    if (gpu !== undefined) p.addGpu(gpu);
  }
  return used;
}

describe('median', () => {
  it('튀는 값에 흔들리지 않는다', () => {
    expect(median([5, 5, 5, 5, 80])).toBe(5);
    expect(median([])).toBe(0);
  });
});

describe('PerfProbe', () => {
  it('조용해진 뒤 warmup(1초)이 지나야 표본을 모은다', () => {
    const p = new PerfProbe();
    expect(run(p, 60)).toBe(0);
    expect(run(p, 30)).toBe(30);
  });

  it('조용하지 않거나 끊긴 프레임(간격 100ms 초과)이 오면 warmup부터 다시', () => {
    const p = new PerfProbe();
    run(p, 70);
    expect(p.tick(DT, 16.7, false)).toBe(false);
    expect(run(p, 59)).toBe(0);
    run(p, 10);
    expect(p.tick(DT, PROBE.stallMs + 1, true)).toBe(false);
    expect(run(p, 59)).toBe(0);
  });

  it('2초 미만이면 판정할 값이 없고, 4초를 모으면 끝나 더 재지 않는다', () => {
    const p = new PerfProbe();
    run(p, 60 + 90, true, 16.7, 3, 8);
    expect(p.reading()).toBeUndefined();
    run(p, 40, true, 16.7, 3, 8);
    expect(p.reading()).toBeDefined();
    run(p, 200, true, 16.7, 3, 8);
    expect(p.complete).toBe(true);
    expect(p.tick(DT, 16.7, true)).toBe(false);
  });

  it('GPU 시간이 있으면 GPU·CPU 중앙값 중 큰 값(주사율에 묶이지 않는다)', () => {
    const p = new PerfProbe();
    run(p, 60 + 240, true, 16.7, 3, 8);
    expect(p.reading()).toEqual({ frameMs: 8, source: 'gpu', seconds: expect.closeTo(4, 1) });
    const cpuBound = new PerfProbe();
    run(cpuBound, 60 + 240, true, 16.7, 11, 8);
    expect(cpuBound.reading()!.frameMs).toBe(11);
  });

  it('GPU 시간이 없으면(사파리) rAF 간격 중앙값', () => {
    const p = new PerfProbe();
    run(p, 60 + 240, true, 33.3, 3);
    expect(p.reading()).toMatchObject({ frameMs: 33.3, source: 'interval' });
  });
});
