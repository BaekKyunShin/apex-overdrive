import type { RaceSession } from '../sim/race/session';
import type { RaceInfo } from '../ui/menu/types';

export interface RaceInfoSource {
  /** menu: 메뉴 뒤 배경(레이스 정지), race: 주행. */
  mode: 'menu' | 'race';
  session: RaceSession;
}

/**
 * 진행 중인 레이스 요약(일시정지 화면이 보여 준다): 내 순위·전체 차 수·지금 랩·이번 레이스의 내 최고 랩.
 * 달리는 중(시네마틱·카운트다운 포함)에만 있고, 메뉴 배경이거나 레이스가 끝났으면 없다.
 */
export function raceInfo(s: RaceInfoSource): RaceInfo | undefined {
  const session = s.session;
  if (s.mode !== 'race' || session.phase === 'finished') return undefined;
  const me = session.entrants.find((e) => e.isPlayer);
  if (!me) return undefined;
  const info: RaceInfo = {
    position: session.positionOf(me.id),
    total: session.entrants.length,
    // 마지막 랩을 마치면 레이스가 끝나므로(위에서 걸러짐) 전체 랩 수를 넘지 않는다.
    lap: me.progress.lapsDone + 1,
    laps: session.laps,
  };
  if (me.progress.bestLapMs !== undefined) info.bestLapMs = me.progress.bestLapMs;
  return info;
}
