import './title.css';
import { apexCurve, apexOffCorner, apexPathD, apexTailEnd } from '../../kit/apexLine';
import { h, svg } from '../../kit/dom';
import type { ScreenRender } from '../types';
import { isSelectKey } from './common';

/** 로고 글꼴(Zalando Sans SemiExpanded)의 대문자 높이 ÷ 글자 크기. */
const CAP = 0.714;
/** 정점(빨간 점)의 반지름과, 점의 가장자리를 "OVERDRIVE"의 모서리에서 띄우는 간격(글자 크기의 배수. 16:9에서 5.6u · 14u). */
const DOT_R = 0.05;
const DOT_GAP = 0.125;
/** 꼬리가 빠져나가는 방향(아래로 가며 조금 오른쪽으로). */
const TAIL_DIR = { x: 0.4, y: 1 };

/**
 * 타이틀: 로고는 왼쪽 아래(차를 가리지 않는다). 에이펙스 라인이 "APEX" 옆 빈자리로 들어와
 * "OVERDRIVE"의 오른쪽 위 모서리 바깥(정점 — 글자에 붙지 않게 띄운다)을 돌아 아래로 빠져나간다 — 한 번 그려진다.
 * 꼬리는 조작 안내 줄("Enter 시작")의 윗선에서 끝난다(그 줄 안으로 늘어지지 않는다).
 */
export const title: ScreenRender = (ctx, root) => {
  const start = (): void => ctx.go('main');

  const box = h('div', 'mn-title', root);
  const logo = h('h1', 'mn-title__logo k-wide', box);
  logo.setAttribute('aria-label', 'APEX OVERDRIVE');
  const top = h('span', 'mn-title__word k-enter', logo, 'APEX');
  const bottom = h('span', 'mn-title__word k-enter', logo, 'OVERDRIVE');
  // 글자 기준선 위치를 재는 높이 0짜리 조각.
  const probe = h('span', 'mn-title__probe', bottom);

  const art = svg('svg', { class: 'mn-title__apex', 'aria-hidden': 'true' }, logo);
  const line = svg('path', { class: 'mn-title__line', pathLength: 1 }, art);
  const dot = svg('circle', { class: 'mn-title__dot' }, art);

  // 조작 안내 줄(화면의 형제): 꼬리가 끝날 높이를 여기서 읽는다.
  const bar = root.parentElement?.querySelector<HTMLElement>('.mn-bar') ?? null;

  // 글자 크기·폭에 맞춰 곡선을 놓는다(글꼴이 늦게 오거나 창 크기가 바뀌면 다시).
  const layout = (): void => {
    const fs = parseFloat(getComputedStyle(logo).fontSize);
    if (!(fs > 0) || bottom.offsetWidth === 0) return;
    const base = probe.offsetTop;
    const right = bottom.offsetLeft + bottom.offsetWidth;
    const capTop = bottom.offsetTop + base - CAP * fs;
    const baseline = bottom.offsetTop + base;
    const r = Math.max(3, DOT_R * fs);
    const apex = apexOffCorner({ x: right, y: capTop }, r, DOT_GAP * fs);
    const from = { x: top.offsetLeft + top.offsetWidth + 0.34 * fs, y: top.offsetTop + base - 0.5 * CAP * fs };
    // 꼬리 끝: 조작 안내 줄의 윗선(로고 좌표). 줄을 못 찾으면 글자 밑선 아래 반 글자.
    const barTop = bar && bar.offsetHeight > 0 ? bar.getBoundingClientRect().top - logo.getBoundingClientRect().top : NaN;
    const to = apexTailEnd(apex, TAIL_DIR, barTop > baseline ? barTop : baseline + 0.5 * fs);
    // 길고 곧은 진입 뒤 정점에서 꺾여 나간다(정점 쪽 접선을 짧게).
    const curve = apexCurve(from, apex, to, { entry: { x: 1, y: 0.02 }, exit: { x: 0.3, y: 1 }, tension: 0.5, apexTension: 0.2 });
    line.setAttribute('d', apexPathD(curve));
    line.style.strokeWidth = `${Math.max(1.5, 0.02 * fs)}px`;
    dot.setAttribute('cx', String(apex.x));
    dot.setAttribute('cy', String(apex.y));
    dot.setAttribute('r', String(r));
  };
  layout();
  const watch = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(layout);
  watch?.observe(logo);
  watch?.observe(bottom);
  // 안내 줄은 이 화면이 그려진 뒤에 채워진다(키캡 크기에 따라 높이가 달라진다).
  if (bar) watch?.observe(bar);

  // 화면 어디를 눌러도 시작.
  root.addEventListener('click', start);

  return {
    prompts: [{ keys: ['Enter'], label: '시작', action: start }],
    onKey(e) {
      if (!isSelectKey(e)) return false;
      if (!e.repeat) start();
      return true;
    },
    dispose: () => watch?.disconnect(),
  };
};
