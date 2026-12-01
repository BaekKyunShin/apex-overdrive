import { CITY_CIRCUIT } from './city';
import { COAST_CIRCUIT } from './coast';
import { PROVING_GROUND } from './proving';
import type { TrackDef } from './types';

/** 트랙 목록(메뉴·기록 화면 순서). 맨 앞이 기본 트랙: 1번 해안 코스, 2번 도심 서킷. */
export const TRACKS: readonly TrackDef[] = [COAST_CIRCUIT, CITY_CIRCUIT, PROVING_GROUND];

export function trackById(id: string): TrackDef | undefined {
  return TRACKS.find((t) => t.id === id);
}
