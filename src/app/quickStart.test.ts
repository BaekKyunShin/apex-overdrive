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
  it('표시하면 다음 한 번만 true, 읽자마자 지운다', () => {
    const s = memory();
    expect(takeQuickStart(s)).toBe(false);
    markQuickStart(s);
    expect(s.data.get(QUICK_START_KEY)).toBe('1');
    expect(takeQuickStart(s)).toBe(true);
    expect(takeQuickStart(s)).toBe(false);
  });
  it('저장소가 없거나 막혀 있으면 조용히 false(그냥 메뉴로 연다)', () => {
    markQuickStart(null);
    markQuickStart(broken);
    expect(takeQuickStart(null)).toBe(false);
    expect(takeQuickStart(broken)).toBe(false);
  });
});
