import './main.css';
import { CARS } from '../../../data/cars';
import { TRACKS } from '../../../data/tracks';
import { apexCurve, apexPathD } from '../../kit/apexLine';
import { h, svg } from '../../kit/dom';
import { TRACK_MAP_H, cells, menuList, panel, trackHead } from '../../kit/parts';
import { nextRace } from '../model';
import type { ScreenRender } from '../types';
import { MOVE_V, SELECT, backPrompt } from './common';
import { trackHeadData } from './setupModel';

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
  h('div', 'k-label mn-next__label', card, '다음 레이스');
  // 트랙 머리(지도 + 이름 + 영문·길이): 기록·레이스 설정과 같은 부품.
  const track = TRACKS.find((t) => t.id === ctx.save.data.last.trackId);
  if (track) trackHead(card).set(trackHeadData(track, TRACK_MAP_H.sm));
  else h('div', 'k-track__name', card, next.track);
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
