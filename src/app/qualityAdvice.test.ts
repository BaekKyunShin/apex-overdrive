import { describe, expect, it } from 'vitest';
import type { PerfReading } from './perfProbe';
import { adviseQuality, mayAsk, recommendQuality, resolutionRelief, type AdviceGate } from './qualityAdvice';

const gpu = (frameMs: number, relief = 1) => ({ frameMs, source: 'gpu', seconds: 4, relief }) as PerfReading & { relief: number };
const interval = (frameMs: number) => ({ frameMs, source: 'interval', seconds: 4, relief: 1 }) as PerfReading & { relief: number };

describe('resolutionRelief — 해상도 자동 조절이 맨 아래 단계로 내렸을 때 비용 배수', () => {
  it('더 내릴 수 없으면 1', () => {
    expect(resolutionRelief(1, 1)).toBe(1);
    expect(resolutionRelief(0, 1)).toBe(1);
  });
  it('1.5배 → 1.0배: 픽셀 44%, 픽셀 비례 몫 75% → 약 0.58', () => {
    expect(resolutionRelief(1.5, 1)).toBeCloseTo(1 - 0.75 * (1 - 1 / 2.25), 5);
  });
});

describe('recommendQuality', () => {
  it('이 맥(1080p 높음 메뉴 8ms): 묻지 않는다', () => {
    expect(recommendQuality('high', gpu(8))).toBeUndefined();
  });
  it('메뉴 13ms(레이스 약 15ms) → 중간(약 12ms)', () => {
    expect(recommendQuality('high', gpu(13))).toBe('medium');
  });
  it('메뉴 20ms → 중간으로도 모자라 낮음', () => {
    expect(recommendQuality('high', gpu(20))).toBe('low');
  });
  it('낮음으로도 모자라도 낮음', () => {
    expect(recommendQuality('high', gpu(60))).toBe('low');
  });
  it('지금 중간이면 낮음만 고려한다', () => {
    expect(recommendQuality('medium', gpu(14))).toBe('low');
    expect(recommendQuality('medium', gpu(11))).toBeUndefined();
  });
  it('이미 낮음이면 묻지 않는다', () => {
    expect(recommendQuality('low', gpu(60))).toBeUndefined();
  });
  it('해상도 자동 조절로 해결되면 묻지 않는다(레티나 맥 높음 1.5배 → 1.0배)', () => {
    expect(recommendQuality('high', gpu(15, resolutionRelief(1.5, 1)))).toBeUndefined();
  });
  it('간격으로만 잰 값(사파리): 60Hz 상한(16.7ms)은 느린 것이 아니다, 20ms 이상만', () => {
    expect(recommendQuality('high', interval(16.7))).toBeUndefined();
    expect(recommendQuality('high', interval(25))).toBe('low');
  });
});

describe('mayAsk / adviseQuality', () => {
  const gate: AdviceGate = { menu: true, perfCheck: 'auto', urlQuality: false, answered: false, current: 'high' };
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
    expect(adviseQuality(gate, gpu(20))).toBe('low');
  });
  it('perfcheck=slow(시험): 재지 않고 낮음을 권한다', () => {
    expect(adviseQuality({ ...gate, perfCheck: 'slow' }, undefined)).toBe('low');
    expect(adviseQuality({ ...gate, perfCheck: 'slow', answered: true }, undefined)).toBeUndefined();
  });
});
