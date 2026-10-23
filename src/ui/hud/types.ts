/** 매 프레임 HUD에 넘기는 값. */
export interface HudState {
  /** km/h, 0 이상. */
  speedKmh: number;
  /** -1 = R, 0 = N, 1..n */
  gear: number;
  rpm: number;
  idleRpm: number;
  redlineRpm: number;
  electric: boolean;
  limiter: boolean;
  /** 남은 니트로 0..1 */
  nitro: number;
  nitroActive: boolean;
  /** g 단위. +gLong = 가속, +gLat = 오른쪽으로 쏠림(왼쪽 선회). */
  gLong: number;
  gLat: number;
  drifting: boolean;
  driftAngleDeg: number;
  lap: number;
  totalLaps: number;
  lapTimeMs: number;
  bestLapMs?: number;
  lastLapMs?: number;
  /** 베스트 대비 실시간 차이(음수 = 빠름). 없으면 숨긴다. */
  deltaMs?: number;
  /** 없으면 순위 표시를 숨긴다. */
  position?: number;
  totalCars?: number;
}

/** 닫힌 중심선(약 1m 간격, 수천 점). 그릴 때 단순화한다. */
export interface MinimapTrack {
  xs: Float64Array | number[];
  zs: Float64Array | number[];
}

export interface MinimapMarker {
  x: number;
  z: number;
  yaw: number;
  kind: 'player' | 'rival';
}

export type NotifyKind = 'info' | 'record' | 'warning';
