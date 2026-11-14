import './setup.css';
import { CAR_THUMB, carThumbBox, carThumbUrl } from '../../../data/carThumbs';
import type { TrackDef } from '../../../data/tracks/types';
import { h, svg } from '../../kit/dom';
import { button, cells, segmented, type Choice, type PickHandle } from '../../kit/parts';
import { LAP_CHOICES, OPPONENT_CHOICES, PAINTS, TIME_CHOICES, WEATHER_CHOICES, paintCss } from '../model';
import type { Prompt } from '../../kit/promptBar';
import type { ScreenRender } from '../types';
import { backPrompt, frame, isSelectKey } from './common';
import { setupKeys, type SetupSpot } from './setupFocus';
import { icon, type IconName } from './setupIcons';
import { bestLap, distanceCell, gridCell, selectableTracks, trackAspect, trackFactCells, trackFacts, trackMap, weatherEffect } from './setupModel';

/** 트랙 지도의 SVG 좌표 크기. 높이는 고정, 폭은 트랙 모양에 맞춘다 — 그래야 길의 왼쪽 끝이 화면 정렬선에 닿는다. */
const MAP_H = 150;
const MAP_PAD = 11;
const MAP_W_MIN = 96;
const MAP_W_MAX = 236;
/** 가로세로 비가 이보다 큰(옆으로 긴) 트랙의 지도는 격자 두 칸 폭을 쓴다. */
const WIDE_TRACK = 0.95;
/** 트랙 고르기 칸의 작은 지도. */
const TILE_W = 60;
const TILE_H = 42;

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
const n1 = (v: number): string => String(Math.round(v * 10) / 10 || 0);

/** 트랙 지도: 노면(넓고 옅은 선) 위에 주행선, 코너 정점, 출발선과 달리는 방향. */
function drawMap(el: SVGSVGElement, def: TrackDef): void {
  const width = clamp(Math.round((MAP_H - MAP_PAD * 2) * trackAspect(def)) + MAP_PAD * 2, MAP_W_MIN, MAP_W_MAX);
  const map = trackMap(def, width, MAP_H, MAP_PAD);
  el.setAttribute('viewBox', `0 0 ${width} ${MAP_H}`);
  el.style.setProperty('--ar', String(width / MAP_H));
  el.replaceChildren();
  svg('path', { class: 'mn-setup__bed', d: map.d }, el);
  // 새로 만든 선이라 그려지는 연출이 처음부터 다시 돈다(화면 진입·트랙 바꿈).
  svg('path', { class: 'mn-setup__road', d: map.d, pathLength: 1 }, el);
  for (const a of map.apexes) svg('circle', { class: 'mn-setup__apex', cx: n1(a.x), cy: n1(a.y), r: 2.1 }, el);
  // 출발선: 길을 가로지르는 짧은 선 + 그 앞의 화살촉(달리는 방향).
  const { start: s, heading: t } = map;
  const across = { x: -t.y, y: t.x };
  const mark = svg('g', { class: 'mn-setup__startmark' }, el);
  svg('path', { class: 'mn-setup__startline', d: `M${n1(s.x - across.x * 6.5)} ${n1(s.y - across.y * 6.5)}L${n1(s.x + across.x * 6.5)} ${n1(s.y + across.y * 6.5)}` }, mark);
  const tip = { x: s.x + t.x * 15, y: s.y + t.y * 15 };
  const back = { x: s.x + t.x * 8.5, y: s.y + t.y * 8.5 };
  svg(
    'path',
    { class: 'mn-setup__arrow', d: `M${n1(back.x - across.x * 4)} ${n1(back.y - across.y * 4)}L${n1(tip.x)} ${n1(tip.y)}L${n1(back.x + across.x * 4)} ${n1(back.y + across.y * 4)}` },
    mark,
  );
}

/** 세그먼트 칸마다 글자 앞에 아이콘을 붙인다(이름은 글자가 그대로 준다). */
function withIcons<T extends IconName>(pick: PickHandle<T>, choices: readonly Choice<T>[]): void {
  pick.options.forEach((opt, i) => opt.prepend(icon(choices[i]!.value)));
}

