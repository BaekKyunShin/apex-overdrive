export interface RacerState {
  id: string;
  /** 출발선 기준 누적 거리(m). */
  distance: number;
  /** 완주한 레이스 시각(ms). 아직이면 없음. */
  finishedAtMs?: number;
}

export interface Standing extends RacerState {
  position: number;
  /** 선두와의 거리 차(m). 완주자는 0. */
  gapM: number;
}

/** 순위: 완주자는 도착 순, 나머지는 달린 거리 순. */
export function standings(racers: readonly RacerState[]): Standing[] {
  const sorted = [...racers].sort((a, b) => {
    const fa = a.finishedAtMs;
    const fb = b.finishedAtMs;
    if (fa !== undefined && fb !== undefined) return fa - fb;
    if (fa !== undefined) return -1;
    if (fb !== undefined) return 1;
    return b.distance - a.distance;
  });
  const lead = sorted[0]?.distance ?? 0;
  return sorted.map((r, i) => ({ ...r, position: i + 1, gapM: r.finishedAtMs !== undefined ? 0 : Math.max(0, lead - r.distance) }));
}
