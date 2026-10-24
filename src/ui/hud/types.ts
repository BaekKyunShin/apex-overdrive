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
  /** 진행 중인 드리프트 점수. 없거나 점수가 0이면 드리프트 계기를 숨긴다. */
  drift?: DriftHudState;
}

/** 드리프트 계기에 넘기는 값(sim의 DriftScore가 그대로 맞는다). */
export interface DriftHudState {
  /** 쌓이는 중인 점수. */
  points: number;
  /** 배수 1~5. */
  combo: number;
  /** 다음 배수까지의 진행도(0~1). */
  comboProgress: number;
  /** 확정까지 남은 여유(1 = 미끄러지는 중 → 0 = 곧 확정). */
  grace: number;
  /** 지금 점수가 쌓이는 중. */
  sliding: boolean;
}

/** 드리프트가 끝난 순간: 확정(니트로로 들어감) 또는 실패(벽에 부딪혀 잃음). */
export interface DriftHudEvent {
  kind: 'banked' | 'failed';
  points: number;
  combo: number;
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
