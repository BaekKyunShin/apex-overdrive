import { describe, expect, it } from 'vitest';
import { RaceSession } from '../sim/race/session';
import { raceInfo, type RaceInfoSource } from './raceInfo';

const LENGTH = 1000;

/** 플레이어 + 상대 두 대. 플레이어는 가운데 칸에서 출발한다. */
function session(laps = 3): { s: RaceSession; at: number[] } {
  const at = [-16, -8, -24];
  const s = new RaceSession(
    LENGTH,
    0,
    laps,
    [
      { id: 'player', isPlayer: true, s: () => at[0]! },
      { id: 'ai0', isPlayer: false, s: () => at[1]! },
      { id: 'ai1', isPlayer: false, s: () => at[2]! },
    ],
    { countdownSeconds: 1, holdSeconds: 0 },
  );
  return { s, at };
}

function source(s: RaceSession, mode: RaceInfoSource['mode'] = 'race'): RaceInfoSource {
  return { mode, session: s };
}

describe('진행 중인 레이스 요약(일시정지 화면용)', () => {
  it('카운트다운 중: 그리드 순위 · 1랩째 · 최고 랩 없음', () => {
    const { s } = session();
    s.update(0.1);
    expect(raceInfo(source(s))).toEqual({ position: 2, total: 3, lap: 1, laps: 3 });
  });

  it('달리는 중: 지금 순위와 랩(1부터), 이번 레이스의 내 최고 랩', () => {
    const { s, at } = session(3);
    // 신호등이 꺼질 때까지
    for (let i = 0; i < 200 && s.phase === 'countdown'; i++) s.update(0.01);
    expect(s.phase).toBe('racing');
    // 한 바퀴를 돌아 앞차를 제친다(1/120초씩, 초속 50m).
    for (let i = 0; i < 120 * 21; i++) {
      at[0] = (at[0]! + 50 / 120) % LENGTH;
      at[1] = (at[1]! + 45 / 120) % LENGTH;
      at[2] = (at[2]! + 40 / 120) % LENGTH;
      s.update(1 / 120);
    }
    const info = raceInfo(source(s))!;
    expect(info.position).toBe(1);
    expect(info.total).toBe(3);
    expect(info.lap).toBe(2);
    expect(info.laps).toBe(3);
    expect(info.bestLapMs).toBe(s.entrants[0]!.progress.bestLapMs);
    expect(info.bestLapMs).toBeGreaterThan(15_000);
  });

  it('메뉴 배경이거나 레이스가 끝났으면 없다', () => {
    const { s } = session();
    expect(raceInfo(source(s, 'menu'))).toBeUndefined();
    s.phase = 'finished';
    expect(raceInfo(source(s))).toBeUndefined();
  });
});

describe('기록 도전 요약(일시정지 한 줄: 목표 · 지금 차이)', () => {
  /** 기록 도전 세션: 플레이어 혼자, 랩 Infinity(SoloRun 랩 시각으로 끝낸다). */
  function solo(): RaceSession {
    return new RaceSession(LENGTH, 0, Infinity, [{ id: 'player', isPlayer: true, s: () => -6 }], { countdownSeconds: 1, holdSeconds: 0 });
  }

  it('목표와 지금 차이를 싣고, 순위·랩은 1 / 1(랩 수 Infinity를 그대로 쓰지 않는다)', () => {
    const s = solo();
    expect(raceInfo({ mode: 'race', session: s, challenge: { targetMs: 92410, gapMs: -420 } })).toEqual({
      position: 1,
      total: 1,
      lap: 1,
      laps: 1,
      kind: 'challenge',
      targetMs: 92410,
      gapMs: -420,
    });
  });

  it('첫 판(목표 없음)·출발 전(차이 없음)이면 그 값은 비운다', () => {
    const info = raceInfo({ mode: 'race', session: solo(), challenge: {} })!;
    expect(info.kind).toBe('challenge');
    expect('targetMs' in info).toBe(false);
    expect('gapMs' in info).toBe(false);
  });

  it('끝났거나 메뉴 배경이면 레이스처럼 없다', () => {
    const s = solo();
    expect(raceInfo({ mode: 'menu', session: s, challenge: {} })).toBeUndefined();
    s.finishPlayer(1000);
    expect(raceInfo({ mode: 'race', session: s, challenge: {} })).toBeUndefined();
  });
});
