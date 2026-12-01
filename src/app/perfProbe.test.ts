import { describe, expect, it } from 'vitest';
import { PROBE, PerfProbe, median } from './perfProbe';
import { recommendQuality } from './qualityAdvice';

/** 조용한 프레임 n개(기본 간격 16.7ms). 표본으로 쓴 프레임 수를 돌려준다. */
function run(p: PerfProbe, n: number, quiet = true, interval = 16.7, cpu = 3, gpu?: number): number {
  let used = 0;
  for (let i = 0; i < n; i++) {
    if (!p.tick(interval, quiet)) continue;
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
    expect(p.tick(16.7, false)).toBe(false);
    expect(run(p, 59)).toBe(0);
    run(p, 10);
    expect(p.tick(PROBE.stallMs + 1, true)).toBe(false);
    expect(run(p, 59)).toBe(0);
  });

  it('시간은 rAF 간격으로 센다(100ms × 10 = 1초 warmup, × 20 = 2초), 간격이 없는 프레임은 쓰지 않는다', () => {
    const p = new PerfProbe();
    expect(p.tick(0, true)).toBe(false);
    expect(run(p, 10, true, 100)).toBe(0);
    expect(p.tick(0, true)).toBe(false);
    expect(run(p, 20, true, 100)).toBe(20);
    expect(p.reading()!.seconds).toBeCloseTo(2, 5);
  });

  it('간격 합이 경계에 딱 맞으면(60Hz) 반올림 오차와 상관없이 1·2·4초에서 끊는다', () => {
    const p = new PerfProbe();
    const hz60 = 1000 / 60;
    expect(run(p, 60, true, hz60)).toBe(0);
    expect(run(p, 119, true, hz60)).toBe(119);
    expect(p.reading()).toBeUndefined();
    expect(run(p, 1, true, hz60)).toBe(1);
    expect(p.reading()).toBeDefined();
    expect(run(p, 120, true, hz60)).toBe(120);
    expect(p.complete).toBe(true);
  });

  it('늘 느린 PC(간격 150ms, 7fps)도 멈춤으로 보지 않고 재서 낮음을 권한다', () => {
    const p = new PerfProbe();
    expect(run(p, 40, true, 150)).toBeGreaterThan(0);
    const reading = p.reading();
    expect(reading).toMatchObject({ source: 'interval', frameMs: 150 });
    expect(recommendQuality('high', { ...reading!, relief: 1 })).toBe('low');
  });

  it('멈춤은 이 PC의 평소 간격에 견준다(평소의 3배 또는 100ms 중 큰 값보다 길면)', () => {
    const fast = new PerfProbe();
    expect(run(fast, 70)).toBeGreaterThan(0);
    expect(fast.tick(200, true)).toBe(false); // 16.7ms 속에서 한 번 튄 200ms
    expect(run(fast, 59)).toBe(0);
    expect(run(fast, 10)).toBeGreaterThan(0);

    const slow = new PerfProbe();
    expect(run(slow, 10, true, 150)).toBeGreaterThan(0);
    expect(slow.tick(400, true)).toBe(true); // 150ms PC에서 400ms는 멈춤이 아니다
    expect(slow.tick(600, true)).toBe(false); // 평소의 3배를 넘으면 멈춤
    expect(run(slow, 7, true, 150)).toBe(0);
  });

  it('2초 미만이면 판정할 값이 없고, 4초를 모으면 끝나 더 재지 않는다', () => {
    const p = new PerfProbe();
    run(p, 60 + 90, true, 16.7, 3, 8);
    expect(p.reading()).toBeUndefined();
    run(p, 40, true, 16.7, 3, 8);
    expect(p.reading()).toBeDefined();
    run(p, 200, true, 16.7, 3, 8);
    expect(p.complete).toBe(true);
    expect(p.tick(16.7, true)).toBe(false);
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
