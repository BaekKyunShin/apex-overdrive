import './sceneVeil.css';

/**
 * 장면 가림막: 캔버스 바로 위(UI 아래)에 페이지 배경색 판을 세워 3D 장면만 가린다. 로고·메뉴는 그 위에 그대로 보인다.
 * 첫 화면 열기(src/app/firstReveal.ts)가 프레임마다 세기를 준다.
 */
export class SceneVeil {
  private readonly el: HTMLDivElement;

  constructor(canvas: HTMLCanvasElement) {
    this.el = document.createElement('div');
    this.el.className = 'scene-veil';
    this.el.setAttribute('aria-hidden', 'true');
    canvas.after(this.el);
  }

  /** 가림 정도(1 = 완전히 가림, 0 = 다 보임). */
  set(veil: number): void {
    this.el.style.opacity = String(veil);
  }

  remove(): void {
    this.el.remove();
  }
}
