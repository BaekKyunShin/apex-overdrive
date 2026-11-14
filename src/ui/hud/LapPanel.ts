import { ClassSlot, HiddenSlot, TextSlot, h } from './dom';
import { deltaSign, formatDelta, formatLapTime } from './format';
import type { HudState } from './types';

/**
 * 타이밍 타워 윗부분: 랩 수(오른쪽에 최고 랩 대비 차이), 현재 랩 시간, 최고·직전 랩.
 * 차이 딱지는 머리 줄 오른쪽에 떠 있어 나타나고 사라져도 타워 폭·줄 자리가 바뀌지 않는다.
 */
export class LapPanel {
  private readonly count: TextSlot;
  private readonly total: TextSlot;
  private readonly time: TextSlot;
  private readonly best: TextSlot;
  private readonly last: TextSlot;
  private readonly bestEmpty: ClassSlot;
  private readonly lastEmpty: ClassSlot;
  private readonly delta: TextSlot;
  private readonly deltaHidden: HiddenSlot;
  private readonly ahead: ClassSlot;
  private readonly behind: ClassSlot;

  constructor(parent: HTMLElement) {
    const root = h('div', 'hud-lap', parent);
    const head = h('div', 'hud-lap__head', root);
    h('span', 'hud-k', head, '랩');
    this.count = new TextSlot(h('span', 'hud-lap__count hud-num', head));
    this.total = new TextSlot(h('span', 'hud-lap__total hud-num', head));
    const delta = h('span', 'hud-delta hud-num', head);
    delta.hidden = true;

    const main = h('div', 'hud-lap__main', root);
    this.time = new TextSlot(h('span', 'hud-lap__time hud-num', main));
    this.delta = new TextSlot(delta);
    this.deltaHidden = new HiddenSlot(delta);
    this.ahead = new ClassSlot(delta, 'is-ahead');
    this.behind = new ClassSlot(delta, 'is-behind');

    const splits = h('div', 'hud-lap__splits', root);
    const best = h('div', 'hud-lap__split is-best', splits);
    h('span', 'hud-k', best, '최고');
    const bestValue = h('span', 'hud-lap__best hud-num is-empty', best);
    this.best = new TextSlot(bestValue);
    this.bestEmpty = new ClassSlot(bestValue, 'is-empty');
    const last = h('div', 'hud-lap__split', splits);
    h('span', 'hud-k', last, '직전');
    const lastValue = h('span', 'hud-lap__last hud-num is-empty', last);
    this.last = new TextSlot(lastValue);
    this.lastEmpty = new ClassSlot(lastValue, 'is-empty');
  }

  update(s: HudState): void {
    this.count.set(String(s.lap));
    this.total.set(`/${s.totalLaps}`);
    this.time.set(formatLapTime(s.lapTimeMs));
    this.best.set(formatLapTime(s.bestLapMs));
    this.bestEmpty.set(s.bestLapMs === undefined);
    this.last.set(formatLapTime(s.lastLapMs));
    this.lastEmpty.set(s.lastLapMs === undefined);
    const d = s.deltaMs;
    const shown = d !== undefined && Number.isFinite(d);
    this.deltaHidden.set(!shown);
    if (!shown) return;
    const sign = deltaSign(d);
    this.delta.set(formatDelta(d));
    this.ahead.set(sign < 0);
    this.behind.set(sign > 0);
  }
}
