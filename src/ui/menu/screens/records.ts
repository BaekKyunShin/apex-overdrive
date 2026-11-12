import './records.css';
import { carThumbBox, carThumbUrl } from '../../../data/carThumbs';
import { TRACKS } from '../../../data/tracks';
import { h, svg } from '../../kit/dom';
import { dirFromCode } from '../../kit/focusNav';
import { button, panel } from '../../kit/parts';
import type { Prompt } from '../../kit/promptBar';
import { trackOutline } from '../model';
import type { ScreenRender } from '../types';
import { backPrompt, frame, isSelectKey } from './common';
import { careerStats, recordEntries, type RecordEntry, type Stat } from './recordsModel';

/** 트랙 지도 크기(SVG 단위). */
const MAP_W = 112;
const MAP_H = 80;

/** 방향키 한 번에 목록이 움직이는 거리(px) — 트랙이 많아 넘칠 때만 쓴다. */
const SCROLL_STEP = 96;

/** 이름표 + 값(+ 작은 단위) 칸 줄. */
function statCells(parent: Element, stats: readonly Stat[], cls: string): HTMLElement {
  const row = h('div', `k-cells ${cls}`, parent);
  for (const s of stats) {
    const cell = h('div', 'k-cell', row);
    h('span', 'k-cell__k', cell, s.k);
    const v = h('span', 'k-cell__v k-num', cell, s.v);
    if (s.unit) h('span', 'mn-rec__unit', v, s.unit);
  }
  return row;
}

/**
 * 트랙 한 칸: 지도·이름 → 최고 랩(가장 큰 숫자) + 그 기록을 낸 차 → 조건·평균 속도·날짜.
 * 기록이 없으면 빈 시간과, 무엇을 하면 채워지는지 + 그리로 가는 버튼(race).
 */
function recordSection(parent: Element, e: RecordEntry, race: () => void): void {
  const sec = h('section', `mn-record k-enter${e.has ? '' : ' is-empty'}`, parent);
  sec.setAttribute('aria-label', `${e.track} 최고 랩`);

  const head = h('div', 'mn-record__head', sec);
  const track = TRACKS.find((t) => t.id === e.trackId);
  if (track) {
    const outline = trackOutline(track, MAP_W, MAP_H, 6);
    const map = svg('svg', { class: 'mn-record__map', viewBox: `0 0 ${MAP_W} ${MAP_H}`, 'aria-hidden': 'true' }, head);
    svg('path', { class: 'mn-record__road', d: outline.d, pathLength: 1 }, map);
    svg('circle', { class: 'mn-record__start', cx: outline.start.x, cy: outline.start.y, r: 3.4 }, map);
  }
  const names = h('div', 'mn-record__names', head);
  h('div', 'mn-record__k', names, e.track);
  h('div', 'mn-record__sub', names, [e.trackEn, e.length].filter(Boolean).join('  ·  '));
  // 머리줄 오른쪽: 그 기록을 낸 차 이름(바로 아래 차 그림과 한 단을 이룬다).
  if (e.car) {
    const name = h('div', 'mn-record__carname', head);
    if (e.car.brand) h('span', 'k-label', name, e.car.brand);
    h('span', 'mn-record__model k-wide', name, e.car.model);
  }

  const hero = h('div', 'mn-record__hero', sec);
  const lap = h('div', 'mn-record__lap', hero);
  h('span', 'k-label', lap, '최고 랩');
  h('span', `mn-record__v k-num${e.has ? '' : ' is-empty'}`, lap, e.time);

  if (!e.car) {
    const invite = h('div', 'mn-record__invite', sec);
    const copy = h('p', 'mn-record__copy', invite);
    h('strong', 'mn-record__lead', copy, '아직 기록이 없습니다');
    h('span', '', copy, '레이스를 완주하면 가장 빠른 랩이 그때의 차·날씨와 함께 남습니다.');
    button(invite, '레이스 설정으로', race);
    return;
  }

  if (carThumbBox(e.car.id)) {
    const img = h('img', 'mn-record__thumb', hero);
    img.alt = '';
    img.decoding = 'async';
    img.draggable = false;
    // 그림을 못 받아도 이름은 남는다.
    img.addEventListener('error', () => img.remove());
    img.src = carThumbUrl(e.car.id);
  }
  statCells(sec, e.cells, 'mn-record__cells');
}

