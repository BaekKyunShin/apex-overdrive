import type { TrackLayout } from '../../sim/track/track';

export type TrackTheme = 'proving' | 'city' | 'coastal' | 'alpine' | 'neon' | 'oval' | 'gp' | 'canyon' | 'sakura';

export interface TrackDef {
  id: string;
  name: { ko: string; en: string };
  theme: TrackTheme;
  layout: TrackLayout;
  /** 기본 랩 수. */
  laps: number;
  /** 출발선 위치(진행거리 m). */
  startS: number;
}
