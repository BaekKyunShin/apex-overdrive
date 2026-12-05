import './controls.css';
import './challenge.css';
import { h } from './dom';

/** 예시 차이(타워의 앞섬 딱지와 같은 모양으로 보여 준다). */
const SAMPLE_DELTA = '−0.42';

/**
 * 기록 도전 처음 안내 카드(설계 2-2): 반투명한 차가 처음 나오는 판에서 카운트다운 전에 화면 가운데에 뜬다.
 * 네 줄(반투명한 차가 무엇인지 · 새 기록이 되면 · 초록 차이 · 다시 시작 키) + 아래 「Enter 시작」.
 *
 * Enter는 Game이 듣는다(KeyboardInput의 confirm) — 이 판은 키를 가로채지 않는다(일시정지 메뉴의 Enter를 빼앗지 않게).
 * 마우스로 카드를 누르면 onClose를 한 번 부르고 닫힌다. hide()는 onClose 없이 숨기기만 한다.
 */
export class ChallengeIntro {
  private readonly root: HTMLDivElement;
  private readonly retryCap: HTMLElement;
  private onClose: (() => void) | null = null;

  constructor(parent: HTMLElement) {
    this.root = h('div', 'hud-ci hud-panel hud-frost', parent);
    this.root.hidden = true;
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-label', '기록 도전 안내');
    h('p', 'hud-ci__line hud-ci__lead', this.root, '반투명한 차 = 내 최고 기록의 주행');
    // 좁은 창에서 두 줄이 되면 「…새 기록이 되어 / 다음부터…」에서만 끊는다(마디 안에서는 끊지 않는다).
    const body = h('p', 'hud-ci__line hud-ci__body', this.root);
    h('span', 'hud-ci__phrase', body, '더 빨리 들어오면 이번 주행이 새 기록이 되어');
    body.append(' ');
    h('span', 'hud-ci__phrase', body, '다음부터 반투명한 차로 달립니다');
    const delta = h('p', 'hud-ci__line hud-ci__row', this.root);
    delta.append('초록 ');
    h('span', 'hud-delta hud-num is-ahead', delta, SAMPLE_DELTA);
    delta.append(' = 그만큼 앞서는 중');
    const retry = h('p', 'hud-ci__line hud-ci__row', this.root);
    this.retryCap = h('kbd', 'keys__cap', retry);
    h('span', 'hud-ci__label', retry, '언제든 다시 시작');
    const foot = h('div', 'hud-ci__foot', this.root);
    h('kbd', 'keys__cap', foot, 'Enter');
    h('span', 'hud-ci__label', foot, '시작');
    this.root.addEventListener('click', () => {
      const close = this.onClose;
      if (!close) return;
      this.hide();
      close();
    });
  }

  /** retryKey = 다시 시작 키캡 글자(`retryKeyLabel()`: 맥 'delete' · 그 밖 'Backspace'). */
  show(retryKey: string, onClose: () => void): void {
    this.retryCap.textContent = retryKey;
    this.onClose = onClose;
    this.root.hidden = false;
  }

  hide(): void {
    this.onClose = null;
    this.root.hidden = true;
  }
}
