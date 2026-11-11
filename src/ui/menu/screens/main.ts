import './main.css';
import { CARS } from '../../../data/cars';
import { TRACKS } from '../../../data/tracks';
import { apexCurve, apexPathD } from '../../kit/apexLine';
import { h, svg } from '../../kit/dom';
import { cells, menuList, panel } from '../../kit/parts';
import { nextRace, trackOutline } from '../model';
import type { ScreenRender } from '../types';
import { MOVE_V, SELECT, backPrompt } from './common';

/** 다음 레이스의 트랙 지도 크기(SVG 단위). */
const MAP_W = 132;
const MAP_H = 96;

/** 작은 상표: 에이펙스 라인 한 줄 + 정점. */
function brandMark(parent: Element): void {
  const art = svg('svg', { class: 'mn-brand__mark', viewBox: '0 0 44 26', 'aria-hidden': 'true' }, parent);
  const apex = { x: 33, y: 8 };
  const curve = apexCurve({ x: 1.5, y: 5.5 }, apex, { x: 40.5, y: 24.5 }, { entry: { x: 1, y: 0.02 }, exit: { x: 0.3, y: 1 }, tension: 0.5, apexTension: 0.2 });
  svg('path', { class: 'mn-brand__line', d: apexPathD(curve) }, art);
  svg('circle', { class: 'mn-brand__dot', cx: apex.x, cy: apex.y, r: 3 }, art);
}

/**
 * 메인: 상자 없는 큰 글자 목록(왼쪽 정렬선) + 오른쪽 아래 "다음 레이스" 요약. 가운데·오른쪽 위는 비운다.
 */
export const main: ScreenRender = (ctx, root) => {
  const brand = h('div', 'mn-brand k-enter', root);
  brandMark(brand);
  h('span', 'mn-brand__name k-wide', brand, 'APEX OVERDRIVE');

  const nav = h('nav', 'mn-main__nav', root);
  nav.setAttribute('aria-label', '메인 메뉴');
  const list = menuList(
    nav,
    [
      { label: '레이스 시작', hint: '시간대·날씨·랩을 정하고 출발', onSelect: () => ctx.go('setup') },
      { label: '차고', hint: `차 ${CARS.length}대와 색상`, onSelect: () => ctx.go('garage') },
      { label: '기록', hint: '트랙별 최고 랩과 통계', onSelect: () => ctx.go('records') },
      { label: '설정', hint: '그래픽·주행 보조·소리', onSelect: () => ctx.go('settings') },
    ],
    { enter: true },
  );

  // 다음 레이스: 마지막으로 고른 설정 그대로 출발하면 달리게 되는 것.
  const next = nextRace(ctx.save.data);
  const card = panel(root, 'mn-next k-enter');
  card.setAttribute('role', 'group');
  card.setAttribute('aria-label', '다음 레이스');
  const head = h('div', 'mn-next__head', card);
  const names = h('div', 'mn-next__names', head);
  h('div', 'k-label', names, '다음 레이스');
  h('div', 'mn-next__track', names, next.track);
  h('div', 'mn-next__sub', names, [next.trackEn, next.trackLength].filter(Boolean).join('  ·  '));
  const track = TRACKS.find((t) => t.id === ctx.save.data.last.trackId);
  if (track) {
    const outline = trackOutline(track, MAP_W, MAP_H, 6);
    const map = svg('svg', { class: 'mn-next__map', viewBox: `0 0 ${MAP_W} ${MAP_H}`, 'aria-hidden': 'true' }, head);
    svg('path', { class: 'mn-next__road', d: outline.d }, map);
    svg('circle', { class: 'mn-next__start', cx: outline.start.x, cy: outline.start.y, r: 3.2 }, map);
  }
  cells(card, next.cells, 'mn-next__cells');
  const foot = h('div', 'mn-next__foot', card);
  const car = h('div', 'mn-next__car', foot);
  h('span', 'k-label', car, next.carBrand);
  h('span', 'mn-next__model k-wide', car, next.carModel);
  const best = h('div', 'mn-next__best', foot);
  h('span', 'k-label', best, '최고 랩');
  h('span', `mn-next__lap k-num${next.bestLap ? '' : ' is-empty'}`, best, next.bestLap ?? '아직 없음');

  return {
    prompts: [MOVE_V, SELECT, backPrompt(ctx, '타이틀')],
    focus: list.items[0],
  };
};
