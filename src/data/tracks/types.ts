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
  /**
   * 해안선 규칙. 없으면(도심) 각 x열에서 가장 남쪽 트랙 점의 "가장 먼 벽 + 16m" 더 남쪽부터 바다.
   * 있으면 트랙 점마다 실제로 남쪽에 놓인 벽(진행 방향 고려)에서 margin(m) 더 남쪽부터: 해안 도로 바로 옆까지 바다가 온다.
   */
  shore?: { margin: number };
}

/**
 * 출발 전 시네마틱 맨 앞 항공 컷(월드 좌표 m): 카메라가 from → to로 천천히 움직이며 lookFrom → lookTo를 본다.
 * fov = 시작·끝 세로 화각(도). 길이는 cinematic.AERIAL.duration.
 */
export interface IntroAerial {
  from: [number, number, number];
  to: [number, number, number];
  lookFrom: [number, number, number];
  lookTo: [number, number, number];
  fov: [number, number];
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
  /** 출발 전 시네마틱 맨 앞에 넣는 항공 컷(없으면 드론 샷부터). */
  introAerial?: IntroAerial;
}
