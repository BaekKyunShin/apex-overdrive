import { describe, expect, it } from 'vitest';
import { ASSIST_LEVELS, ASSIST_SETS, assistsFor, isAssistLevel, nextAssistLevel } from './assistLevels';
import { FULL_ASSISTS, NO_ASSISTS } from './types';

describe('주행 보조 단계', () => {
  it('0 전체 · 1 드리프트만(ABS + 드리프트 보조) · 2 끔', () => {
    expect(ASSIST_LEVELS).toEqual([0, 1, 2]);
    expect(assistsFor(0)).toEqual(FULL_ASSISTS);
    expect(assistsFor(1)).toEqual({ stability: false, traction: false, abs: true, drift: true, autoGear: true });
    expect(assistsFor(2)).toEqual(NO_ASSISTS);
  });

  it('자동 변속은 어느 단계에서나 켜져 있다', () => {
    for (const level of ASSIST_LEVELS) expect(assistsFor(level).autoGear, `단계 ${level}`).toBe(true);
  });

  it('단계 표와 조회 함수는 같은 객체를 준다(물리 스텝마다 새로 만들지 않는다)', () => {
    for (const level of ASSIST_LEVELS) expect(assistsFor(level)).toBe(ASSIST_SETS[level]);
  });

  it('다음 단계: 전체 → 드리프트만 → 끔 → 전체', () => {
    expect(nextAssistLevel(0)).toBe(1);
    expect(nextAssistLevel(1)).toBe(2);
    expect(nextAssistLevel(2)).toBe(0);
  });

  it('단계 값인지 가려낸다(저장 데이터 검사용)', () => {
    expect([0, 1, 2].every(isAssistLevel)).toBe(true);
    for (const v of [3, -1, 0.5, '1', null, undefined]) expect(isAssistLevel(v), String(v)).toBe(false);
  });
});
