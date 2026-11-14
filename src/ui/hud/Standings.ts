import { AttrSlot, ClassSlot, HiddenSlot, TextSlot, h } from './dom';
import { stripeColor } from './teamColor';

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

/** 줄에 쓸 이름: 상대 줄은 약칭이 있으면 약칭(같은 차종이 여럿이어도 구별된다), 내 줄은 언제나 차 이름. */
export function rowLabel(r: Pick<StandingRow, 'name' | 'tag' | 'isPlayer'>): { text: string; tagged: boolean } {
  return !r.isPlayer && r.tag ? { text: r.tag, tagged: true } : { text: r.name, tagged: false };
}

/**
 * 줄 앞 팀 색 띠의 색(없으면 빈 문자열). 내 줄은 흰 판이 표시라 띠를 두지 않는다.
 * 남색·보라처럼 어두운 팀 색은 흑연 판 위에서 보이도록 같은 색상으로 밝힌다(`teamColor.ts`).
 */
export function rowStripe(r: Pick<StandingRow, 'color' | 'isPlayer'>): string {
  return r.isPlayer || !r.color ? '' : stripeColor(r.color);
}

/** 격차 칸: 선두는 "선두", 그 밖에는 선두와의 차(+초, 소수 한 자리). 모르면 비운다. */
export function gapLabel(position: number, gapMs: number | undefined): string {
  if (position === 1) return '선두';
  return gapMs === undefined ? '' : `+${(gapMs / 1000).toFixed(1)}`;
}

interface RowView {
  el: HTMLDivElement;
  team: AttrSlot;
  teamHidden: HiddenSlot;
  pos: TextSlot;
  name: TextSlot;
  gap: TextSlot;
  player: ClassSlot;
  tagged: ClassSlot;
  leader: ClassSlot;
}

/** 줄이 미끄러지는 시간(ms). */
const SLIDE_MS = 420;
/** 내 줄 번쩍임: 오르면 초록(--gain), 내리면 빨강(--redline)에서 흰 판(--paper)으로. */
const FLASH_UP = '#2fe07a';
const FLASH_DOWN = '#ff3b30';
const PLATE = '#f4f5f1';

/**
 * 타이밍 타워 아랫부분: 이번 랩 섹터(지나기 전에는 밑줄만, 지나면 보라 = 전체 최고·초록 = 내 최고·노랑 = 느림) + 순위표(선두와의 시간 차).
 * 상대 줄은 팀 색 띠 + 드라이버 약칭(값이 오면, 없으면 차 이름), 내 줄은 흰 판 + 차 이름.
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
      // 팀 색 띠는 줄 왼쪽 여백에 놓인다(칸을 차지하지 않아 띠가 없는 줄과 글자 줄이 맞는다).
      const team = h('i', 'hud-stand__team', el);
      team.hidden = true;
      const pos = h('span', 'hud-stand__pos hud-num', el);
      const name = h('span', 'hud-stand__name', el);
      const gap = h('span', 'hud-stand__gap hud-num', el);
      v = {
        el,
        team: new AttrSlot(team, 'style'),
        teamHidden: new HiddenSlot(team),
        pos: new TextSlot(pos),
        name: new TextSlot(name),
        gap: new TextSlot(gap),
        player: new ClassSlot(el, 'is-player'),
        tagged: new ClassSlot(el, 'is-tag'),
        leader: new ClassSlot(gap, 'is-leader'),
      };
      this.views.set(id, v);
    }
    return v;
  }

  update(rows: readonly StandingRow[], sectors: readonly SectorColor[]): void {
    const ids = rows.map((r, i) => r.id ?? `${r.name}#${i}`);
    rows.forEach((r, i) => {
      const v = this.view(ids[i]!);
      const label = rowLabel(r);
      const stripe = rowStripe(r);
      v.pos.set(String(r.position));
      v.name.set(label.text);
      v.tagged.set(label.tagged);
      v.teamHidden.set(stripe === '');
      if (stripe !== '') v.team.set(`background:${stripe}`);
      v.gap.set(gapLabel(r.position, r.gapMs));
      v.leader.set(r.position === 1);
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
