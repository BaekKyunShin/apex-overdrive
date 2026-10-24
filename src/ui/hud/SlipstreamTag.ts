import { clamp } from '../../core/math';
import { AttrSlot, ClassSlot, h } from './dom';
import { n2 } from './popFlight';

/** 이 세기 이상이면 켠다. */
const ON = 0.12;
/** 원뿔 가장자리에서 깜박이지 않게 꺼지기 전 붙잡아 두는 시간(초). */
const HOLD = 0.3;

/**
 * 슬립스트림 표시: 앞차 뒤에 붙으면 계기 왼쪽 위에 흐르는 화살표 + SLIPSTREAM + 세기 막대가 뜬다(하늘색 = 니트로가 차는 중).
 */
export class SlipstreamTag {
  private readonly on: ClassSlot;
  private readonly fill: AttrSlot;
  private hold = 0;

  constructor(parent: HTMLElement) {
    const root = h('div', 'hud-ss', parent);
    root.setAttribute('aria-hidden', 'true');
    this.on = new ClassSlot(root, 'is-on');
    const chev = h('span', 'hud-ss__chev', root);
    for (let i = 0; i < 3; i++) h('i', '', chev);
    h('span', 'hud-ss__label', root, 'SLIPSTREAM');
    const bar = h('i', 'hud-ss__bar', root);
    const fill = h('i', 'hud-ss__fill', bar);
    fill.setAttribute('style', 'transform:scaleX(0)');
    this.fill = new AttrSlot(fill, 'style');
  }

  update(factor: number | undefined, dt: number): void {
    const f = factor ?? 0;
    if (f >= ON) {
      this.hold = HOLD;
      this.fill.set(`transform:scaleX(${n2(clamp(f, 0, 1))})`);
    } else {
      this.hold = Math.max(0, this.hold - dt);
    }
    this.on.set(this.hold > 0);
  }
}
