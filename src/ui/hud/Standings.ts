import { h } from './dom';

export type SectorColor = 'purple' | 'green' | 'yellow' | null;

export interface StandingRow {
  position: number;
  name: string;
  /** 선두와의 시간 차(ms). 선두는 0, 모르면 없음. */
  gapMs?: number;
  isPlayer: boolean;
}

/** 왼쪽 순위표(선두와의 시간 차) + 이번 랩 섹터 색(보라 = 전체 최고, 초록 = 내 최고, 노랑 = 느림). */
export class Standings {
  private readonly list: HTMLElement;
  private readonly sectors: HTMLElement[] = [];
  private shown = '';
  private shownSectors = '';

  constructor(parent: HTMLElement) {
    const root = h('div', 'hud-stand hud-glass', parent);
    const head = h('div', 'hud-stand__sectors', root);
    for (let i = 0; i < 3; i++) this.sectors.push(h('span', 'hud-stand__sector', head, `S${i + 1}`));
    this.list = h('div', 'hud-stand__list', root);
  }

  update(rows: readonly StandingRow[], sectors: readonly SectorColor[]): void {
    const key = rows.map((r) => `${r.position}|${r.name}|${r.gapMs === undefined ? '' : Math.round(r.gapMs / 100)}|${r.isPlayer ? 1 : 0}`).join(';');
    if (key !== this.shown) {
      this.shown = key;
      this.list.replaceChildren();
      for (const r of rows) {
        const row = h('div', `hud-stand__row${r.isPlayer ? ' is-player' : ''}`, this.list);
        h('span', 'hud-stand__pos hud-num', row, String(r.position));
        h('span', 'hud-stand__name', row, r.name);
        const gap = r.position === 1 ? 'LEADER' : r.gapMs === undefined ? '' : `+${(r.gapMs / 1000).toFixed(1)}`;
        h('span', 'hud-stand__gap hud-num', row, gap);
      }
    }
    const sk = sectors.join(',');
    if (sk !== this.shownSectors) {
      this.shownSectors = sk;
      this.sectors.forEach((el, i) => {
        el.className = `hud-stand__sector${sectors[i] ? ` is-${sectors[i]}` : ''}`;
      });
    }
  }
}
