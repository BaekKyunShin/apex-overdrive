import { describe, expect, it } from 'vitest';
import { RaceSession, gridSlots } from './session';

const LEN = 1000;
const START = 100;

describe('gridSlots', () => {
  it('출발선 뒤로 두 줄 엇갈려 8m 간격, 첫 칸이 가장 앞', () => {
    const g = gridSlots(4, START, LEN, 3);
    expect(g).toHaveLength(4);
    expect(g[0]!.s).toBeCloseTo(START - 6, 6);
    expect(g[1]!.s).toBeCloseTo(START - 14, 6);
    expect(g[2]!.s).toBeCloseTo(START - 22, 6);
    expect(Math.sign(g[0]!.lateral)).toBe(-Math.sign(g[1]!.lateral));
    expect(Math.abs(g[0]!.lateral)).toBeCloseTo(3, 6);
  });

  it('출발선이 0 근처면 뒤쪽 칸은 트랙 끝으로 감긴다', () => {
    const g = gridSlots(2, 4, LEN, 3);
    expect(g[0]!.s).toBeCloseTo(LEN - 2, 6);
  });
});

/** 각 참가자의 위치를 직접 움직이는 시험용 세션. */
function makeSession(n: number, laps = 2) {
  const s = Array.from({ length: n }, (_, i) => START - 6 - i * 8);
  const session = new RaceSession(
    LEN,
    START,
    laps,
    s.map((_, i) => ({ id: `car${i}`, isPlayer: i === 0, s: () => (s[i]! % LEN + LEN) % LEN })),
    { countdownSeconds: 5, holdSeconds: 0.5 },
  );
  return { session, s };
}

describe('RaceSession', () => {
  it('신호등이 1초마다 하나씩 켜지고, 다 켜진 뒤 꺼지면 출발', () => {
    const { session } = makeSession(2);
    expect(session.phase).toBe('countdown');
    expect(session.canDrive).toBe(false);
    session.update(1.01);
    expect(session.lightsOn).toBe(1);
    session.update(3);
    expect(session.lightsOn).toBe(4);
    session.update(1.2);
    expect(session.lightsOn).toBe(5);
    expect(session.canDrive).toBe(false);
    session.update(0.4);
    expect(session.phase).toBe('racing');
    expect(session.canDrive).toBe(true);
    expect(session.lightsOn).toBe(0);
  });

  it('정해진 랩을 마치면 완주 시각이 남고, 플레이어가 끝나면 레이스 끝', () => {
    const { session, s } = makeSession(2, 1);
    session.update(5.6);
    const dt = 1 / 60;
    // car1이 조금 더 빠르다
    for (let t = 0; t < 40; t += dt) {
      s[0]! += 30 * dt;
      s[1]! += 33 * dt;
      session.update(dt);
    }
    expect(session.entrants[1]!.finishedAtMs).toBeDefined();
    expect(session.entrants[0]!.finishedAtMs).toBeDefined();
    expect(session.phase).toBe('finished');
    const order = session.standings().map((r) => r.id);
    expect(order).toEqual(['car1', 'car0']);
  });

  it('경주 중 순위는 달린 거리로 바뀐다', () => {
    const { session, s } = makeSession(2, 3);
    session.update(5.6);
    const dt = 1 / 60;
    for (let t = 0; t < 5; t += dt) {
      s[0]! += 30 * dt;
      s[1]! += 20 * dt;
      session.update(dt);
    }
    expect(session.standings()[0]!.id).toBe('car0');
    expect(session.positionOf('car0')).toBe(1);
  });
});

describe('선두와의 시간 차', () => {
  it('뒤차가 지금 있는 지점을 선두가 지난 시각과 지금 시각의 차', () => {
    const { session, s } = makeSession(2, 3);
    session.update(5.6);
    const dt = 1 / 60;
    // 둘 다 30m/s, car1은 60m 뒤에서 출발 → 약 2초 차
    s[1]! -= 52;
    for (let t = 0; t < 20; t += dt) {
      s[0]! += 30 * dt;
      s[1]! += 30 * dt;
      session.update(dt);
    }
    expect(session.gapToLeaderMs('car0')).toBe(0);
    const gap = session.gapToLeaderMs('car1')!;
    expect(gap).toBeGreaterThan(1800);
    expect(gap).toBeLessThan(2200);
  });

  it('섹터별 전체 최고 기록(보라색 판단용)', () => {
    const { session, s } = makeSession(2, 2);
    session.update(5.6);
    const dt = 1 / 60;
    for (let t = 0; t < 80; t += dt) {
      s[0]! += 30 * dt;
      s[1]! += 36 * dt;
      session.update(dt);
    }
    const best = session.bestSectorMs(0)!;
    const mine = session.entrants[0]!.progress.bestSectorsMs[0]!;
    expect(best).toBeLessThan(mine);
  });
});

describe('플레이어 강제 완주(기록 도전)', () => {
  it('랩 수가 Infinity면 몇 바퀴를 돌아도 스스로 끝나지 않는다', () => {
    const { session, s } = makeSession(1, Infinity);
    session.update(5.6);
    const dt = 1 / 60;
    for (let t = 0; t < 120; t += dt) {
      s[0]! += 30 * dt;
      session.update(dt);
    }
    expect(session.entrants[0]!.progress.lapsDone).toBeGreaterThanOrEqual(3);
    expect(session.phase).toBe('racing');
    expect(session.entrants[0]!.finishedAtMs).toBeUndefined();
  });

  it('finishPlayer(atMs): 플레이어 완주 시각을 그 값으로 두고 레이스를 끝낸다(두 번 불러도 처음 값)', () => {
    const { session, s } = makeSession(1, Infinity);
    session.update(5.6);
    s[0]! += 10;
    session.update(0.5);
    session.finishPlayer(61234.5);
    expect(session.phase).toBe('finished');
    expect(session.entrants[0]!.finishedAtMs).toBe(61234.5);
    session.finishPlayer(1);
    expect(session.entrants[0]!.finishedAtMs).toBe(61234.5);
    // 끝난 뒤에도 세션 시계는 돌지만 완주 시각은 그대로
    session.update(1);
    expect(session.entrants[0]!.finishedAtMs).toBe(61234.5);
  });
});
