import './pause.css';
import { PAUSE_HINTS } from '../../hud/ControlsHint';
import { h } from '../../kit/dom';
import { cells, menuList, panel } from '../../kit/parts';
import { keycap, type Prompt } from '../../kit/promptBar';
import type { ScreenRender } from '../types';
import { MOVE_V, SELECT, backPrompt, frame, fullscreenPrompt } from './common';
import { controlGroups, pressAction, raceCells, type PauseAction } from './pauseModel';

interface Entry {
  action: PauseAction;
  label: string;
  /** 포커스했을 때 옆에 뜨는 한 줄. */
  hint: string;
  /** 한 번 눌러 확인을 기다릴 때: 옆에 뜨는 경고와 조작 안내 줄의 Enter 설명. */
  confirm?: { hint: string; prompt: string };
}

const ENTRIES: readonly Entry[] = [
  { action: 'resume', label: '계속하기', hint: '멈춘 자리에서 이어 달립니다' },
  {
    action: 'restart',
    label: '다시 시작',
    hint: '같은 조건으로 처음부터',
    confirm: { hint: '이 레이스의 기록은 남지 않습니다. 한 번 더 누르면 다시 시작합니다.', prompt: '레이스 버리고 다시 시작' },
  },
  {
    action: 'menu',
    label: '메뉴로',
    hint: '레이스를 끝내고 메인 메뉴로',
    confirm: { hint: '이 레이스의 기록은 남지 않습니다. 한 번 더 누르면 메뉴로 나갑니다.', prompt: '레이스 버리고 메뉴로' },
  },
];

/**
 * 일시정지: 왼쪽 아래 목록(계속하기 · 다시 시작 · 메뉴로 — 메인 목록과 같은 자리) + 그 밑의 지금 레이스 한 줄
 * (순위 · 랩 · 최고 랩) + 오른쪽 아래 조작 안내(키캡 격자). Esc로 바로 계속한다.
 *
 * 다시 시작·메뉴로는 진행 중인 레이스를 버린다. 이 화면에서는 주행 키(W·S·Space)가 그대로 이동·선택 키라
 * 잘못 누르기 쉬워서, 처음 누르면 그 자리에서 확인 상태가 되고 한 번 더 눌러야 실행한다. 다른 항목으로 옮기면 풀린다.
 */
export const pause: ScreenRender = (ctx, root) => {
  const body = frame(root, '일시정지');
  body.classList.add('mn-pause');

  let armed: PauseAction | null = null;
  const run = (action: PauseAction): void => {
    if (action === 'resume') ctx.resume();
    else if (action === 'restart') ctx.restart();
    else ctx.toMenu();
  };

  const list = menuList(
    h('nav', 'mn-pause__nav', body),
    ENTRIES.map((e) => ({ label: e.label, hint: e.hint, onSelect: () => press(e.action) })),
    { enter: true },
  );
  list.el.parentElement!.setAttribute('aria-label', '일시정지 메뉴');
  const hints = list.items.map((item) => item.querySelector<HTMLElement>('.k-item__hint')!);
  // 확인 상태를 화면 낭독기에도 알린다(옆 한 줄은 장식 취급이라 읽히지 않는다).
  const status = h('p', 'mn-pause__status', body);
  status.setAttribute('role', 'status');

  // 지금 레이스 한 줄: 멈춘 순간의 순위 · 랩 · 최고 랩. 게임이 알려 주지 않으면(레이스 밖) 만들지 않는다.
  const info = ctx.on.raceInfo?.();
  if (info) {
    const row = raceCells(info);
    const race = cells(body, row, 'mn-pause__race k-enter');
    race.el.setAttribute('role', 'group');
    race.el.setAttribute('aria-label', '지금 레이스');
    race.el.querySelectorAll('.k-cell__v').forEach((v, i) => {
      v.classList.add('k-num');
      v.classList.toggle('is-empty', row[i]?.empty === true);
    });
  }

  const basePrompts: readonly Prompt[] = [MOVE_V, SELECT, backPrompt(ctx, '계속하기'), ...fullscreenPrompt(ctx)];
  const setArmed = (next: PauseAction | null): void => {
    if (next === armed) return;
    armed = next;
    ENTRIES.forEach((e, i) => {
      const on = e.action === armed;
      list.items[i]!.classList.toggle('is-armed', on);
      hints[i]!.textContent = on && e.confirm ? e.confirm.hint : e.hint;
    });
    const entry = ENTRIES.find((e) => e.action === armed);
    status.textContent = entry?.confirm?.hint ?? '';
    ctx.setPrompts(
      entry?.confirm
        ? [{ keys: ['Enter'], label: entry.confirm.prompt }, { keys: ['↑', '↓'], label: '취소' }, backPrompt(ctx, '계속하기')]
        : basePrompts,
    );
  };
  function press(action: PauseAction): void {
    const result = pressAction(armed, action);
    // 확인 상태는 포커스한 항목에만 걸린다(포커스 없이 눌린 경우에도 그 항목으로 옮겨 둔다).
    if (result.armed) ctx.focus.focus(list.items[ENTRIES.findIndex((e) => e.action === result.armed)] ?? null);
    setArmed(result.armed);
    if (result.run) run(result.run);
  }

  // 확인을 기다리던 항목에서 포커스가 떠나면(방향키·마우스) 확인 상태를 푼다.
  const watch =
    typeof MutationObserver === 'undefined'
      ? null
      : new MutationObserver(() => {
          if (armed === null) return;
          const i = ENTRIES.findIndex((e) => e.action === armed);
          if (!list.items[i]?.classList.contains('is-focus')) setArmed(null);
        });
  watch?.observe(list.el, { subtree: true, attributes: true, attributeFilter: ['class'] });

  // 조작 안내: 주행 키(플레이어가 쓰는 키 전부). 개발 키는 개발 서버에서만 흐린 묶음으로 따로.
  const keys = panel(root, 'mn-pause__keys k-enter');
  keys.setAttribute('role', 'group');
  keys.setAttribute('aria-label', '조작');
  // 두 묶음이 한 격자를 같이 써서 키캡 줄과 설명 줄이 위아래로 맞는다. 키캡은 설명 쪽(오른쪽)으로 붙인다.
  const grid = h('div', 'mn-pause__grid', keys);
  for (const group of controlGroups(PAUSE_HINTS, import.meta.env.DEV)) {
    const dev = group.id === 'dev' ? ' is-dev' : '';
    h('div', `mn-pause__head k-label${dev}`, grid, group.label);
    for (const hint of group.hints) {
      const caps = h('span', `mn-pause__caps${dev}`, grid);
      for (const k of hint.keys) keycap(caps, k);
      h('span', `mn-pause__what${dev}`, grid, hint.label);
    }
  }

  return {
    prompts: basePrompts,
    focus: list.items[0],
    dispose: () => watch?.disconnect(),
  };
};
