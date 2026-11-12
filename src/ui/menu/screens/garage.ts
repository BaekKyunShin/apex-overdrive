import './garage.css';
import type { CarClass } from '../../../sim/vehicle/types';
import { h } from '../../kit/dom';
import { button, cells, focusable, panel, statBar, swatch, tabs } from '../../kit/parts';
import { keycap } from '../../kit/promptBar';
import { CLASS_ORDER, PAINTS, carGroups, carSpecCells, paintCss, statRows } from '../model';
import type { ScreenRender } from '../types';
import { MOVE_ALL, SELECT, backPrompt, frame } from './common';

/**
 * 차고: 등급 탭(Q/E) → 그 등급의 차 목록 → 색상 → 레이스 설정으로. 오른쪽 아래에 제원과 스탯
 * (들어올 때 타던 차와의 차이 ▲▼). 차·색을 바꿔도 화면을 다시 그리지 않고 바뀐 곳만 고친다.
 */
export const garage: ScreenRender = (ctx, root) => {
  /** 비교 기준: 차고에 들어올 때 타던 차. */
  const baseline = ctx.car;
  const groups = carGroups();
  let carClass: CarClass = ctx.car.carClass;

  const body = frame(root, '차고');
  body.classList.add('mn-garage');

  // 등급 탭
  const tabRow = h('div', 'mn-garage__tabs k-enter', body);
  const classTabs = tabs(tabRow, {
    label: '등급',
    choices: CLASS_ORDER.map((c) => ({ value: c, label: c })),
    value: carClass,
    onChange: (v) => {
      carClass = v;
      drawCars();
      ctx.focus.refresh();
    },
  });
  const tabKeys = h('span', 'mn-garage__keys', tabRow);
  keycap(tabKeys, 'Q');
  keycap(tabKeys, 'E');

  // 차 목록(고른 등급만). 방향키로 옮기면 바로 그 차를 보여 준다.
  const carList = h('div', 'k-list k-list--sm mn-garage__cars k-enter', body);
  carList.dataset.navGroup = '';
  carList.dataset.navAuto = '';
  const carButtons = new Map<number, HTMLButtonElement>();
  const markCar = (): void => {
    for (const [index, b] of carButtons) {
      const on = index === ctx.carIndex;
      b.classList.toggle('is-selected', on);
      b.setAttribute('aria-pressed', String(on));
    }
  };
  const pickCar = (index: number): void => {
    // 이미 고른 차를 다시 누르면 그 차로 레이스 설정으로 넘어간다.
    if (index === ctx.carIndex) {
      ctx.go('setup');
      return;
    }
    ctx.selectCar(index);
    markCar();
    drawCard();
  };
  const drawCars = (): void => {
    carList.replaceChildren();
    carButtons.clear();
    for (const e of groups.find((g) => g.carClass === carClass)!.cars) {
      carButtons.set(e.index, focusable(carList, 'k-item', `${e.car.brand} ${e.car.model}`, () => pickCar(e.index)));
    }
    markCar();
  };

  // 색상
  const paintRow = h('div', 'mn-garage__paints k-enter', body);
  h('span', 'k-label', paintRow, '색상');
  const paints = h('div', 'mn-garage__swatches', paintRow);
  paints.dataset.navGroup = '';
  paints.dataset.navAuto = '';
  paints.dataset.navWrap = '';
  paints.setAttribute('role', 'group');
  paints.setAttribute('aria-label', '색상');
  const paintButtons = PAINTS.map((p, i) =>
    swatch(paints, p.name, paintCss(p.color), () => {
      ctx.selectPaint(i);
      markPaint();
    }),
  );
  const markPaint = (): void => {
    paintButtons.forEach((b, i) => {
      const on = i === ctx.paintIndex;
      b.classList.toggle('is-selected', on);
      b.setAttribute('aria-pressed', String(on));
    });
  };

  const actions = h('div', 'mn-garage__actions k-enter', body);
  button(actions, '이 차로 레이스 설정', () => ctx.go('setup'));

  // 제원·스탯(오른쪽 아래)
  const card = panel(root, 'mn-garage__card k-enter');
  const brand = h('div', 'k-label', card);
  const model = h('div', 'mn-garage__model k-wide', card);
  const spec = cells(card, [], 'mn-garage__spec');
  const stats = h('div', 'mn-garage__stats', card);
  const bars = statRows(ctx.car).map(() => statBar(stats));
  const drawCard = (): void => {
    const car = ctx.car;
    brand.textContent = car.brand;
    model.textContent = car.model;
    spec.set(carSpecCells(car));
    statRows(car, baseline).forEach((row, i) => bars[i]!.set(row));
  };

  drawCars();
  markPaint();
  drawCard();

  /** Q/E: 등급을 바꾸고 그 등급의 차(고른 차가 있으면 그 차)로 포커스를 옮긴다. */
  const stepClass = (d: number): void => {
    const i = CLASS_ORDER.indexOf(carClass);
    carClass = CLASS_ORDER[(i + d + CLASS_ORDER.length) % CLASS_ORDER.length]!;
    classTabs.set(carClass);
    drawCars();
    ctx.focus.focus(carButtons.get(ctx.carIndex) ?? carButtons.values().next().value ?? null, { instant: true });
  };

  return {
    prompts: [MOVE_ALL, SELECT, { keys: ['Q', 'E'], label: '등급' }, backPrompt(ctx)],
    focus: carButtons.get(ctx.carIndex) ?? null,
    onKey(e) {
      if (e.code !== 'KeyQ' && e.code !== 'KeyE') return false;
      if (!e.repeat) stepClass(e.code === 'KeyE' ? 1 : -1);
      return true;
    },
  };
};
