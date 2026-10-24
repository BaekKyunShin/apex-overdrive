import { describe, expect, it } from 'vitest';
import { standings } from './standings';

describe('standings', () => {
  it('달린 거리가 긴 차가 앞', () => {
    expect(standings([{ id: 'a', distance: 900 }, { id: 'b', distance: 1500 }, { id: 'c', distance: -10 }]).map((r) => r.id)).toEqual(['b', 'a', 'c']);
  });

  it('완주한 차는 도착 순서대로 맨 앞, 아직 달리는 차는 그 뒤', () => {
    const order = standings([
      { id: 'a', distance: 9000, finishedAtMs: 200_000 },
      { id: 'b', distance: 9100 },
      { id: 'c', distance: 9050, finishedAtMs: 190_000 },
    ]).map((r) => r.id);
    expect(order).toEqual(['c', 'a', 'b']);
  });

  it('순위 번호(1부터)와 선두와의 거리 차를 붙인다', () => {
    const s = standings([{ id: 'a', distance: 1000 }, { id: 'b', distance: 1200 }]);
    expect(s[0]).toMatchObject({ id: 'b', position: 1, gapM: 0 });
    expect(s[1]).toMatchObject({ id: 'a', position: 2, gapM: 200 });
  });
});
