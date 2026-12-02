import { h } from '../../kit/dom';
import { isSelectCode } from '../../kit/focusNav';
import type { Prompt } from '../../kit/promptBar';
import type { MenuContext } from '../types';

/** 화면 제목 + 본문 틀: 제목은 모든 화면에서 같은 자리(왼쪽 정렬선, 위 안전 여백). */
export function frame(root: HTMLElement, title: string): HTMLElement {
  h('h1', 'k-title mn-head k-enter', root, title);
  return h('div', 'mn-body', root);
}

/** 조작 안내 줄에 자주 쓰는 칸. */
export const MOVE_V: Prompt = { keys: ['↑', '↓'], label: '이동' };
export const MOVE_ALL: Prompt = { keys: ['↑', '↓', '←', '→'], label: '이동' };
export const SELECT: Prompt = { keys: ['Enter'], label: '선택' };

export function backPrompt(ctx: MenuContext, label = '뒤로'): Prompt {
  return { keys: ['Esc'], label, action: () => ctx.back() };
}

/**
 * 「F 전체 화면」(타이틀·메인·일시정지 조작 안내 줄의 끝 칸). F 키 자체는 App이 어디서나 듣는다.
 * 지원하지 않는 브라우저(아이폰 사파리)면 빈 목록.
 */
export function fullscreenPrompt(ctx: MenuContext): Prompt[] {
  const toggle = ctx.on.toggleFullscreen;
  if (!toggle || !ctx.on.canFullscreen?.()) return [];
  return [{ keys: ['F'], label: '전체 화면', action: () => toggle() }];
}

/** 선택 키(Enter·숫자판 Enter·Space). */
export function isSelectKey(e: KeyboardEvent): boolean {
  return isSelectCode(e.code);
}
