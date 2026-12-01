import type { QualityLevel } from '../render/core/quality';
import type { PerfCheck } from './launchParams';
import type { PerfReading } from './perfProbe';

/**
 * 출발 전 품질 안내(순수 로직): 플레이어가 보는 것을 잰다 — 해상도 자동 조절이 자리 잡은 뒤 메뉴 rAF 간격 중앙값.
 * 해상도 자동 조절이 먼저 나선다(느리면 MSAA·해상도를 내린다). 그래도 중앙값이 느리면 이미 맨 아래 단계라는 뜻이라
 * 그때만 낮출 단계를 고른다. GPU 타이머(EXT_disjoint_timer_query)는 판정에 쓰지 않는다: ANGLE-Metal 측정에서
 * 타이머 12ms인데 실제 프레임 간격은 4.5ms였다 — 겹쳐 도는 프레임 때문에 경과 시간이 비용이 아니다(윈도우는 확인할 수 없다).
 * 경계 PC(메뉴 55~60fps)는 묻지 않는 쪽을 택한다: 빠른 PC에 잘못 묻는 것이 가장 피할 일이다.
 */
export const ADVICE = {
  /** 메뉴 프레임 간격 중앙값이 이보다 길면(ms) 느린 PC — 60Hz에서 약 55fps 미만, 빠른 PC는 16.7·8.3ms에 붙는다. */
  slowMs: 18,
  /** 메뉴 → 레이스 비용 배수(2026-12-01 측정: 메뉴 8.0~8.3ms, 레이스 8.8~9.2ms). */
  raceFactor: 1.15,
  /** 예상 레이스 프레임 간격 상한(ms): 60fps 한 프레임. */
  budgetMs: 16.7,
} as const;

/** 품질 단계별 상대 비용(레이스 1080p: 높음 9.0 · 중간 7.2 · 낮음 4.0ms). */
export const LEVEL_COST: Readonly<Record<QualityLevel, number>> = { high: 1, medium: 0.8, low: 0.45 };

const LOWER: Readonly<Record<QualityLevel, readonly QualityLevel[]>> = { high: ['medium', 'low'], medium: ['low'], low: [] };

/**
 * 낮출 단계(필요 없으면 undefined). 메뉴가 느리면 레이스 간격을 내다보고(raceFactor), 단계 비로 환산해
 * 60fps 안에 드는 가장 높은 단계, 어느 것도 안 되면 낮음.
 */
export function recommendQuality(current: QualityLevel, r: PerfReading): QualityLevel | undefined {
  const lower = LOWER[current];
  if (lower.length === 0) return undefined;
  if (r.frameMs <= ADVICE.slowMs) return undefined;
  const race = r.frameMs * ADVICE.raceFactor;
  for (const level of lower) if ((race * LEVEL_COST[level]) / LEVEL_COST[current] <= ADVICE.budgetMs) return level;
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
export function adviseQuality(g: AdviceGate, measured: PerfReading | undefined): QualityLevel | undefined {
  if (!mayAsk(g)) return undefined;
  if (g.perfCheck === 'slow') return 'low';
  return measured ? recommendQuality(g.current, measured) : undefined;
}