/**
 * 기록: 왼쪽 단의 기록지 한 장(패널 — 배경 전광판 글자를 가린다). 위는 트랙별 최고 랩, 맨 아래 줄은 통산 통계.
 * 읽는 화면이라 기록이 있으면 포커스 판이 없다. Enter는 언제나 레이스 설정으로(기록을 세우거나 깨러), Esc는 뒤로.
 */
export const records: ScreenRender = (ctx, root) => {
  const data = ctx.save.data;
  const body = frame(root, '기록');
  body.classList.add('mn-records');

  const sheet = panel(body, 'mn-rec__sheet k-enter');
  const list = h('div', 'mn-rec__list k-scroll', sheet);
  // 포커스 판은 스크롤되는 목록 안에 둔다(빈 트랙의 버튼과 함께 움직이게).
  list.dataset.plateHost = '';
  for (const e of recordEntries(data)) {
    recordSection(list, e, () => {
      // 그 트랙을 고른 채로 레이스 설정을 연다.
      ctx.save.update((d) => (d.last.trackId = e.trackId));
      ctx.go('setup');
    });
  }
  // 맨 아래 줄: 트랙과 상관없는 통산 통계(위 칸들과 같은 세로 줄에 맞춘다).
  const career = h('div', 'mn-rec__career k-enter', sheet);
  career.setAttribute('role', 'group');
  career.setAttribute('aria-label', '통산 통계');
  h('div', 'k-label mn-rec__careerhead', career, '통산');
  statCells(career, careerStats(data.stats), 'mn-rec__totals');

  if (!ctx.save.persistent) h('p', 'mn-warn mn-rec__warn k-enter', body, '이 브라우저에서는 기록을 저장할 수 없어 창을 닫으면 사라집니다.');

  const toSetup = (): void => ctx.go('setup');
  const race: Prompt = { keys: ['Enter'], label: '레이스 설정', action: toSetup };
  const scroll: Prompt = { keys: ['↑', '↓'], label: '스크롤' };
  // 트랙이 늘어 목록이 넘치면 방향키로 스크롤한다(안내도 그때만). 진입 연출의 이동에 속지 않게 배치 높이로 잰다.
  const measure = (): boolean => {
    const last = list.lastElementChild as HTMLElement | null;
    return last !== null && last.offsetTop + last.offsetHeight > list.clientHeight + 1;
  };
  let overflowing = measure();
  const prompts = (): Prompt[] => (overflowing ? [scroll, race, backPrompt(ctx)] : [race, backPrompt(ctx)]);
  // 아래에 더 있으면 목록 끝을 흐리게 지운다(끝까지 내리면 걷힌다).
  const fade = (): void => {
    list.classList.toggle('is-more', overflowing && list.scrollTop + list.clientHeight < list.scrollHeight - 1);
  };
  fade();
  list.addEventListener('scroll', fade, { passive: true });
  const watch =
    typeof ResizeObserver === 'undefined'
      ? null
      : new ResizeObserver(() => {
          const next = measure();
          if (next !== overflowing) {
            overflowing = next;
            ctx.setPrompts(prompts());
          }
          fade();
        });
  watch?.observe(list);

  return {
    prompts: prompts(),
    onKey(e) {
      if (isSelectKey(e)) {
        // 빈 트랙의 버튼에 포커스가 있으면 그 버튼이(그 트랙을 고르고) 처리한다.
        if (ctx.focus.current) return false;
        if (!e.repeat) toSetup();
        return true;
      }
      const dir = dirFromCode(e.code);
      if (!overflowing || (dir !== 'up' && dir !== 'down')) return false;
      list.scrollTop += dir === 'down' ? SCROLL_STEP : -SCROLL_STEP;
      return true;
    },
    dispose: () => watch?.disconnect(),
  };
};
