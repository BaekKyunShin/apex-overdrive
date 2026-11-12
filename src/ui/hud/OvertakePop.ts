import { h } from './dom';

/** 떠 있는 시간(ms). */
const DURATION = 1700;

/**
 * 추월 팝업: 순위 배지 왼쪽으로 OVERTAKE(초록) 또는 SLIPSTREAM PASS(하늘색) 태그가 미끄러져 나오고,
 * 아래에 앞지른 차 이름을 작게 쓴다. 순위 배지 요소 안에 붙여 배지 폭에 맞춰 자리를 잡는다.
 */
export class OvertakePop {
  private readonly root: HTMLDivElement;
  private readonly tag: HTMLSpanElement;
  private readonly name: HTMLSpanElement;
  private anims: Animation[] = [];

  constructor(badge: HTMLElement) {
    this.root = h('div', 'hud-ot', badge);
    this.root.hidden = true;
    this.root.setAttribute('aria-hidden', 'true');
    this.tag = h('span', 'hud-ot__tag hud-wide', this.root);
    this.name = h('span', 'hud-ot__name', this.root);
  }

  show(name: string, slipstream: boolean): void {
    this.stop();
    this.root.classList.toggle('is-slip', slipstream);
    this.tag.textContent = slipstream ? 'SLIPSTREAM PASS' : 'OVERTAKE';
    this.name.textContent = name;
    this.root.hidden = false;
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const timing: KeyframeAnimationOptions = { duration: DURATION, fill: 'forwards' };
    const main = this.root.animate(
      still
        ? [{ opacity: 1 }, { opacity: 1, offset: 0.85 }, { opacity: 0 }]
        : [
            { opacity: 0, transform: 'translateX(28px)', easing: 'cubic-bezier(.2,.9,.25,1)' },
            { opacity: 1, transform: 'translateX(0)', offset: 0.12 },
            { opacity: 1, transform: 'translateX(-4px)', offset: 0.82 },
            { opacity: 0, transform: 'translateX(-18px)', offset: 1 },
          ],
      timing,
    );
    this.anims = [main];
    if (!still) {
      // 태그가 들어오는 순간 한 번 번쩍인다.
      this.anims.push(this.tag.animate([{ filter: 'brightness(2.2)' }, { filter: 'brightness(1)' }], { duration: 420, easing: 'ease-out' }));
    }
    main.onfinish = () => {
      this.anims = [];
      this.root.hidden = true;
    };
  }

  private stop(): void {
    for (const a of this.anims) {
      a.onfinish = null;
      a.cancel();
    }
    this.anims = [];
  }

  dispose(): void {
    this.stop();
  }
}
