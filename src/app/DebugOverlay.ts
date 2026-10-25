import type { WebGLRenderer } from 'three';

/** F3 해상도 줄에 보일 값: 렌더러 픽셀 비율·실제 그리는 크기·MSAA·해상도 자동 조절 단계. */
export interface ResolutionInfo {
  pixelRatio: number;
  msaa: number;
  /** 실제 그리는 픽셀(캔버스) 크기. */
  width: number;
  height: number;
  /** 지금 단계(0 = 원래 화질)와 단계 수. */
  level: number;
  levels: number;
  /** 자동 조절이 켜져 있는지(꺼지면 맨 위 단계 고정). */
  auto: boolean;
  /** 한 단계 올려 보고 지켜보는 중. */
  testing: boolean;
}

/** 예: `RES 1.25x 2000x1125 MSAA2 AUTO 3/5`(단계 지금/맨 아래, 꺼지면 FIXED, 올려 보는 중이면 TRY). */
export function formatResolution(r: ResolutionInfo): string {
  const head = `RES ${r.pixelRatio.toFixed(2)}x ${r.width}x${r.height} MSAA${r.msaa}`;
  if (r.levels <= 1) return head;
  if (!r.auto) return `${head} FIXED`;
  return `${head} AUTO ${r.level}/${r.levels - 1}${r.testing ? ' TRY' : ''}`;
}

/** F3 또는 ?debug=1로 켜는 개발용 성능 표시. */
export class DebugOverlay {
  private readonly el: HTMLDivElement;
  private frames = 0;
  private elapsed = 0;
  private worstFrame = 0;
  private visible: boolean;
  private extra = '';
  private resolution = '';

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

  /** 해상도 줄(보일 때만 글자를 만든다). */
  setResolution(r: ResolutionInfo): void {
    if (this.visible) this.resolution = formatResolution(r);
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
      (this.resolution ? `${this.resolution}\n` : '') +
      `draw ${info.render.calls}  tris ${(info.render.triangles / 1000).toFixed(0)}k\n` +
      `geo ${info.memory.geometries}  tex ${info.memory.textures}` +
      (this.extra ? `\n${this.extra}` : '');
    this.frames = 0;
    this.elapsed = 0;
    this.worstFrame = 0;
  }
}
