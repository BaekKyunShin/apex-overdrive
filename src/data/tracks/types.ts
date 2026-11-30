import type { TrackLayout } from '../../sim/track/track';

export type TrackTheme = 'proving' | 'city' | 'coastal' | 'alpine' | 'neon' | 'oval' | 'gp' | 'canyon' | 'sakura';

/** 장식 고가도로: 시작·끝 점(x, z)과 상판 높이·폭(m). */
export interface Overpass {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  deckY: number;
  width: number;
}

/** 도시형 배경 설정(없으면 들판 배경). zoning: 건물 구역 판정 방식. */
export interface CitySceneryDef {
  zoning: 'city' | 'coast';
  overpass?: Overpass;
  /** 해안 도로: 바다 쪽 방호벽을 낮추고(광고판 없음) 그 위에 유리 난간, 산책로 나무는 성기게(바다가 보이게). */
  seaside?: boolean;
}

export interface TrackDef {
  id: string;
  name: { ko: string; en: string };
  theme: TrackTheme;
  layout: TrackLayout;
  /** 기본 랩 수. */
  laps: number;
  /** 출발선 위치(진행거리 m). */
  startS: number;
  /** 도시형 배경(건물·가로등·관중석·바다). 없으면 들판 배경. */
  scenery?: CitySceneryDef;
}
