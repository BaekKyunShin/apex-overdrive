import { h } from './dom';

/**
 * 니어미스 순간 스친 쪽 화면 가장자리가 바람처럼 번쩍인다(0.4초). 다른 HUD 판보다 아래에 깔린다.
 */
export class EdgeFlash {
  private readonly left: HTMLElement;
  private readonly right: HTMLElement;

  constructor(parent: HTMLElement) {
    this.left = h('i', 'hud-edge is-left', parent);
    this.right = h('i', 'hud-edge is-right', parent);
  }

  /** strength 0~1: 가까이 스칠수록 진하게. */
  flash(side: 'left' | 'right', strength = 1): void {
    const el = side === 'left' ? this.left : this.right;
    const a = 0.45 + 0.55 * Math.max(0, Math.min(1, strength));
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.animate(
      still
        ? [{ opacity: 0 }, { opacity: a * 0.6, offset: 0.2 }, { opacity: 0 }]
        : [
            { opacity: 0, transform: 'scaleX(0.55)' },
            { opacity: a, transform: 'scaleX(1)', offset: 0.16 },
            { opacity: 0, transform: 'scaleX(1.2)' },
          ],
      { duration: 420, easing: 'ease-out' },
    );
  }
}
