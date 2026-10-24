export type QualityLevel = 'low' | 'medium' | 'high';

export const QUALITY_LEVELS: readonly QualityLevel[] = ['low', 'medium', 'high'];

export interface QualitySettings {
  level: QualityLevel;
  /** 레티나 화면에서 픽셀 수가 폭증하지 않게 devicePixelRatio 상한. */
  maxPixelRatio: number;
  /** 합성기 MSAA 샘플 수(0이면 끔). */
  msaa: number;
  shadowMapSize: number;
  /** PCF 그림자 가장자리 부드러움. */
  shadowRadius: number;
  bloomLevels: number;
  maxParticles: number;
  /** 장식 밀도 배수(0~1). */
  sceneryDensity: number;
  /** 화면 공간 앰비언트 오클루전(N8AO). */
  ao: boolean;
}

const TABLE: Record<QualityLevel, QualitySettings> = {
  low: { level: 'low', maxPixelRatio: 1, msaa: 0, shadowMapSize: 1024, shadowRadius: 2, bloomLevels: 5, maxParticles: 600, sceneryDensity: 0.55, ao: false },
  medium: { level: 'medium', maxPixelRatio: 1.25, msaa: 2, shadowMapSize: 2048, shadowRadius: 3, bloomLevels: 6, maxParticles: 1400, sceneryDensity: 0.8, ao: true },
  high: { level: 'high', maxPixelRatio: 1.5, msaa: 4, shadowMapSize: 4096, shadowRadius: 3, bloomLevels: 7, maxParticles: 2600, sceneryDensity: 1, ao: true },
};

/** 품질 단계 설정(복사본). 모르는 값은 높음. */
export function qualitySettings(level: string | undefined): QualitySettings {
  const key = (QUALITY_LEVELS as readonly string[]).includes(level ?? '') ? (level as QualityLevel) : 'high';
  return { ...TABLE[key] };
}
