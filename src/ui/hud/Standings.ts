import { ClassSlot, TextSlot, h } from './dom';

export type SectorColor = 'purple' | 'green' | 'yellow' | null;

export interface StandingRow {
  /** 차를 구별하는 값(같은 차종이 여럿이어도 줄을 따라가게). 없으면 이름과 순서로 대신한다. */
  id?: string;
  position: number;
  name: string;
  /** 드라이버 약칭(세 글자, 예 VEL). 있으면 상대 차 줄은 차 이름 대신 이것을 보여 준다. */
  tag?: string;
  /** 팀 색(CSS 색). 줄 앞의 가는 띠. */
  color?: string;
  /** 선두와의 시간 차(ms). 선두는 0, 모르면 없음. */
  gapMs?: number;
  isPlayer: boolean;
}

interface RowView {
  el: HTMLDivElement;
  pos: TextSlot;
  name: TextSlot;
  gap: TextSlot;
  player: ClassSlot;
}

/** 줄이 미끄러지는 시간(ms). */
const SLIDE_MS = 420;
/** 내 줄 번쩍임: 오르면 초록(--gain), 내리면 빨강(--redline)에서 흰 판(--paper)으로. */
const FLASH_UP = '#2fe07a';
const FLASH_DOWN = '#ff3b30';
const PLATE = '#f4f5f1';

/**
 * 타이밍 타워 아랫부분: 이번 랩 섹터 색(보라 = 전체 최고, 초록 = 내 최고, 노랑 = 느림) + 순위표(선두와의 시간 차). 내 줄은 흰 판.
 * 순위가 바뀌면 줄 요소를 그대로 옮기며 미끄러지게 하고(FLIP), 내 줄이 오르면 초록·내리면 빨강으로 번쩍였다가 흰 판으로 돌아온다.
 */
export class Standings {
  private readonly list: HTMLElement;
  private readonly sectors: HTMLElement[] = [];
  private readonly views = new Map<string, RowView>();
  private order: string[] = [];
  private shownSectors = '';

  constructor(parent: HTMLElement) {
    const root = h('div', 'hud-stand', parent);
    const head = h('div', 'hud-stand__sectors', root);
    for (let i = 0; i < 3; i++) this.sectors.push(h('span', 'hud-stand__sector', head, `S${i + 1}`));
    this.list = h('div', 'hud-stand__list', root);
  }

  private view(id: string): RowView {
    let v = this.views.get(id);
    if (!v) {
      const el = h('div', 'hud-stand__row');
      v = {
        el,
        pos: new TextSlot(h('span', 'hud-stand__pos hud-num', el)),
        name: new TextSlot(h('span', 'hud-stand__name', el)),
        gap: new TextSlot(h('span', 'hud-stand__gap hud-num', el)),
        player: new ClassSlot(el, 'is-player'),
      };
      this.views.set(id, v);
    }
    return v;
  }

  update(rows: readonly StandingRow[], sectors: readonly SectorColor[]): void {
    const ids = rows.map((r, i) => r.id ?? `${r.name}#${i}`);
    rows.forEach((r, i) => {
      const v = this.view(ids[i]!);
      v.pos.set(String(r.position));
      v.name.set(r.name);
      v.gap.set(r.position === 1 ? 'LEADER' : r.gapMs === undefined ? '' : `+${(r.gapMs / 1000).toFixed(1)}`);
      v.player.set(r.isPlayer);
    });
    if (ids.length !== this.order.length || ids.some((id, i) => id !== this.order[i])) this.reorder(ids, rows);
    const sk = sectors.join(',');
    if (sk !== this.shownSectors) {
      this.shownSectors = sk;
      this.sectors.forEach((el, i) => {
        el.className = `hud-stand__sector${sectors[i] ? ` is-${sectors[i]}` : ''}`;
      });
    }
  }

  private reorder(ids: readonly string[], rows: readonly StandingRow[]): void {
    const before = new Map(this.order.map((id, i) => [id, i]));
    const keep = new Set(ids);
    for (const [id, v] of this.views) {
      if (keep.has(id)) continue;
      v.el.remove();
      this.views.delete(id);
    }
    // 필요한 자리만 옮긴다(이미 제자리인 줄은 건드리지 않음).
    ids.forEach((id, i) => {
      const el = this.views.get(id)!.el;
      if (this.list.children[i] !== el) this.list.insertBefore(el, this.list.children[i] ?? null);
    });
    this.order = [...ids];
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    ids.forEach((id, i) => {
      const was = before.get(id);
      if (was === undefined || was === i) return;
      const el = this.views.get(id)!.el;
      const trend = i < was ? 'up' : 'down';
      el.dataset.trend = trend;
      if (still) return;
      // 예전 자리(줄 높이 × 칸 수)에서 새 자리로 미끄러진다.
      el.animate([{ transform: `translateY(${(was - i) * 100}%)` }, { transform: 'translateY(0)' }], {
        duration: SLIDE_MS,
        easing: 'cubic-bezier(.2,.9,.25,1)',
      });
      if (rows[i]!.isPlayer) {
        el.animate([{ backgroundColor: trend === 'up' ? FLASH_UP : FLASH_DOWN }, { backgroundColor: PLATE }], { duration: 900, easing: 'ease-out' });
      }
    });
  }
}
