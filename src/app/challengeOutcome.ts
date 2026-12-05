import type { SubmitResult } from '../save/ghostStore';
import { formatLapTime } from '../ui/hud/format';

/**
 * first 첫 기록 · best 신기록 · unsaved 더 빨랐지만 저장하지 못한 기록(모양이 틀림) · carBest 그 차의 이전 기록을 줄임
 * · tie 최고 기록과 같은 시각 · close 0.2초 안으로 못 깸 · carFirst 그 차로 처음 달린 판 · slower 그냥 못 깸.
 * 앞에 적은 것이 먼저다(같은 판이 여럿에 맞으면 앞의 것).
 */
export type OutcomeKind = 'first' | 'best' | 'unsaved' | 'carBest' | 'tie' | 'close' | 'carFirst' | 'slower';

export interface OutcomeRow {
  k: string;
  v: string;
  /** 숫자 색: best = 보라(--best, 신기록의 이번 시각), gain = 초록(--gain, 앞선 차이), behind = 노랑(--caution). 없으면 흰색. */
  tone?: 'best' | 'gain' | 'behind';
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
const NEXT = '다음 판부터 반투명한 차가 이 주행을 그대로 달립니다';
const UNSAVED = '기록을 저장하지 못했습니다';

/** 아까움 문구의 차이: 1/100초 정수로 세어 두 자리(0.00으로는 쓰지 않는다). */
function closeTitle(diffMs: number): string {
  const cs = Math.max(1, Math.round(diffMs / 10));
  return `${Math.floor(cs / 100)}.${String(cs % 100).padStart(2, '0')}초 차이 — 거의 다 왔습니다`;
}

/** 차이 초(세 자리). */
const secs = (ms: number): string => (Math.abs(ms) / 1000).toFixed(3);

/**
 * 기록 도전 한 판이 끝났을 때 결과 판에 쓸 것(저장 결과 + 이번 시각). 결과 판·알림·효과음을 무엇으로 할지 여기서 정한다.
 * 시간은 게임 표기(세 자리), 결과 판 차이도 세 자리, 아까움 문구만 두 자리.
 * saved = 저장소가 기록을 받았는지: 아니면 「다음 판부터 …」를 쓰지 않고, 더 빨랐던 판(unsaved)만 저장하지 못했다고 알린다.
 */
export function outcomeView(r: SubmitResult, lapMs: number, saved = true): OutcomeView {
  const now: OutcomeRow = { k: '이번', v: formatLapTime(lapMs) };
  const rows: OutcomeRow[] = [now];
  const next = saved ? { note: NEXT } : {};
  if (r.prevBestMs === undefined) return { kind: 'first', title: '첫 기록', rows, ...next };
  // 화면에 쓴 두 시각(formatLapTime은 ms를 내린다)의 차 — 랩 시각에는 소수 ms가 있어 그냥 빼면 끝자리가 어긋난다.
  // 내리면 같아지는 신기록(1ms 안으로 깸)만 신기록인지로 앞섬을 정한다.
  const diff = Math.floor(lapMs) - Math.floor(r.prevBestMs);
  const ahead = diff < 0 || (diff === 0 && r.newBest);
  // 같은 시각은 앞서지도 뒤지지도 않았다: 색 없는 ±.
  const gap: OutcomeRow = ahead
    ? { k: '차이', v: `${MINUS}${secs(diff)}`, tone: 'gain' }
    : diff === 0
      ? { k: '차이', v: `±${secs(0)}` }
      : { k: '차이', v: `+${secs(diff)}`, tone: 'behind' };
  rows.push({ k: r.newBest ? '이전 최고' : '최고', v: formatLapTime(r.prevBestMs) }, gap);
  if (r.newBest) {
    now.tone = 'best';
    return { kind: 'best', title: 'NEW BEST', rows, ...next };
  }
  // 앞섰는데 신기록이 아니면 저장하지 못한 판이다.
  if (ahead) return { kind: 'unsaved', rows, note: UNSAVED };
  if (r.carBest && r.prevCarBestMs !== undefined) return { kind: 'carBest', title: '이 차로는 가장 빠른 기록', rows };
  if (diff === 0) return { kind: 'tie', title: '최고 기록과 똑같습니다', rows };
  if (diff <= CLOSE_MS) return { kind: 'close', title: closeTitle(diff), rows };
  if (r.carBest) return { kind: 'carFirst', title: '이 차로 첫 기록', rows };
  return { kind: 'slower', rows };
}
