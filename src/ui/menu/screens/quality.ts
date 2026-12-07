import './quality.css';
import { h } from '../../kit/dom';
import { button, panel } from '../../kit/parts';
import type { Prompt } from '../../kit/promptBar';
import type { ScreenRender } from '../types';
import { SELECT, backPrompt } from './common';
import { qualityPromptText } from './qualityModel';

const MOVE_H: Prompt = { keys: ['←', '→'], label: '이동' };

/**
 * 품질 안내(첫 출발 전 한 번): 메뉴에서 잰 성능으로 이 PC에 낮은 품질을 권한다. 화면 가운데 패널 하나 + 버튼 둘.
 * 낮추고 출발 = App이 저장하고 다시 열어 바로 출발, 그대로 출발 = 답한 것으로 적고 출발. Esc = 온 설정 화면으로(답하지 않음).
 * 출발하는 종류는 온 설정 화면을 따른다(레이스 설정 → 레이스, 기록 도전 → 기록 도전: `ctx.preparing`).
 * 배경 카메라는 레이스 설정 구도 그대로(무대 화면이 아니다).
 */
export const quality: ScreenRender = (ctx, root) => {
  const a = ctx.on.qualityAdvice?.();
  if (!a) {
    // 권할 것이 없는데 열렸으면(그럴 일은 없다) 바로 돌아간다.
    queueMicrotask(() => ctx.back());
    return { prompts: [] };
  }
  const t = qualityPromptText(a.current, a.advice);
  const box = panel(root, 'mn-quality k-enter');
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-modal', 'true');
  box.dataset.plateHost = '';
  const head = h('h1', 'k-title mn-quality__head', box, t.title);
  head.id = 'mn-quality-title';
  box.setAttribute('aria-labelledby', head.id);
  for (const line of t.lines) h('p', 'mn-quality__line', box, line);
  h('p', 'mn-quality__note', box, t.note);
  const actions = h('div', 'mn-quality__actions', box);
  actions.dataset.navGroup = '';
  const challenge = ctx.preparing === 'challenge';
  const lower = button(actions, t.lower, () => ctx.on.applyQuality?.(a.advice, ctx.preparing), 'go');
  lower.dataset.navEntry = '';
  button(actions, t.keep, () => {
    ctx.save.update((d) => (d.settings.qualityCheck = 'answered'));
    if (challenge) ctx.startChallenge();
    else ctx.startRace();
  });
  return { prompts: [MOVE_H, SELECT, backPrompt(ctx, challenge ? '기록 도전' : '레이스 설정')], focus: lower };
};
