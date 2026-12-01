import '../kit/tokens.css';
import './curtain.css';
import { h } from './dom';

/**
 * 메뉴 배경 가림막: 레이스 설정에서 트랙을 바꿀 때 3D 장면만 짧게 어둡게 덮었다 걷는다(app/trackPreview.ts가 세기를 정한다).
 * 메뉴보다 먼저 붙어 메뉴 글자는 그 위에 그대로 보이고, 누르기는 통과시킨다.
 */
export class Curtain {
  readonly el: HTMLDivElement;
  private shown = -1;

  constructor(parent: HTMLElement) {
    this.el = h('div', 'curtain', parent);
    this.el.setAttribute('aria-hidden', 'true');
    this.set(0);
  }

  /** 세기(0~1). 0이면 숨긴다. 바뀐 때만 DOM에 쓴다. */
  set(opacity: number): void {
    const o = Math.round(Math.max(0, Math.min(1, opacity)) * 100) / 100;
    if (o === this.shown) return;
    this.shown = o;
    this.el.hidden = o === 0;
    this.el.style.opacity = String(o);
  }
}
