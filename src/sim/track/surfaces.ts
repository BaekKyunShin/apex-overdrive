import type { Track } from './track';

export const SURFACE_IDS = ['asphalt', 'curb', 'grass', 'gravel', 'sand', 'dirt', 'snow'] as const;
export type SurfaceId = (typeof SURFACE_IDS)[number];

export interface SurfaceProps {
  /** 타이어 그립 배수. */
  grip: number;
  /** 구름저항 계수(하중 대비). */
  rolling: number;
  /** 차체·카메라 진동 세기(0~1). */
  rumble: number;
  /** 바퀴가 일으키는 먼지 세기(0~1). */
  dust: number;
}

export const SURFACES: Record<SurfaceId, SurfaceProps> = {
  asphalt: { grip: 1, rolling: 0.013, rumble: 0, dust: 0 },
  curb: { grip: 0.95, rolling: 0.016, rumble: 0.6, dust: 0 },
  grass: { grip: 0.62, rolling: 0.08, rumble: 0.25, dust: 0.25 },
  gravel: { grip: 0.55, rolling: 0.18, rumble: 0.45, dust: 0.8 },
  sand: { grip: 0.6, rolling: 0.15, rumble: 0.3, dust: 1 },
  dirt: { grip: 0.8, rolling: 0.035, rumble: 0.18, dust: 0.7 },
  snow: { grip: 0.5, rolling: 0.06, rumble: 0.12, dust: 0.5 },
};

export const CURB_WIDTH = 1.2;

export function surfaceCode(id: SurfaceId): number {
  return SURFACE_IDS.indexOf(id);
}

/** 샘플 index에서 횡오프셋 lateral 위치의 노면. */
export function surfaceAt(track: Track, index: number, lateral: number): SurfaceId {
  const hw = track.halfWidth[index]!;
  const abs = Math.abs(lateral);
  if (abs <= hw) return SURFACE_IDS[track.roadSurface[index]!]!;
  const left = lateral > 0;
  const curb = left ? track.curbLeft[index]! : track.curbRight[index]!;
  if (curb && abs <= hw + CURB_WIDTH) return 'curb';
  return SURFACE_IDS[left ? track.runoffLeftSurface[index]! : track.runoffRightSurface[index]!]!;
}
