import type { WebGLRenderer } from 'three';

/** F3 또는 ?debug=1로 켜는 개발용 성능 표시. */
export class DebugOverlay {
  private readonly el: HTMLDivElement;
  private frames = 0;
  private elapsed = 0;
  private worstFrame = 0;
  private visible: boolean;
  private extra = '';

  constructor(parent: HTMLElement, visible: boolean) {
    this.visible = visible;
    this.el = document.createElement('div');
    this.el.style.cssText =
      'position:absolute;left:8px;top:8px;padding:6px 8px;font:12px/1.4 ui-monospace,monospace;' +
      'background:rgba(0,0,0,.6);color:#9effa8;white-space:pre;pointer-events:none;z-index:99;border-radius:4px';
    this.el.hidden = !visible;
    parent.appendChild(this.el);
    window.addEventListener('keydown', (e) => {
      if (e.code === 'F3') {
        e.preventDefault();
        this.visible = !this.visible;
        this.el.hidden = !this.visible;
      }
    });
  }

  setExtra(text: string): void {
    this.extra = text;
  }

  update(dt: number, renderer: WebGLRenderer): void {
    this.frames++;
    this.elapsed += dt;
    this.worstFrame = Math.max(this.worstFrame, dt);
    if (this.elapsed < 0.5 || !this.visible) return;
    const fps = this.frames / this.elapsed;
    const info = renderer.info;
    this.el.textContent =
      `FPS ${fps.toFixed(0)}  worst ${(this.worstFrame * 1000).toFixed(1)}ms\n` +
      `draw ${info.render.calls}  tris ${(info.render.triangles / 1000).toFixed(0)}k\n` +
      `geo ${info.memory.geometries}  tex ${info.memory.textures}` +
      (this.extra ? `\n${this.extra}` : '');
    this.frames = 0;
    this.elapsed = 0;
    this.worstFrame = 0;
  }
}
