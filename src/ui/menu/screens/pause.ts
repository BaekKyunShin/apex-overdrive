import './pause.css';
import { PAUSE_HINTS } from '../../hud/ControlsHint';
import { h } from '../../kit/dom';
import { menuList } from '../../kit/parts';
import { keycap } from '../../kit/promptBar';
import type { ScreenRender } from '../types';
import { MOVE_V, SELECT, backPrompt, frame } from './common';

/** 일시정지: 왼쪽 가림막 위 목록 + 조작 안내 격자(키캡). Esc로 바로 계속한다. */
export const pause: ScreenRender = (ctx, root) => {
  const body = frame(root, '일시정지');
  body.classList.add('mn-pause');

  const list = menuList(
    h('div', 'mn-pause__nav', body),
    [
      { label: '계속하기', onSelect: () => ctx.resume() },
      { label: '다시 시작', onSelect: () => ctx.restart() },
      { label: '메뉴로', onSelect: () => ctx.toMenu() },
    ],
    { enter: true },
  );

  // 조작 안내 전체(주행 중에는 첫 레이스에만 잠깐 보여 준다).
  const keys = h('div', 'mn-pause__keys k-enter', root);
  keys.setAttribute('role', 'group');
  keys.setAttribute('aria-label', '조작');
  h('div', 'k-label', keys, '조작');
  const grid = h('div', 'mn-pause__grid', keys);
  for (const hint of PAUSE_HINTS) {
    const caps = h('span', 'mn-pause__caps', grid);
    for (const k of hint.keys) keycap(caps, k);
    h('span', 'mn-pause__what', grid, hint.label);
  }

  return {
    prompts: [MOVE_V, SELECT, backPrompt(ctx, '계속하기')],
    focus: list.items[0],
  };
};
