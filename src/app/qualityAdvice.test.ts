import { describe, expect, it } from 'vitest';
import type { QualityLevel } from '../render/core/quality';
import { PerfProbe, type PerfReading } from './perfProbe';
import { ADVICE, adviseQuality, mayAsk, recommendQuality, type AdviceGate } from './qualityAdvice';

const HZ60 = 1000 / 60;

/** 화면 주기(ms)에서 이 간격 무늬를 되풀이해 메뉴 표본을 다 모은 값. */
function measure(period: number, pattern: readonly number[]): PerfReading {
  const p = new PerfProbe(period);
  let now = 10_000;
  for (let i = 0; !p.complete && i < 10_000; i++) {
    const interval = pattern[i % pattern.length]!;
    now += interval;
    p.tick(interval, now, true);
  }
  return p.reading()!;
}

const judge = (period: number, pattern: readonly number[], current: QualityLevel = 'high') => recommendQuality(current, measure(period, pattern));

const repeat = (value: number, n: number): number[] => Array.from({ length: n }, () => value);

describe('recommendQuality — 화면 주기 기준 놓친 프레임 비율', () => {
  it('놓친 비율 25% 이상이면 낮음', () => {
    expect(ADVICE.missShare).toBe(0.25);
    expect(recommendQuality('high', { missRatio: 0.25, medianMs: 16.7, seconds: 4 })).toBe('low');
    expect(recommendQuality('high', { missRatio: 0.24, medianMs: 16.7, seconds: 4 })).toBeUndefined();
  });

  it('빠른 PC: 60Hz에 붙어 돈다 → 묻지 않는다', () => {
    expect(judge(HZ60, [16.7])).toBeUndefined();
  });
  it('빠른 PC: 30fps로 묶인 화면(절전 모드·4K 30Hz)에서 33.3에 붙어 돈다 → 묻지 않는다', () => {
    expect(judge(33.3, [33.3])).toBeUndefined();
  });
  it('빠른 PC: 50Hz 화면에서 20에 붙어 돈다 → 묻지 않는다', () => {
    expect(judge(20, [20])).toBeUndefined();
  });
  it('120Hz 화면에서 약 100fps(8.3·16.7 섞임) → 묻지 않는다', () => {
    expect(judge(8.33, [8.33, 8.33, 8.33, 16.7])).toBeUndefined();
  });
  it('60Hz에서 늘 30fps인 느린 PC → 낮음', () => {
    expect(judge(HZ60, [33.3])).toBe('low');
  });
  it('60Hz에서 60% 16.7 · 40% 33.3 → 낮음', () => {
    expect(judge(HZ60, [16.7, 33.3, 16.7, 33.3, 16.7])).toBe('low');
  });
  it('60Hz에서 10%만 놓친다(경계 PC) → 묻지 않는다', () => {
    expect(judge(HZ60, [...repeat(16.7, 9), 33.3])).toBeUndefined();
  });
  it('30fps로 묶인 화면에서 40%가 66.7(15fps)인 느린 PC → 낮음', () => {
    expect(judge(33.3, [33.3, 66.7, 33.3, 66.7, 33.3])).toBe('low');
  });
  it('지금 중간이어도 낮음을 권한다', () => {
    expect(judge(HZ60, [33.3], 'medium')).toBe('low');
  });
  it('이미 낮음이면 묻지 않는다', () => {
    expect(judge(HZ60, [33.3], 'low')).toBeUndefined();
  });
});

describe('mayAsk / adviseQuality', () => {
  const gate: AdviceGate = { menu: true, perfCheck: 'auto', urlQuality: false, answered: false, current: 'high' };
  const slow: PerfReading = { missRatio: 0.6, medianMs: 33.3, seconds: 4 };
  const fast: PerfReading = { missRatio: 0, medianMs: 16.7, seconds: 4 };
  it('메뉴로 시작했고, 끄지 않았고, 주소로 품질을 정하지 않았고, 답한 적 없고, 낮음이 아닐 때만', () => {
    expect(mayAsk(gate)).toBe(true);
    expect(mayAsk({ ...gate, menu: false })).toBe(false);
    expect(mayAsk({ ...gate, perfCheck: 'off' })).toBe(false);
    expect(mayAsk({ ...gate, urlQuality: true })).toBe(false);
    expect(mayAsk({ ...gate, answered: true })).toBe(false);
    expect(mayAsk({ ...gate, current: 'low' })).toBe(false);
  });
  it('덜 쟀으면 묻지 않는다', () => {
    expect(adviseQuality(gate, undefined)).toBeUndefined();
    expect(adviseQuality(gate, slow)).toBe('low');
    expect(adviseQuality(gate, fast)).toBeUndefined();
  });
  it('물어볼 수 없는 실행이면 느려도 묻지 않는다', () => {
    expect(adviseQuality({ ...gate, answered: true }, slow)).toBeUndefined();
  });
  it('perfcheck=slow(시험): 재지 않고 낮음을 권한다', () => {
    expect(adviseQuality({ ...gate, perfCheck: 'slow' }, undefined)).toBe('low');
    expect(adviseQuality({ ...gate, perfCheck: 'slow', answered: true }, undefined)).toBeUndefined();
  });
});
