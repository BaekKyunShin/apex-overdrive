import type { QualityLevel } from '../render/core/quality';
import type { PerfCheck } from './launchParams';
import type { PerfReading } from './perfProbe';

/**
 * 출발 전 품질 안내(순수 로직): 메뉴에서 잰 프레임 비용으로 레이스가 60fps를 지킬지 내다보고, 못 지키면 낮출 단계를 고른다.
 * 숫자는 2026-12-01 측정(docs/plans/2026-12-01-low-end-performance-design.md 0-1절, M4 Pro·1080p·배율 1).
 */
export const ADVICE = {
  /** 예상 레이스 프레임 비용 상한(ms): 60fps(16.7ms)에서 튀는 프레임 여유를 뺀 값. */
  budgetMs: 14,
  /** 메뉴 → 레이스 비용 배수(메뉴 8.0~8.3ms, 레이스 8.8~9.2ms). */
  raceFactor: 1.15,
  /** 간격으로만 잴 때(GPU 시간 없음) 느리다고 보는 중앙값(ms, 50fps 미만): 주사율 상한 때문에 여유는 알 수 없다. */
  intervalSlowMs: 20,
  /** 비용 중 픽셀 수에 비례하는 몫(높음: 1080p 8.3 · 720p 4.8 · 540p 3.6ms에 맞춘 직선). */
  pixelShare: 0.75,
} as const;

/** 품질 단계별 상대 비용(레이스 1080p: 높음 9.0 · 중간 7.2 · 낮음 4.0ms). */
export const LEVEL_COST: Readonly<Record<QualityLevel, number>> = { high: 1, medium: 0.8, low: 0.45 };

const LOWER: Readonly<Record<QualityLevel, readonly QualityLevel[]>> = { high: ['medium', 'low'], medium: ['low'], low: [] };

/** 판정에 쓰는 측정값: 프레임 비용 + 해상도 자동 조절이 더 덜어 줄 수 있는 배수. */
export interface Measured extends PerfReading {
  /** resolutionRelief(1 = 더 내릴 수 없음). */
  relief: number;
}

/**
 * 해상도 자동 조절이 맨 아래 단계까지 내렸을 때의 비용 배수. current·bottom = 지금·맨 아래 단계 픽셀 비율.
 * 픽셀 비례 몫만 픽셀 수만큼 준다. 모든 품질의 맨 아래 단계는 1.0배라 낮춘 단계에도 같은 배수를 쓴다.
 */
export function resolutionRelief(current: number, bottom: number): number {
  if (!(current > 0) || !(bottom > 0) || bottom >= current) return 1;
  return 1 - ADVICE.pixelShare * (1 - (bottom / current) ** 2);
}

/** 낮출 단계(필요 없으면 undefined). 예산 안에 드는 가장 높은 단계, 어느 것도 안 되면 낮음. */
export function recommendQuality(current: QualityLevel, m: Measured): QualityLevel | undefined {
  const lower = LOWER[current];
  if (lower.length === 0) return undefined;
  if (m.source === 'interval' && m.frameMs < ADVICE.intervalSlowMs) return undefined;
  const race = m.frameMs * ADVICE.raceFactor * m.relief;
  if (race <= ADVICE.budgetMs) return undefined;
  for (const level of lower) if (race * (LEVEL_COST[level] / LEVEL_COST[current]) <= ADVICE.budgetMs) return level;
  return lower[lower.length - 1];
}

export interface AdviceGate {
  /** 메뉴로 시작했다(주소로 바로 달리거나 '바로 출발'로 다시 열린 실행은 아니다). */
  menu: boolean;
  perfCheck: PerfCheck;
  /** 주소에 quality가 있다(시험·측정). */
  urlQuality: boolean;
  /** 이미 답했거나 설정에서 품질을 직접 골랐다(저장 settings.qualityCheck). */
  answered: boolean;
  /** 이번 실행의 품질. */
  current: QualityLevel;
}

/** 이번 실행에서 재고 물어볼 수 있는가. */
export function mayAsk(g: AdviceGate): boolean {
  return g.menu && g.perfCheck !== 'off' && !g.urlQuality && !g.answered && g.current !== 'low';
}

/** 출발할 때 권할 단계(없으면 바로 출발). 덜 쟀으면(measured 없음) 이번엔 묻지 않는다. */
export function adviseQuality(g: AdviceGate, measured: Measured | undefined): QualityLevel | undefined {
  if (!mayAsk(g)) return undefined;
  if (g.perfCheck === 'slow') return 'low';
  return measured ? recommendQuality(g.current, measured) : undefined;
}
