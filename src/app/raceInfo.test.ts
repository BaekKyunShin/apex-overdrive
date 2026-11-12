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
