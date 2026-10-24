import { formatLapTime } from './format';
import { h } from './dom';

export interface ResultRow {
  position: number;
  name: string;
  /** 완주 시간(ms). 없으면 "+n랩"이나 DNF. */
  timeMs?: number;
  bestLapMs?: number;
  isPlayer: boolean;
}

/** 레이스 결과표(완주 뒤 화면 가운데). */
export class Results {
  private readonly root: HTMLElement;

  constructor(parent: HTMLElement) {
    this.root = h('div', 'hud-results hud-glass', parent);
    this.root.hidden = true;
  }

  show(rows: readonly ResultRow[], title: string): void {
    this.root.replaceChildren();
    h('div', 'hud-results__title', this.root, title);
    const table = h('div', 'hud-results__table', this.root);
    for (const r of rows) {
      const row = h('div', `hud-results__row${r.isPlayer ? ' is-player' : ''}`, table);
      h('span', 'hud-results__pos hud-num', row, String(r.position));
      h('span', 'hud-results__name', row, r.name);
      h('span', 'hud-results__time hud-num', row, r.timeMs === undefined ? 'DNF' : formatLapTime(r.timeMs));
      h('span', 'hud-results__best hud-num', row, r.bestLapMs === undefined ? '--:--.---' : formatLapTime(r.bestLapMs));
    }
    h('div', 'hud-results__hint', this.root, 'R 다시 시작');
    this.root.hidden = false;
  }

  hide(): void {
    this.root.hidden = true;
  }
}
