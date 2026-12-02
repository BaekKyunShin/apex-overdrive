import type { CarSpec } from '../sim/vehicle/types';
import meta from './handlingMeta.json';

/**
 * 차고 「핸들링」 스탯: 게임 안 실제 선회 한계(동적 스키드패드, `src/sim/vehicle/skidpad.ts`)를 실차 수준으로 환산한 g.
 * 실차 제원(`targets.lateralG`)은 보정 목표로만 쓰고, 화면에는 게임 안 순서를 그대로 보여 준다(사용자 결정 2026-12-02).
 * 원본 `handlingMeta.json`은 slow 시험이 만든다: `UPDATE_HANDLING_META=1 npx vitest run --project slow src/data/handling.slow.test.ts`.
 */
export interface HandlingMeta {
  /** 표시 g = 게임 G ÷ k. 12종 표시 g의 평균이 실차 제원 평균과 같아지게 정한다. */
  k: number;
  cars: Record<string, { gameG: number; shownG: number }>;
}

export const HANDLING_META: HandlingMeta = meta;

const round4 = (v: number): number => Number(v.toFixed(4));
const mean = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;

/** 차마다 잰 게임 선회 한계 G로 환산 상수 k와 표시 g를 만든다(소수 넷째 자리). */
export function handlingMetaFrom(specs: readonly CarSpec[], gameG: (spec: CarSpec) => number): HandlingMeta {
  const games = specs.map((s) => round4(gameG(s)));
  const k = round4(mean(games) / mean(specs.map((s) => s.targets.lateralG)));
  const cars: HandlingMeta['cars'] = {};
  specs.forEach((s, i) => (cars[s.id] = { gameG: games[i]!, shownG: round4(games[i]! / k) }));
  return { k, cars };
}

/** 차고에 보여 줄 핸들링(g). 원본에 없는 차는 실차 제원으로 대신한다. */
export function shownHandlingG(spec: CarSpec): number {
  return HANDLING_META.cars[spec.id]?.shownG ?? spec.targets.lateralG;
}

const shown = Object.values(HANDLING_META.cars).map((c) => c.shownG);
/** 표시 g의 최소·최대(막대 눈금용). */
export const SHOWN_G_RANGE = { min: Math.min(...shown), max: Math.max(...shown) } as const;
