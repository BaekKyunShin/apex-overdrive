import './title.css';
import { LOGO_COLORS, LOGO_NAME, stackedSvg } from '../../../core/brand/logo';
import { h } from '../../kit/dom';
import type { ScreenRender } from '../types';
import { fullscreenPrompt, isSelectKey } from './common';

/**
 * 타이틀: 세로 로고(직접 그린 APEX / OVERDRIVE + A 속 빨간 삼각형)가 왼쪽 아래에 선다(차를 가리지 않는다).
 * 진입 연출은 한 번: 글자가 차례로 올라오며 나타나고 마지막에 삼각형이 찍힌다(title.css).
 */
export const title: ScreenRender = (ctx, root) => {
  const start = (): void => ctx.go('main');

  const box = h('div', 'mn-title', root);
  const logo = h('h1', 'mn-title__logo', box);
  // 이름은 제목 요소가 갖고, 그 안의 그림은 장식으로 둔다(두 번 읽히지 않게).
  logo.setAttribute('aria-label', LOGO_NAME);
  logo.innerHTML = stackedSvg({ ...LOGO_COLORS.dark, parts: true, label: null });

  // 화면 어디를 눌러도 시작.
  root.addEventListener('click', start);

  return {
    prompts: [{ keys: ['Enter'], label: '시작', action: start }, ...fullscreenPrompt(ctx)],
    onKey(e) {
      if (!isSelectKey(e)) return false;
      if (!e.repeat) start();
      return true;
    },
  };
};
