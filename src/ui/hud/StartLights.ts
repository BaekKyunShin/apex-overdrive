import { h } from './dom';

/**
 * HUD 출발 신호등: 위 가운데 작은 판(빨간 등 5개). 3D 갠트리 신호등이 화면에 잘 보이면 흐리게 숨겨
 * 진짜 신호등에 시선이 가게 한다. 모두 꺼지면(출발) 초록 판 "GO"를 잠깐 띄운다.
 */
export class StartLights {
  private readonly root: HTMLElement;
  private readonly lamps: HTMLElement[] = [];
  private readonly go: HTMLElement;
  private goTimer = 0;
  private shown = -1;
  private subtle = false;

  constructor(parent: HTMLElement) {
    this.root = h('div', 'hud-lights hud-panel', parent);
    this.root.setAttribute('role', 'img');
    for (let i = 0; i < 5; i++) this.lamps.push(h('span', 'hud-lights__lamp', this.root));
    this.root.hidden = true;
    this.go = h('div', 'hud-lights__go hud-wide', parent, 'GO');
    this.go.hidden = true;
  }

  /**
   * lightsOn: 켜진 등 수(0~5), counting: 카운트다운 중인지, inView: 3D 신호등이 화면에 잘 보이는지.
   * 카운트다운이 끝나는 순간 GO를 1.1초 보여 준다.
   */
  update(lightsOn: number, counting: boolean, dt: number, inView = false): void {
    this.root.hidden = !counting;
    if (counting && lightsOn !== this.shown) {
      this.lamps.forEach((l, i) => l.classList.toggle('is-on', i < lightsOn));
      this.root.setAttribute('aria-label', `출발 신호 ${lightsOn}/5`);
      this.shown = lightsOn;
    }
    if (inView !== this.subtle) {
      this.subtle = inView;
      this.root.classList.toggle('is-subtle', inView);
    }
    if (!counting && this.shown >= 0) {
      this.shown = -1;
      this.goTimer = 1.1;
    }
    this.goTimer = Math.max(0, this.goTimer - dt);
    this.go.hidden = this.goTimer <= 0;
  }

  /** 새 레이스: GO가 남아 있으면 지운다. */
  reset(): void {
    this.shown = -1;
    this.goTimer = 0;
    this.go.hidden = true;
    this.root.hidden = true;
  }
}
