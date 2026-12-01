import { describe, expect, it } from 'vitest';
import type { PerfReading } from './perfProbe';
import { ADVICE, adviseQuality, mayAsk, recommendQuality, type AdviceGate } from './qualityAdvice';

/** 메뉴 rAF 간격 중앙값(ms)으로 잰 값. */
const reading = (frameMs: number): PerfReading => ({ frameMs, seconds: 4 });

describe('recommendQuality — 메뉴 프레임 간격 중앙값으로 판정', () => {
  it('60Hz(16.7ms)·120Hz(8.3ms)에 붙어 도는 빠른 PC는 묻지 않는다', () => {
    expect(recommendQuality('high', reading(16.7))).toBeUndefined();
    expect(recommendQuality('high', reading(8.3))).toBeUndefined();
  });
  it('경계(18ms, 약 55fps)까지는 묻지 않는다', () => {
    expect(ADVICE.slowMs).toBe(18);
    expect(recommendQuality('high', reading(18))).toBeUndefined();
  });
  it('조금 넘으면(18.1ms) 중간으로 충분하다', () => {
    expect(recommendQuality('high', reading(18.1))).toBe('medium');
  });
  it('25ms(40fps) → 중간으로도 모자라 낮음', () => {
    expect(recommendQuality('high', reading(25))).toBe('low');
  });
  it('낮음으로도 모자라도 낮음', () => {
    expect(recommendQuality('high', reading(100))).toBe('low');
  });
  it('지금 중간이면 낮음만 고려한다', () => {
    expect(recommendQuality('medium', reading(20))).toBe('low');
    expect(recommendQuality('medium', reading(16.7))).toBeUndefined();
  });
  it('이미 낮음이면 묻지 않는다', () => {
    expect(recommendQuality('low', reading(60))).toBeUndefined();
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
    expect(adviseQuality(gate, reading(25))).toBe('low');
    expect(adviseQuality(gate, reading(16.7))).toBeUndefined();
  });
  it('물어볼 수 없는 실행이면 느려도 묻지 않는다', () => {
    expect(adviseQuality({ ...gate, answered: true }, reading(25))).toBeUndefined();
  });
  it('perfcheck=slow(시험): 재지 않고 낮음을 권한다', () => {
    expect(adviseQuality({ ...gate, perfCheck: 'slow' }, undefined)).toBe('low');
    expect(adviseQuality({ ...gate, perfCheck: 'slow', answered: true }, undefined)).toBeUndefined();
  });
});
