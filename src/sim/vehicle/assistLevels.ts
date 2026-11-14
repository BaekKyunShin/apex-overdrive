import { FULL_ASSISTS, NO_ASSISTS, type Assists } from './types';

/**
 * 주행 보조 단계: 설정 화면에서 고르고(`save.settings.assists`), 게임이 물리 스텝에 넘긴다.
 * 0 전체 · 1 드리프트만(ABS + 드리프트 보조) · 2 끔. 자동 변속은 어느 단계에서나 켜져 있다.
 * 단계 구성은 여기 한 곳에만 둔다(설정 화면의 설명도 이 표를 읽는다).
 */
export type AssistLevel = 0 | 1 | 2;

export const ASSIST_LEVELS: readonly AssistLevel[] = [0, 1, 2];

export const ASSIST_SETS: Readonly<Record<AssistLevel, Assists>> = {
  0: FULL_ASSISTS,
  1: { ...NO_ASSISTS, abs: true, drift: true },
  2: NO_ASSISTS,
};

export function assistsFor(level: AssistLevel): Assists {
  return ASSIST_SETS[level];
}

/** 다음 단계(끝에서 처음으로 돈다). */
export function nextAssistLevel(level: AssistLevel): AssistLevel {
  return ASSIST_LEVELS[(ASSIST_LEVELS.indexOf(level) + 1) % ASSIST_LEVELS.length]!;
}

export function isAssistLevel(v: unknown): v is AssistLevel {
  return (ASSIST_LEVELS as readonly unknown[]).includes(v);
}
