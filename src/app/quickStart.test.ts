import { describe, expect, it } from 'vitest';
import type { StorageLike } from '../save/store';
import { QUICK_START_KEY, markQuickStart, takeQuickStart } from './quickStart';

function memory(): StorageLike & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v), removeItem: (k) => void data.delete(k) };
}
const broken: StorageLike = {
  getItem: () => {
    throw new Error('막힘');
  },
  setItem: () => {
    throw new Error('막힘');
  },
  removeItem: () => {},
};

describe('quickStart', () => {
  it('표시하면 다음 한 번만 그 종류(기본 레이스), 읽자마자 지운다', () => {
    const s = memory();
    expect(takeQuickStart(s)).toBeNull();
    markQuickStart(s);
    expect(s.data.get(QUICK_START_KEY)).toBe('1');
    expect(takeQuickStart(s)).toBe('race');
    expect(takeQuickStart(s)).toBeNull();
  });
  it('기록 도전에서 품질을 낮췄으면 다시 열린 뒤 기록 도전으로 출발한다', () => {
    const s = memory();
    markQuickStart(s, 'challenge');
    expect(takeQuickStart(s)).toBe('challenge');
    expect(takeQuickStart(s)).toBeNull();
  });
  it('모르는 값은 무시한다(메뉴로 연다)', () => {
    const s = memory();
    s.setItem(QUICK_START_KEY, 'x');
    expect(takeQuickStart(s)).toBeNull();
    expect(s.data.has(QUICK_START_KEY)).toBe(false);
  });
  it('저장소가 없거나 막혀 있으면 조용히 null(그냥 메뉴로 연다)', () => {
    markQuickStart(null);
    markQuickStart(broken);
    expect(takeQuickStart(null)).toBeNull();
    expect(takeQuickStart(broken)).toBeNull();
  });
});
