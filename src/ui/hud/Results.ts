import { formatLapTime } from './format';
import { h } from './dom';

export interface ResultRow {
  position: number;
  name: string;
  /** 드라이버 이름·약칭과 팀 색(있으면 차 이름 앞에 보여 준다). */
  driver?: string;
  tag?: string;
  color?: string;
  /** 완주 시간(ms). 없으면 "+n랩"이나 DNF. */
  timeMs?: number;
  bestLapMs?: number;
  isPlayer: boolean;
}

/** 결과표 머리말(없으면 제목만). */
export interface ResultInfo {
  /** 플레이어 순위와 전체 차 수. */
  position?: number;
  total?: number;
  /** 트랙·랩·시간대·날씨 한 줄. */
  subtitle?: string;
}

const PLACE = ['is-gold', 'is-silver', 'is-bronze'];
const HEAD = ['VICTORY', 'PODIUM', 'PODIUM'];

/** 1위와의 차(+1.234, 1분 넘으면 +1:02.345). 랩 시간처럼 반올림 대신 버린다. */
export function formatGap(ms: number): string {
  const t = Math.floor(Math.max(0, ms));
  if (t < 60_000) return `+${Math.floor(t / 1000)}.${String(t % 1000).padStart(3, '0')}`;
  return `+${formatLapTime(t)}`;
}

/** 레이스 결과표(완주 뒤 화면 오른쪽): 큰 순위 → 표(줄이 차례로 들어온다). 내 줄은 흰 판, 전체 최고 랩은 보라. */
export class Results {
  private readonly root: HTMLElement;

  constructor(parent: HTMLElement) {
    this.root = h('div', 'hud-results hud-panel hud-frost', parent);
    this.root.hidden = true;
  }

  show(rows: readonly ResultRow[], title: string, info: ResultInfo = {}): void {
    this.root.replaceChildren();
    const pos = info.position;
    const podium = pos !== undefined && pos >= 1 && pos <= 3;
    this.root.className = `hud-results hud-panel hud-frost${podium ? ` ${PLACE[pos - 1]}` : ''}`;
    const head = h('div', 'hud-results__head', this.root);
    if (pos !== undefined) {
      const place = h('div', 'hud-results__place hud-wide', head);
      h('span', 'hud-results__p', place, 'P');
      place.append(String(pos));
      if (info.total) h('span', 'hud-results__of hud-num', place, `/${info.total}`);
    }
    const titles = h('div', 'hud-results__titles', head);
    h('div', 'hud-results__title hud-wide', titles, podium ? HEAD[pos - 1]! : title);
    if (info.subtitle) h('div', 'hud-results__sub', titles, info.subtitle);

    const cols = h('div', 'hud-results__cols', this.root);
    for (const c of ['순위', '차', '기록', '최고 랩']) h('span', '', cols, c);

    const table = h('div', 'hud-results__table', this.root);
    const winner = rows.find((r) => r.timeMs !== undefined)?.timeMs;
    let fastest: number | undefined;
    for (const r of rows) if (r.bestLapMs !== undefined && (fastest === undefined || r.bestLapMs < fastest)) fastest = r.bestLapMs;
    rows.forEach((r, i) => {
      const row = h('div', `hud-results__row${r.isPlayer ? ' is-player' : ''}`, table);
      row.style.setProperty('--i', String(i));
      h('span', 'hud-results__pos hud-num', row, String(r.position));
      h('span', 'hud-results__name', row, r.name);
      const time = r.timeMs === undefined ? 'DNF' : i === 0 || winner === undefined ? formatLapTime(r.timeMs) : formatGap(r.timeMs - winner);
      h('span', 'hud-results__time hud-num', row, time);
      const best = h('span', 'hud-results__best hud-num', row, r.bestLapMs === undefined ? '--:--.---' : formatLapTime(r.bestLapMs));
      if (r.bestLapMs !== undefined && r.bestLapMs === fastest) best.classList.add('is-fastest');
    });
    this.root.hidden = false;
  }

  hide(): void {
    this.root.hidden = true;
  }
}
