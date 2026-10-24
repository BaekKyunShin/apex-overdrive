import { describe, expect, it } from 'vitest';
import { OvertakeTracker, overtakeNitro, overtakePoints, type OvertakeEvent } from './overtake';

const DT = 1 / 60;

/** 상대 차들은 제자리, 나는 from → to(m)로 seconds 동안 움직이며 사건을 모은다. */
function move(t: OvertakeTracker, from: number, to: number, others: number[], seconds: number, slip?: { index: number; factor: number }): OvertakeEvent[] {
  const out: OvertakeEvent[] = [];
  const n = Math.max(1, Math.round(seconds / DT));
  for (let k = 1; k <= n; k++) t.update(DT, from + ((to - from) * k) / n, others, slip?.index ?? -1, slip?.factor ?? 0, out);
  return out;
}

describe('OvertakeTracker: 추월 판정(달린 거리 순서)', () => {
  it('처음 순서는 기억만 하고 알리지 않는다', () => {
    const t = new OvertakeTracker();
    t.reset(0, [10, -10]);
    expect(move(t, 0, 2, [10, -10], 0.5)).toEqual([]);
  });

  it('앞차를 앞지르면 그 차 번호와 함께 한 번 알린다', () => {
    const t = new OvertakeTracker();
    t.reset(0, [10, -10]);
    expect(move(t, 0, 14, [10, -10], 1)).toEqual([{ index: 0, kind: 'gained', slipstream: false }]);
  });

  it('나란히 달리며 앞뒤가 조금씩 뒤바뀌어도(1m 이내) 여러 번 세지 않는다', () => {
    const t = new OvertakeTracker();
    t.reset(-5, [0]);
    const out: OvertakeEvent[] = [];
    for (let k = 0; k < 240; k++) t.update(DT, Math.sin(k * 0.3) * 0.8, [0], -1, 0, out);
    expect(out).toEqual([]);
    expect(move(t, 0, 3, [0], 0.3)).toHaveLength(1);
    for (let k = 0; k < 240; k++) t.update(DT, Math.sin(k * 0.3) * 0.8, [0], -1, 0, out);
    expect(out).toEqual([]);
  });

  it('뒤차에게 따라잡혀 순위를 잃으면 lost로 알린다', () => {
    const t = new OvertakeTracker();
    t.reset(0, [-10]);
    expect(move(t, 0, 0, [-10], 0.1)).toEqual([]);
    const out: OvertakeEvent[] = [];
    t.update(DT, 0, [3], -1, 0, out);
    expect(out).toEqual([{ index: 0, kind: 'lost', slipstream: false }]);
  });

  it('같은 차를 쿨다운(5초) 안에 다시 앞질러도 다시 세지 않는다(서로 주고받기 방지)', () => {
    const t = new OvertakeTracker({ cooldown: 5 });
    t.reset(0, [10]);
    expect(move(t, 0, 14, [10], 1)).toHaveLength(1);
    // 다시 뒤로 처졌다가 바로 또 앞지름: lost는 알리되 gained는 쿨다운 중이라 없다.
    const back = move(t, 14, 6, [10], 0.5);
    expect(back.map((e) => e.kind)).toEqual(['lost']);
    expect(move(t, 6, 14, [10], 0.5)).toEqual([]);
    // 쿨다운이 지난 뒤의 추월은 다시 센다.
    move(t, 14, 6, [10], 0.5);
    move(t, 6, 6, [10], 5);
    expect(move(t, 6, 14, [10], 0.5).map((e) => e.kind)).toEqual(['gained']);
  });

  it('그 차의 슬립스트림을 0.6초 넘게 탄 뒤 곧 앞지르면 SLIPSTREAM PASS', () => {
    const t = new OvertakeTracker();
    t.reset(0, [10, 40]);
    move(t, 0, 4, [10, 40], 1.2, { index: 0, factor: 0.6 });
    // 옆으로 빠져(슬립스트림 끝) 1.5초 동안 나란히 달린 뒤 앞지름
    move(t, 4, 9.5, [10, 40], 1.5);
    expect(move(t, 9.5, 12, [10, 40], 0.4)).toEqual([{ index: 0, kind: 'gained', slipstream: true }]);
  });

  it('슬립스트림을 너무 짧게 탔거나, 오래전에 탔거나, 다른 차 뒤였으면 그냥 OVERTAKE', () => {
    const short = new OvertakeTracker();
    short.reset(0, [10]);
    move(short, 0, 4, [10], 0.3, { index: 0, factor: 0.6 });
    expect(move(short, 4, 12, [10], 0.5)[0]!.slipstream).toBe(false);

    const old = new OvertakeTracker();
    old.reset(0, [10]);
    move(old, 0, 4, [10], 1.2, { index: 0, factor: 0.6 });
    move(old, 4, 8, [10], 6);
    expect(move(old, 8, 12, [10], 0.5)[0]!.slipstream).toBe(false);

    const other = new OvertakeTracker();
    other.reset(0, [10, 30]);
    move(other, 0, 4, [10, 30], 1.2, { index: 1, factor: 0.6 });
    expect(move(other, 4, 12, [10, 30], 0.5)[0]!).toEqual({ index: 0, kind: 'gained', slipstream: false });

    const weak = new OvertakeTracker();
    weak.reset(0, [10]);
    move(weak, 0, 4, [10], 1.2, { index: 0, factor: 0.05 });
    expect(move(weak, 4, 12, [10], 0.5)[0]!.slipstream).toBe(false);
  });

  it('상대 수가 바뀌면(새 레이스) 조용히 다시 기억한다', () => {
    const t = new OvertakeTracker();
    t.reset(0, [10]);
    expect(move(t, 0, 2, [10, 20, -5], 0.2)).toEqual([]);
    expect(move(t, 2, 12, [10, 20, -5], 0.5)).toEqual([{ index: 0, kind: 'gained', slipstream: false }]);
  });
});

describe('추월 보상', () => {
  it('슬립스트림 추월이 그냥 추월보다 점수·니트로가 크다', () => {
    expect(overtakePoints(true)).toBeGreaterThan(overtakePoints(false));
    expect(overtakeNitro(true)).toBeGreaterThan(overtakeNitro(false));
    expect(overtakeNitro(true)).toBeLessThanOrEqual(0.12);
    expect(overtakeNitro(false)).toBeGreaterThan(0);
  });
});
