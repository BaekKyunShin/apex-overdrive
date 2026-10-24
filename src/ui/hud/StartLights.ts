import { h } from './dom';

/** 출발 신호등: 빨간 등 5개가 하나씩 켜지고, 모두 꺼지면 출발. 출발 직후 "GO"를 잠깐 보여 준다. */
export class StartLights {
  private readonly root: HTMLElement;
  private readonly lamps: HTMLElement[] = [];
  private readonly go: HTMLElement;
  private goTimer = 0;
  private shown = -1;

  constructor(parent: HTMLElement) {
    this.root = h('div', 'hud-lights hud-glass', parent);
    for (let i = 0; i < 5; i++) this.lamps.push(h('span', 'hud-lights__lamp', this.root));
    this.go = h('div', 'hud-lights__go hud-num', parent, 'GO');
    this.go.hidden = true;
  }

  /** lightsOn: 켜진 등 수(0~5), counting: 카운트다운 중인지. */
  update(lightsOn: number, counting: boolean, dt: number): void {
    this.root.hidden = !counting;
    if (counting && lightsOn !== this.shown) {
      this.lamps.forEach((l, i) => l.classList.toggle('is-on', i < lightsOn));
      this.shown = lightsOn;
    }
    if (!counting && this.shown >= 0) {
      this.shown = -1;
      this.goTimer = 1.2;
    }
    this.goTimer = Math.max(0, this.goTimer - dt);
    this.go.hidden = this.goTimer <= 0;
  }
}
