import { h } from './dom';
import type { NotifyKind } from './types';

const DURATION = 1800;
const MAX_QUEUE = 3;

/** 화면 가운데 위 알림 판(정보 = 흰 판, 기록 = 보라, 경고 = 깜박이는 빨강). 겹치면 줄을 세우고, 기다리는 알림이 있으면 지금 것을 빨리 넘긴다. */
export class Banner {
  private readonly root: HTMLDivElement;
  private readonly bg: HTMLElement;
  private readonly text: HTMLSpanElement;
  private readonly queue: { text: string; kind: NotifyKind }[] = [];
  private anims: Animation[] = [];

  constructor(parent: HTMLElement) {
    this.root = h('div', 'hud-banner', parent);
    this.root.hidden = true;
    this.root.setAttribute('role', 'status');
    const bar = h('div', 'hud-banner__bar', this.root);
    this.bg = h('i', 'hud-banner__bg', bar);
    this.text = h('span', 'hud-banner__text hud-wide', bar);
  }

  show(text: string, kind: NotifyKind): void {
    if (this.anims.length === 0) {
      this.play(text, kind);
      return;
    }
    if (this.queue.length >= MAX_QUEUE) this.queue.shift();
    this.queue.push({ text, kind });
    for (const a of this.anims) a.updatePlaybackRate(2);
  }

  private play(text: string, kind: NotifyKind): void {
    this.root.className = `hud-banner is-${kind}`;
    this.root.hidden = false;
    this.text.textContent = text;
    const timing: KeyframeAnimationOptions = { duration: DURATION, fill: 'forwards' };
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const main = this.root.animate(
      [
        { opacity: 0, offset: 0 },
        { opacity: 1, offset: 0.06 },
        { opacity: 1, offset: 0.84 },
        { opacity: 0, offset: 1 },
      ],
      timing,
    );
    this.anims = [main];
    if (!still) {
      // 판이 왼쪽에서 펼쳐지고 글자가 뒤따라 미끄러져 들어온다.
      this.anims.push(
        this.bg.animate(
          [
            { transform: 'scaleX(0)', easing: 'cubic-bezier(.2,.9,.25,1)' },
            { transform: 'scaleX(1)', offset: 0.14 },
            { transform: 'scaleX(1)', offset: 1 },
          ],
          timing,
        ),
        this.text.animate(
          [
            { opacity: 0, transform: 'translateX(-0.8em)', easing: 'cubic-bezier(.2,.9,.25,1)' },
            { opacity: 1, transform: 'translateX(0)', offset: 0.2 },
            { opacity: 1, transform: 'translateX(0.15em)', offset: 0.84 },
            { opacity: 0, transform: 'translateX(0.6em)', offset: 1 },
          ],
          timing,
        ),
      );
      if (kind === 'warning') {
        this.anims.push(
          this.bg.animate([{ opacity: 1 }, { opacity: 0.45 }, { opacity: 1 }], { duration: 360, delay: 260, iterations: 3 }),
        );
      }
    }
    main.onfinish = () => this.next();
  }

  private next(): void {
    this.anims = [];
    const n = this.queue.shift();
    if (n) this.play(n.text, n.kind);
    else this.root.hidden = true;
  }

  dispose(): void {
    this.queue.length = 0;
    for (const a of this.anims) {
      a.onfinish = null;
      a.cancel();
    }
    this.anims = [];
  }
}