/** 숫자만 크게 보이는 칸: 단위는 화면에서 숨기고 이름(읽어 주는 글자)에만 남긴다 — "3" + "랩". */
function asNumerals(pick: PickHandle<number>, choices: readonly Choice<number>[], unit: string): void {
  pick.options.forEach((opt, i) => {
    opt.textContent = '';
    h('span', 'mn-setup__n', opt, String(choices[i]!.value));
    h('span', 'mn-setup__sr', opt, unit);
  });
}

/**
 * 레이스 설정: 위에서 아래로 트랙 → 조건(시간대·날씨) → 형식(랩·상대) → 차 → 출발.
 * 조작은 한 가지다 — ↑↓로 항목, ←→로 값. 시간대·날씨는 값을 옮기는 즉시 뒤의 장면이 바뀐다.
 * 처음 포커스는 출발(메인에서 Enter 두 번이면 달린다). 값을 바꿀 때는 바뀐 글자만 고친다.
 * 값 줄에서 Enter·Space는 출발 버튼으로 포커스를 옮긴다(값은 ←→가 이미 골랐다) — 조작 안내 줄에 그렇게 쓰여 있다.
 *
 * tracks: 고를 수 있는 트랙. 둘 이상이면 "트랙" 줄(작은 지도 칸)이 생기고, 하나면 카드만 보인다.
 */
