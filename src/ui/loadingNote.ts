import './kit/tokens.css';
import './loadingNote.css';

/**
 * 장면 가림막 위 가운데 안내 한 줄(예: 품질을 바꿔 다시 불러오는 중): 가림막만 보이는 동안 멈춘 것처럼 보이지 않게.
 * UI 루트에 붙어 가림막(sceneVeil) 위에 선다.
 */
export class LoadingNote {
  private readonly el: HTMLParagraphElement;

  constructor(root: HTMLElement, text: string) {
    this.el = document.createElement('p');
    this.el.className = 'loading-note';
    this.el.setAttribute('role', 'status');
    this.el.textContent = text;
    root.append(this.el);
  }

  remove(): void {
    this.el.remove();
  }
}
