import { HiddenSlot, TextSlot, h } from './dom';
import type { HudState } from './types';

/** 오른쪽 위 순위 "P1 /8". 순위가 없으면(타임 트라이얼 등) 숨긴다. */
export class PositionBadge {
  private readonly hidden: HiddenSlot;
  private readonly value: TextSlot;
  private readonly total: TextSlot;

  constructor(parent: HTMLElement) {
    const root = h('div', 'hud-pos hud-slab', parent);
    root.hidden = true;
    this.hidden = new HiddenSlot(root);
    h('span', 'hud-pos__p', root, 'P');
    this.value = new TextSlot(h('span', 'hud-pos__value hud-num', root));
    this.total = new TextSlot(h('span', 'hud-pos__total hud-num', root));
  }

  update(s: HudState): void {
    const p = s.position;
    this.hidden.set(p === undefined);
    if (p === undefined) return;
    this.value.set(String(p));
    this.total.set(s.totalCars === undefined ? '' : `/${s.totalCars}`);
  }
}