export function createSetup(tracks: readonly TrackDef[]): ScreenRender {
  return (ctx, root) => {
    const save = ctx.save;
    const last = save.data.last;
    let track = tracks.find((t) => t.id === last.trackId) ?? tracks[0];

    const body = frame(root, '레이스 설정');
    body.classList.add('mn-setup');

    // ── 트랙 카드: 지도 + 이름 + 수치 ──────────────────────────────────
    const card = h('div', 'mn-setup__track k-enter', body);
    // 지도 칸의 폭은 아래 격자의 칸 수로 잡는다 — 이름·수치의 왼쪽 끝이 격자의 칸 줄과 맞는다.
    const mapBox = h('div', 'mn-setup__mapbox', card);
    const map = svg('svg', { class: 'mn-setup__map', role: 'img' }, mapBox);
    const info = h('div', 'mn-setup__trackinfo', card);
    const trackName = h('div', 'mn-setup__trackname', info);
    const trackEn = h('div', 'mn-setup__tracken k-wide', info);
    const facts = cells(info, [], 'mn-setup__facts');

    h('div', 'mn-setup__rule k-enter', body);

    // ── 설정 줄: 이름표 · 조작부 · (오른쪽) 거기서 나오는 값 ───────────
    const rows = h('div', 'mn-setup__rows', body);
    const addRow = (label: string): HTMLElement => {
      const el = h('div', 'mn-setup__row k-enter', rows);
      // 이름은 조작부(radiogroup)의 aria-label이 준다. 보이는 이름표는 읽어 주지 않는다.
      h('span', 'mn-setup__k', el, label).setAttribute('aria-hidden', 'true');
      return el;
    };
    const addAside = (row: HTMLElement): { k: HTMLElement; v: HTMLElement } => {
      const el = h('div', 'mn-setup__aside', row);
      return { k: h('span', 'mn-setup__aside-k', el), v: h('span', 'mn-setup__aside-v k-num', el) };
    };

    if (tracks.length > 1 && track) {
      const pick = segmented(addRow('트랙'), {
        label: '트랙',
        cls: 'mn-setup__tracks',
        choices: tracks.map((t) => ({ value: t.id, label: t.name.ko })),
        value: track.id,
        onChange: (id) => {
          track = tracks.find((t) => t.id === id) ?? track;
          save.update((d) => (d.last.trackId = id));
          drawTrack();
          drawBest();
          drawDistance();
        },
      });
      pick.options.forEach((opt, i) => {
        const t = tracks[i]!;
        opt.textContent = '';
        opt.setAttribute('aria-label', t.name.ko);
        opt.title = t.name.ko;
        const art = svg('svg', { class: 'mn-setup__tilemap', viewBox: `0 0 ${TILE_W} ${TILE_H}`, 'aria-hidden': 'true' }, opt);
        svg('path', { d: trackMap(t, TILE_W, TILE_H, 6).d }, art);
      });
    }

    const preview = (): void => ctx.on.previewConditions(last.timeOfDay, last.weather);

    withIcons(
      segmented(addRow('시간대'), {
        label: '시간대',
        cls: 'mn-setup__cond',
        choices: TIME_CHOICES,
        value: last.timeOfDay,
        onChange: (v) => {
          save.update((d) => (d.last.timeOfDay = v));
          preview();
        },
      }),
      TIME_CHOICES,
    );

    const weatherRow = addRow('날씨');
    withIcons(
      segmented(weatherRow, {
        label: '날씨',
        cls: 'mn-setup__cond',
        choices: WEATHER_CHOICES,
        value: last.weather,
        onChange: (v) => {
          save.update((d) => (d.last.weather = v));
          preview();
          drawEffect();
        },
      }),
      WEATHER_CHOICES,
    );
    // 날씨가 주행에 주는 영향: 접지력 막대 + 한 줄.
    const effect = h('div', 'mn-setup__effect', weatherRow);
    effect.setAttribute('aria-live', 'polite');
    const gripBar = h('span', 'mn-setup__grip', effect);
    gripBar.setAttribute('aria-hidden', 'true');
    const gripFill = h('span', 'mn-setup__gripfill', gripBar);
    const effectText = h('span', 'mn-setup__effect-t', effect);
    const effectValue = h('span', 'mn-setup__effect-v', effect);

    const lapRow = addRow('랩 수');
    asNumerals(
      segmented(lapRow, {
        label: '랩 수',
        cls: 'mn-setup__nums',
        choices: LAP_CHOICES,
        value: last.laps,
        onChange: (v) => {
          save.update((d) => (d.last.laps = v));
          drawDistance();
        },
      }),
      LAP_CHOICES,
      '랩',
    );
    const distance = addAside(lapRow);

    const rivalRow = addRow('상대 차');
    asNumerals(
      segmented(rivalRow, {
        label: '상대 차',
        cls: 'mn-setup__nums',
        choices: OPPONENT_CHOICES,
        value: last.opponents,
        onChange: (v) => {
          save.update((d) => (d.last.opponents = v));
          drawGrid();
        },
      }),
      OPPONENT_CHOICES,
      '대',
    );
    const grid = addAside(rivalRow);

    h('div', 'mn-setup__rule k-enter', body);

    // ── 차 + 출발 ──────────────────────────────────────────────────────
    const foot = h('div', 'mn-setup__foot', body);
    const carRow = h('div', 'mn-setup__car k-enter', foot);
    const thumbBox = h('div', 'mn-setup__thumbbox', carRow);
    const thumb = h('img', 'mn-setup__thumb', thumbBox);
    thumb.alt = '';
    thumb.decoding = 'async';
    thumb.width = CAR_THUMB.width;
    thumb.height = CAR_THUMB.height;
    // 그림 안의 빈 여백(차체 왼쪽·지붕 위·바퀴 아래)만큼 당겨, 차체가 정렬선과 줄 높이에 꼭 맞게 놓인다.
    const box = carThumbBox(ctx.car.id);
    thumb.style.setProperty('--crop-x', String((box?.x0 ?? 0) / CAR_THUMB.width));
    thumb.style.setProperty('--crop-top', String((box?.y0 ?? 0) / CAR_THUMB.height));
    thumb.style.setProperty('--crop-bottom', String((CAR_THUMB.height - CAR_THUMB.groundY) / CAR_THUMB.height));
    thumb.addEventListener('error', () => (thumbBox.hidden = true), { once: true });
    thumb.src = carThumbUrl(ctx.car.id);
    const who = h('div', 'mn-setup__who', carRow);
    h('span', 'mn-setup__brand', who, ctx.car.brand);
    h('span', 'mn-setup__model k-wide', who, ctx.car.model);
    const paint = PAINTS[ctx.paintIndex];
    const paintColor = paintCss(paint?.color);
    if (paint && paintColor) {
      // 썸네일은 모델 원래 색이라, 고른 색은 견본으로 알려 준다.
      const chip = h('span', 'mn-setup__paint', who);
      h('span', 'mn-setup__paintdot', chip).style.setProperty('--c', paintColor);
      h('span', '', chip, paint.name);
    }

    // 버튼 줄: 위의 설정 줄에서 내려오면 가까운 버튼이 아니라 출발이 포커스를 받는다.
    const actions = h('div', 'mn-setup__actions k-enter', foot);
    actions.dataset.navGroup = '';
    const go = button(actions, '출발', () => ctx.startRace(), 'go');
    go.dataset.navEntry = '';
    button(actions, '차 바꾸기', () => ctx.go('garage'));
    const best = h('div', 'mn-setup__best', actions);
    const bestLabel = h('span', 'mn-setup__best-k', best);
    const bestTime = h('span', 'mn-setup__best-v k-num', best);
    const bestMeta = h('span', 'mn-setup__best-m', best);

    // ── 바뀐 곳만 다시 그린다 ──────────────────────────────────────────
    function drawTrack(): void {
      if (!track) return;
      drawMap(map, track);
      mapBox.style.setProperty('--cols', trackAspect(track) > WIDE_TRACK ? '2' : '1');
      map.setAttribute('aria-label', `${track.name.ko} 지도`);
      trackName.textContent = track.name.ko;
      trackEn.textContent = track.name.en;
      facts.set(trackFactCells(track));
    }
    function drawEffect(): void {
      const e = weatherEffect(last.weather, last.timeOfDay);
      gripFill.style.setProperty('--v', String(e.grip));
      effectText.textContent = `${e.surface} · 접지력 `;
      effectValue.textContent = e.gripValue;
      effectValue.className = `mn-setup__effect-v${e.reduced ? ' k-num is-reduced' : ''}`;
    }
    function drawDistance(): void {
      const c = distanceCell(last.laps, track ? trackFacts(track).lengthKm : 0);
      distance.k.textContent = c.k;
      distance.v.textContent = c.v;
    }
    function drawGrid(): void {
      const c = gridCell(last.opponents);
      grid.k.textContent = c.k;
      grid.v.textContent = c.v;
    }
    function drawBest(): void {
      const lap = track ? bestLap(save.data, track.id) : null;
      // 기록이 있으면: 이름표 옆에 그때의 조건, 시간 아래에 그 차. 없으면 어떻게 생기는지 알려 준다.
      bestLabel.textContent = lap ? `최고 랩 · ${lap.conditions}` : '최고 랩';
      bestTime.textContent = lap?.time ?? '아직 없음';
      bestTime.className = lap ? 'mn-setup__best-v k-num' : 'mn-setup__best-v is-empty';
      bestMeta.textContent = lap?.car ?? '완주하면 여기에 남습니다';
    }
    drawTrack();
    drawEffect();
    drawDistance();
    drawGrid();
    drawBest();

    // ── Enter와 조작 안내 줄: 포커스가 놓인 자리에 따라 ←→ · Enter가 하는 일이 다르다(setupFocus.ts) ──
    const spot = (): SetupSpot => {
      const cur = ctx.focus.current;
      if (!cur || !rows.contains(cur)) return 'action';
      // 고르지 않은 값에 포커스가 있는 것은 마우스로 올려 두기만 했을 때뿐이다(방향키는 옮기면서 고른다).
      return cur.classList.contains('is-selected') ? 'value' : 'candidate';
    };
    const prompts = (at: SetupSpot): Prompt[] => {
      const keys = setupKeys(at);
      return [{ keys: ['↑', '↓'], label: '항목' }, { keys: ['←', '→'], label: keys.sides }, { keys: ['Enter'], label: keys.enter }, backPrompt(ctx)];
    };
    // 처음에는 버튼 줄(출발). 포커스가 옮겨 가거나 값을 눌러 고르면 한 박자 뒤(포커스·선택이 자리 잡은 뒤)에 맞춘다.
    let shown: SetupSpot = 'action';
    let disposed = false;
    const sync = (): void => {
      const at = spot();
      if (disposed || at === shown) return;
      shown = at;
      ctx.setPrompts(prompts(at));
    };
    const later = (): void => queueMicrotask(sync);
    root.addEventListener('focusin', later);
    rows.addEventListener('click', later);

    return {
      prompts: prompts(shown),
      focus: go,
      onKey(e) {
        // 값 줄의 고른 값에서만: 그 밖(버튼, 마우스로 올려 둔 값)은 공통 처리가 그 항목을 누른다.
        if (!isSelectKey(e) || spot() !== 'value') return false;
        if (!e.repeat) ctx.focus.focus(go);
        return true;
      },
      dispose: () => {
        disposed = true;
      },
    };
  };
}

export const setup: ScreenRender = createSetup(selectableTracks());
