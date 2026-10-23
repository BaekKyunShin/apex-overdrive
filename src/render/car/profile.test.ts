import { describe, expect, it } from 'vitest';
import { Profile } from './profile';

describe('Profile (단조 3차 보간)', () => {
  it('제어점을 정확히 지난다', () => {
    const p = new Profile([
      [0, 1],
      [0.3, 2],
      [0.7, 1.5],
      [1, 0],
    ]);
    expect(p.at(0)).toBeCloseTo(1);
    expect(p.at(0.3)).toBeCloseTo(2);
    expect(p.at(0.7)).toBeCloseTo(1.5);
    expect(p.at(1)).toBeCloseTo(0);
  });

  it('구간 밖은 끝값으로 고정한다', () => {
    const p = new Profile([
      [0.2, 3],
      [0.8, 5],
    ]);
    expect(p.at(-1)).toBeCloseTo(3);
    expect(p.at(2)).toBeCloseTo(5);
  });

  it('단조 데이터 사이에서 넘치지 않는다(오버슈트 없음)', () => {
    const p = new Profile([
      [0, 0],
      [0.1, 0],
      [0.2, 1],
      [0.9, 1],
      [1, 1],
    ]);
    for (let t = 0; t <= 1; t += 0.005) {
      const v = p.at(t);
      expect(v).toBeGreaterThanOrEqual(-1e-9);
      expect(v).toBeLessThanOrEqual(1 + 1e-9);
    }
  });

  it('매끄럽다: 제어점에서 기울기가 끊기지 않는다', () => {
    const p = new Profile([
      [0, 0],
      [0.5, 1],
      [1, 0.4],
    ]);
    const h = 1e-4;
    const left = (p.at(0.5) - p.at(0.5 - h)) / h;
    const right = (p.at(0.5 + h) - p.at(0.5)) / h;
    expect(Math.abs(left - right)).toBeLessThan(0.01);
  });

  it('제어점이 하나면 상수', () => {
    const p = new Profile([[0.5, 2]]);
    expect(p.at(0)).toBe(2);
    expect(p.at(1)).toBe(2);
  });
});
