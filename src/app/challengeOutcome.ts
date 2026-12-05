import type { SubmitResult } from '../save/ghostStore';
import { formatLapTime } from '../ui/hud/format';

export type OutcomeKind = 'first' | 'best' | 'carBest' | 'close' | 'slower';

export interface OutcomeRow {
  k: string;
  v: string;
  /** 숫자 색: best = 보라(--best), behind = 노랑(--caution). */
  tone?: 'best' | 'behind';
}

export interface OutcomeView {
  kind: OutcomeKind;
  title?: string;
  rows: OutcomeRow[];
  note?: string;
}

/** 아깝게 못 깼다고 말해 주는 차이(ms). */
export const CLOSE_MS = 200;
const MINUS = '−';
const NEXT = '다음부터 이 주행이 반투명한 차로 달립니다';

/**
 * 기록 도전 한 판이 끝났을 때 결과 판에 쓸 것(저장 결과 + 이번 시각). 결과 판·알림·효과음을 무엇으로 할지 여기서 정한다.
 * 시간은 게임 표기(세 자리), 결과 판 차이도 세 자리, 아까움 문구만 두 자리.
 */
export function outcomeView(r: SubmitResult, lapMs: number): OutcomeView {
  const rows: OutcomeRow[] = [{ k: '이번', v: formatLapTime(lapMs) }];
  if (r.prevBestMs === undefined) return { kind: 'first', title: '첫 기록', rows, note: NEXT };
  // 화면에 쓴 두 시각(formatLapTime은 ms를 내린다)의 차 — 랩 시각에는 소수 ms가 있어 그냥 빼면 끝자리가 어긋난다.
  // 신기록이면 0 이하, 아니면 0 이상이라 부호·색은 신기록인지로 정한다.
  const diff = Math.abs(Math.floor(lapMs) - Math.floor(r.prevBestMs));
  rows.push(
    { k: r.newBest ? '이전 최고' : '최고', v: formatLapTime(r.prevBestMs) },
    { k: '차이', v: `${r.newBest ? MINUS : '+'}${(diff / 1000).toFixed(3)}`, tone: r.newBest ? 'best' : 'behind' },
  );
  if (r.newBest) return { kind: 'best', title: 'NEW BEST', rows, note: NEXT };
  if (r.carBest) return { kind: 'carBest', title: '이 차로는 가장 빠른 기록', rows };
  if (diff <= CLOSE_MS) return { kind: 'close', title: `${(diff / 1000).toFixed(2)}초 차이 — 거의 다 왔습니다`, rows };
  return { kind: 'slower', rows };
}
