import './garage.css';
import { CARS } from '../../../data/cars';
import { h } from '../../kit/dom';
import { cells, statBar, swatch } from '../../kit/parts';
import { keycap, type Prompt } from '../../kit/promptBar';
import { CLASS_LABEL, PAINTS, paintCss, statRows } from '../model';
import type { ScreenRender } from '../types';
import { backPrompt, frame, isSelectKey } from './common';
import { type GarageFlow, type NameFit, browse, carStatus, decide, fitName, isBrowsing, jumpClass, previewDelay, primaryAction, specCells } from './garageModel';
import { carStrip } from './garageStrip';

/** 둘러보는 동안 색 이름 자리에 뜨는 안내. */
const PAINT_LOCKED = '이 차로 바꾸면 고를 수 있다';

/** 모델명이 쓸 수 있는 폭(왼쪽 단 폭에 대한 비율). */
const FIT_MARGIN = 0.985;

/** 차·상태가 바뀐 자리를 짧게 다시 띄운다(무엇이 바뀌었는지 보이게). 움직임 줄이기 설정이면 하지 않는다. */
function swapIn(el: HTMLElement): void {
  if (typeof el.animate !== 'function' || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  el.animate(
    [
      { opacity: 0, transform: 'translateY(0.35em)' },
      { opacity: 1, transform: 'none' },
    ],
    { duration: 220, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' },
  );
}

/**
 * 차고: 왼쪽 단에 보고 있는 차(브랜드·모델명·등급 → 제원·스탯·색상), 아래에 12종 옆모습 띠. 차(3D)는 오른쪽 위에 선다.
 *
 * 둘러보기와 결정을 나눈다(`garageModel.ts`).
 * - 띠에서 ←→(Q/E는 등급 건너뛰기)로 옮기는 것은 둘러보기: 배경 차와 정보만 바뀌고, 스탯에 지금 타는 차와의 차이(▲▼)가 붙는다.
 * - Enter가 결정: 둘러보는 차면 그 차로 바꿔 저장하고, 이미 타는 차면 레이스 설정으로 간다. 무엇을 하는지는
 *   이름 아래 안내와 조작 안내 줄에 늘 쓰여 있다. 결정하지 않고 나가면 타는 차는 그대로다.
 * - 색상은 지금 타는 차에만 칠한다(고르는 즉시 저장). 둘러보는 동안에는 견본이 꺼져 있고, 그 차로 바꾸면 켜진다
 *   — 차를 정한 뒤 색을 고르는 한 방향 흐름이라, 둘러보다 고른 색이 타는 차에 몰래 칠해지는 일이 없다.
 * 차·색을 바꿔도 화면을 다시 그리지 않고 바뀐 곳만 고친다. 배경 차 바꾸기는 무거워서, 키를 누른 채 훑을 때는
 * 화면(띠·이름·스탯)만 바로 따라가고 배경 차는 멈춘 뒤에 한 번만 바꾼다.
 */
export const garage: ScreenRender = (ctx, root) => {
  let flow: GarageFlow = { owned: ctx.carIndex, viewing: ctx.carIndex };
  /** 포커스가 있는 줄: 조작 안내 줄이 달라진다. */
  let zone: 'cars' | 'paint' = 'cars';
  const classes = CARS.map((c) => c.carClass);
  const paintOf = (): number | undefined => PAINTS[ctx.paintIndex]!.color;

  // ── 배경 차: 쉬다가 옮기면 바로, 잇달아 옮기면 멈춘 뒤에 띄운다(garageModel.previewDelay) ──
  /** 지금 배경에 떠 있는 차. */
  let staged = flow.owned;
  let stagedAt = -Infinity;
  let stageTimer = 0;
  /** 메뉴가 방금 그 차를 띄웠다(차 결정·색 고르기): 기다리던 것은 버린다. */
  const settle = (index: number): void => {
    window.clearTimeout(stageTimer);
    staged = index;
    stagedAt = performance.now();
  };
  const stage = (): void => {
    ctx.on.preview(CARS[flow.viewing]!.id, paintOf());
    settle(flow.viewing);
  };
  const requestStage = (): void => {
    window.clearTimeout(stageTimer);
    const wait = previewDelay(performance.now(), stagedAt);
    if (wait === 0) stage();
    else stageTimer = window.setTimeout(stage, wait);
  };

  const body = frame(root, '차고');
  body.classList.add('mn-garage');

  // ── 보고 있는 차: 브랜드 · 등급 → 모델명 → 상태와 Enter가 하는 일 ──
  const hero = h('div', 'mn-garage__hero', body);
  const lead = h('div', 'mn-garage__lead k-enter', hero);
  const brand = h('span', 'mn-garage__brand', lead);
  const carClass = h('span', 'mn-garage__class', lead);
  const model = h('h2', 'mn-garage__model k-wide k-enter', hero);
  // 모델명 폭을 재는 조각(같은 글꼴, 기본 크기).
  const probe = h('span', 'mn-garage__probe k-wide', hero);
  probe.setAttribute('aria-hidden', 'true');
  const status = h('div', 'mn-garage__status k-enter', hero);
  // 결정(Enter)은 포커스를 옮기지 않으므로 바뀐 상태를 읽어 준다.
  status.setAttribute('aria-live', 'polite');
  const state = h('span', 'mn-garage__state', status);
  const action = h('button', 'mn-garage__action k-prompt', status);
  action.type = 'button';
  action.tabIndex = -1;
  keycap(h('span', 'k-prompt__keys', action), 'Enter');
  const actionLabel = h('span', 'k-prompt__label', action);

  // ── 제원 · 스탯 · 색상(아래에 붙여 둔다: 모델명이 두 줄이 돼도 움직이지 않는다) ──
  const data = h('div', 'mn-garage__data', body);
  const spec = cells(data, [], 'mn-garage__spec k-enter');
  const stats = h('div', 'mn-garage__stats k-enter is-arming', data);
  const compare = h('div', 'mn-garage__compare', stats);
  const bars = statRows(CARS[flow.viewing]!).map(() => statBar(stats));

  const paintBox = h('div', 'mn-garage__paints k-enter', data);
  const paintHead = h('div', 'mn-garage__paint-head', paintBox);
  h('span', 'k-label', paintHead, '색상');
  const paintName = h('span', 'mn-garage__paint', paintHead);
  const swatches = h('div', 'mn-garage__swatches', paintBox);
  swatches.dataset.navGroup = '';
  swatches.dataset.navAuto = '';
  swatches.dataset.navWrap = '';
  swatches.setAttribute('role', 'group');
  swatches.setAttribute('aria-label', '색상');
  const paintButtons = PAINTS.map((p, i) =>
    swatch(swatches, p.name, paintCss(p.color), () => {
      if (i === ctx.paintIndex) return;
      // 저장 + 타는 차(견본이 켜져 있을 때는 곧 보고 있는 차)에 칠해 보여 준다.
      ctx.selectPaint(i);
      settle(flow.owned);
      markPaint();
    }),
  );
  const markPaint = (): void => {
    paintButtons.forEach((b, i) => {
      const on = i === ctx.paintIndex;
      b.classList.toggle('is-selected', on);
      b.setAttribute('aria-pressed', String(on));
    });
    showPaintName();
  };
  /** 색 이름: 견본에 포커스가 있으면 그 색, 아니면 고른 색. 둘러보는 동안에는 색을 고르는 방법. */
  const showPaintName = (): void => {
    const i = paintButtons.indexOf(document.activeElement as HTMLButtonElement);
    paintName.textContent = isBrowsing(flow) ? PAINT_LOCKED : PAINTS[i >= 0 ? i : ctx.paintIndex]!.name;
  };

  // ── 썸네일 띠 ──
  const strip = carStrip(root, {
    cars: CARS,
    // 보고 있는 차를 마우스로 다시 누르면 Enter와 같다(방향키로 그 차에 돌아온 것은 아니다).
    onPick: (index, pointer) => (pointer && index === flow.viewing ? primary() : view(index)),
    onClass: (c) => viewAndFocus(classes.indexOf(c)),
  });

  // ── 모델명: 폭에 맞춰 한 줄 또는 두 줄, 넘치면 살짝 줄인다 ──
  let shown: NameFit | null = null;
  const measure = (text: string): number => {
    probe.textContent = text;
    return probe.getBoundingClientRect().width;
  };
  const fitModel = (): void => {
    const name = CARS[flow.viewing]!.model;
    // 여유를 조금 둔다: 줄인 글자의 폭이 잰 값에 정확히 비례하지는 않는다(글자 사이 반올림).
    const fit = fitName(name, model.clientWidth * FIT_MARGIN - 1, measure);
    probe.textContent = '';
    if (shown && shown.scale === fit.scale && shown.lines.join('\n') === fit.lines.join('\n')) return;
    const changed = shown !== null && shown.lines.join(' ') !== name;
    shown = fit;
    model.style.setProperty('--fit', fit.scale.toFixed(4));
    model.replaceChildren();
    fit.lines.forEach((line, i) => {
      if (i > 0) model.append(' ');
      h('span', 'mn-garage__line', model, line);
    });
    if (changed) swapIn(model);
  };

  const prompts = (): Prompt[] => {
    const enter: Prompt = { keys: ['Enter'], label: carStatus(flow, CARS).action, action: primary };
    const jump: Prompt = { keys: ['Q', 'E'], label: '등급' };
    if (zone === 'paint') return [{ keys: ['←', '→'], label: '색상' }, { keys: ['↑', '↓'], label: '차' }, jump, enter, backPrompt(ctx)];
    // 둘러보는 동안에는 색상 줄에 갈 수 없다.
    const toPaint: Prompt[] = isBrowsing(flow) ? [] : [{ keys: ['↑', '↓'], label: '색상' }];
    return [{ keys: ['←', '→'], label: '차' }, ...toPaint, jump, enter, backPrompt(ctx)];
  };

  /** 보고 있는 차·상태에 맞춰 바뀐 곳만 고친다. */
  const draw = (): void => {
    const car = CARS[flow.viewing]!;
    const st = carStatus(flow, CARS);
    brand.textContent = car.brand;
    carClass.textContent = CLASS_LABEL[car.carClass];
    fitModel();
    root.classList.toggle('is-browsing', st.browsing);
    state.textContent = st.state;
    actionLabel.textContent = st.action;
    spec.set(specCells(car));
    compare.textContent = st.compare;
    statRows(car, st.browsing ? CARS[flow.owned] : undefined).forEach((row, i) => bars[i]!.set(row));
    paintBox.classList.toggle('is-locked', st.browsing);
    for (const b of paintButtons) b.disabled = st.browsing;
    showPaintName();
    strip.mark(flow.viewing, flow.owned);
  };

  /** 둘러보기: 그 차를 배경에 띄우고 정보를 바꾼다(저장하지 않는다). */
  const view = (index: number): void => {
    const next = browse(flow, index, CARS.length);
    if (next.viewing === flow.viewing) return;
    flow = next;
    requestStage();
    draw();
    swapIn(lead);
    // 색상 줄에 있다가(마우스로 띠를 눌러) 둘러보기 시작하면 견본이 꺼지므로 포커스를 띠로 옮긴다.
    if (swatches.contains(ctx.focus.current)) ctx.focus.focus(strip.buttons[flow.viewing] ?? null);
    ctx.setPrompts(prompts());
  };

  const viewAndFocus = (index: number): void => {
    view(index);
    ctx.focus.focus(strip.buttons[flow.viewing] ?? null);
  };

  /** Enter: 둘러보는 차면 그 차로 바꾸고(저장), 이미 타는 차면 레이스 설정으로. */
  function primary(): void {
    if (primaryAction(flow) === 'setup') {
      ctx.go('setup');
      return;
    }
    ctx.selectCar(flow.viewing);
    settle(flow.viewing);
    flow = decide(flow);
    draw();
    swapIn(status);
    ctx.setPrompts(prompts());
  }
  action.addEventListener('click', primary);

  // 포커스가 줄을 옮기면 조작 안내 줄과 색 이름을 맞춘다(방향키·마우스 올림 모두 실제 포커스를 옮긴다).
  const onFocusIn = (e: FocusEvent): void => {
    const next = e.target instanceof Node && swatches.contains(e.target) ? 'paint' : 'cars';
    showPaintName();
    if (next === zone) return;
    zone = next;
    ctx.setPrompts(prompts());
  };
  root.addEventListener('focusin', onFocusIn);

  // 진입 연출: 스탯 막대는 정보가 떠오른 뒤 0에서 제 값까지 자란다(한 번).
  const arm = (): void => stats.classList.remove('is-arming');
  stats.addEventListener('animationend', arm, { once: true });
  const armTimer = window.setTimeout(arm, 700);

  // 글꼴이 늦게 오거나 창 크기가 바뀌면 모델명을 다시 맞춘다.
  const watch = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(fitModel);
  watch?.observe(model);
  document.fonts?.addEventListener?.('loadingdone', fitModel);

  draw();
  markPaint();

  return {
    prompts: prompts(),
    focus: strip.buttons[flow.viewing] ?? null,
    onKey(e) {
      if (e.code === 'KeyQ' || e.code === 'KeyE') {
        if (!e.repeat) viewAndFocus(jumpClass(classes, flow.viewing, e.code === 'KeyE' ? 1 : -1));
        return true;
      }
      if (!isSelectKey(e)) return false;
      // 마우스로 올려 둔(아직 고르지 않은) 차·색이면 공통 처리에 맡긴다: 먼저 그것을 고른다.
      const cur = ctx.focus.current;
      if (cur && !cur.classList.contains('is-selected')) return false;
      if (!e.repeat) primary();
      return true;
    },
    dispose() {
      window.clearTimeout(armTimer);
      window.clearTimeout(stageTimer);
      watch?.disconnect();
      strip.dispose();
      document.fonts?.removeEventListener?.('loadingdone', fitModel);
      // 결정하지 않고 나가면 배경을 타는 차로 되돌린다.
      if (staged !== flow.owned) ctx.on.preview(CARS[flow.owned]!.id, paintOf());
    },
  };
};
