import { BoxGeometry, Color, Mesh, MeshBasicMaterial, PerspectiveCamera, PlaneGeometry, Scene, ShaderMaterial } from 'three';
import { describe, expect, it } from 'vitest';
import { RenderPipeline, type PipelineOptions } from './pipeline';
import { qualitySettings } from './quality';

const SIZE = 128;

function renderPixels(opts: PipelineOptions, setup?: (p: RenderPipeline) => void): { px: Uint8Array; glError: number } {
  const canvas = document.createElement('canvas');
  const scene = new Scene();
  scene.background = new Color(0x223344);
  for (let i = 0; i < 6; i++) {
    const m = new Mesh(new BoxGeometry(0.6, 0.6, 0.6), new MeshBasicMaterial({ color: new Color().setHSL(i / 6, 0.8, 0.5) }));
    m.position.set((i - 2.5) * 0.9, (i % 2) * 0.8 - 0.4, 0);
    scene.add(m);
  }
  const camera = new PerspectiveCamera(50, 1, 0.1, 100);
  camera.position.z = 5;
  const p = new RenderPipeline(canvas, scene, camera, qualitySettings('low'), { preserveDrawingBuffer: true, ...opts });
  p.setSize(SIZE, SIZE);
  p.finish.grain = 0;
  setup?.(p);
  p.render(1 / 60);
  const gl = p.renderer.getContext();
  const px = new Uint8Array(SIZE * SIZE * 4);
  gl.readPixels(0, 0, SIZE, SIZE, gl.RGBA, gl.UNSIGNED_BYTE, px);
  const glError = gl.getError();
  p.dispose();
  return { px, glError };
}

function maxDiff(a: Uint8Array, b: Uint8Array): number {
  let m = 0;
  for (let i = 0; i < a.length; i++) m = Math.max(m, Math.abs(a[i]! - b[i]!));
  return m;
}

describe('RenderPipeline', () => {
  it('속도 효과 세기가 0이면 효과를 뺀 결과와 같다', () => {
    const withSpeed = renderPixels({});
    const without = renderPixels({ speedEffect: false });
    expect(withSpeed.glError).toBe(0);
    expect(maxDiff(withSpeed.px, without.px)).toBeLessThanOrEqual(1);
  });

  it('속도 효과를 켜면 화면이 바뀐다', () => {
    const base = renderPixels({});
    const fast = renderPixels({}, (p) => {
      p.speed!.strength = 1;
      p.speed!.aberration = 1;
    });
    expect(maxDiff(base.px, fast.px)).toBeGreaterThan(20);
  });

  it('속도 비네트: 가장자리는 더 어둡고 채도가 빠지며, 가운데는 그대로다', () => {
    const base = renderPixels({});
    const fast = renderPixels({}, (p) => {
      p.finish.speedVignette = 1;
      p.finish.speedDesaturate = 1;
    });
    const rgb = (px: Uint8Array, x: number, y: number): number[] => [...px.subarray((y * SIZE + x) * 4, (y * SIZE + x) * 4 + 3)];
    const sum = (c: number[]): number => c[0]! + c[1]! + c[2]!;
    const spread = (c: number[]): number => Math.max(...c) - Math.min(...c);
    const cornerBase = rgb(base.px, 3, 3);
    const cornerFast = rgb(fast.px, 3, 3);
    expect(sum(cornerFast)).toBeLessThan(sum(cornerBase) - 3);
    expect(spread(cornerFast)).toBeLessThan(spread(cornerBase));
    const mid = (px: Uint8Array): number[] => rgb(px, SIZE / 2, SIZE / 2);
    for (let k = 0; k < 3; k++) expect(Math.abs(mid(fast.px)[k]! - mid(base.px)[k]!)).toBeLessThanOrEqual(1);
  });

  it('속도 비네트 세기를 0으로 되돌리면 원래 화면과 같다', () => {
    const base = renderPixels({});
    const back = renderPixels({}, (p) => {
      p.finish.speedVignette = 0;
      p.finish.speedDesaturate = 0;
    });
    expect(maxDiff(base.px, back.px)).toBeLessThanOrEqual(1);
  });

  it('자동 노출: 장면이 기준보다 어두우면 화면이 밝아지고(GPU 안에서), 고정 노출로 되돌리면 원래대로', () => {
    const canvas = document.createElement('canvas');
    const scene = new Scene();
    scene.background = new Color().setRGB(0.05, 0.05, 0.05);
    const camera = new PerspectiveCamera(50, 1, 0.1, 100);
    const p = new RenderPipeline(canvas, scene, camera, qualitySettings('low'), { preserveDrawingBuffer: true });
    p.setSize(SIZE, SIZE);
    p.finish.grain = 0;
    p.finish.vignette = 0;
    const gl = p.renderer.getContext();
    const center = (): number => {
      const px = new Uint8Array(4);
      gl.readPixels(SIZE / 2, SIZE / 2, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      return px[0]!;
    };
    p.setExposure(1);
    p.render(1 / 60);
    const fixed = center();
    // 기준 밝기(log2 = −2)보다 2스톱 어두운 장면(log2 0.05 ≈ −4.3) → 첫 프레임에 바로 최대 +1.5스톱.
    p.setExposure(1, { refLog2: -2, strength: 1, minEv: -1, maxEv: 1.5, tauUp: 0.5, tauDown: 0.3 });
    p.render(1 / 60);
    const read = p.readExposure();
    expect(read.metered).toBeCloseTo(Math.log2(0.05), 1);
    expect(read.exposure).toBeCloseTo(2 ** 1.5, 2);
    expect(center()).toBeGreaterThan(fixed + 20);
    // 고정 노출로 되돌리면 원래 밝기
    p.setExposure(1);
    p.render(1 / 60);
    expect(Math.abs(center() - fixed)).toBeLessThanOrEqual(1);
    p.dispose();
  });

  // 캔버스는 알파 채널을 갖고(three는 항상 alpha: true로 만든다) 페이지 위에 합성된다.
  // 젖은 노면은 반사 표시로 장면 알파에 음수를 적는다(ssrState.ts) — 그 값이 화면까지 내려가면 사파리는 그 픽셀을 투명하게 보고
  // 뒤의 페이지 배경(거의 검정)을 비춘다: 비 오는 날 노면이 통째로 까맣게 보였다.
  for (const level of ['low', 'high'] as const) {
    it(`장면 알파가 음수·1 미만이어도 화면 출력은 완전히 불투명하다(품질 ${level})`, () => {
      const canvas = document.createElement('canvas');
      const scene = new Scene();
      scene.background = new Color(0x223344);
      const alphaWriter = (a: number): ShaderMaterial =>
        new ShaderMaterial({
          vertexShader: 'void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
          fragmentShader: `void main() { gl_FragColor = vec4(0.4, 0.4, 0.4, ${a.toFixed(2)}); }`,
        });
      // 화면 왼쪽 절반: 반사 표시(−0.6), 오른쪽 절반: 1 미만 알파(0.25).
      const left = new Mesh(new PlaneGeometry(2.5, 4), alphaWriter(-0.6));
      left.position.x = -1.25;
      const right = new Mesh(new PlaneGeometry(2.5, 4), alphaWriter(0.25));
      right.position.x = 1.25;
      scene.add(left, right);
      const camera = new PerspectiveCamera(50, 1, 0.1, 100);
      camera.position.z = 3;
      const p = new RenderPipeline(canvas, scene, camera, qualitySettings(level), { preserveDrawingBuffer: true });
      p.setSize(SIZE, SIZE);
      p.render(1 / 60);
      const gl = p.renderer.getContext();
      const px = new Uint8Array(SIZE * SIZE * 4);
      gl.readPixels(0, 0, SIZE, SIZE, gl.RGBA, gl.UNSIGNED_BYTE, px);
      p.dispose();
      let minAlpha = 255;
      for (let i = 3; i < px.length; i += 4) minAlpha = Math.min(minAlpha, px[i]!);
      expect(minAlpha).toBe(255);
    });
  }

  it('톤매핑 결과는 0~255 안에서 어둡지도 하얗게 날아가지도 않는다', () => {
    const { px } = renderPixels({});
    let sum = 0;
    for (let i = 0; i < px.length; i += 4) sum += px[i]! + px[i + 1]! + px[i + 2]!;
    const mean = sum / (SIZE * SIZE * 3);
    expect(mean).toBeGreaterThan(25);
    expect(mean).toBeLessThan(230);
  });
});

describe('해상도 자동 조절 단계', () => {
  function highPipeline(transparent = false): { p: RenderPipeline; canvas: HTMLCanvasElement } {
    const canvas = document.createElement('canvas');
    const scene = new Scene();
    scene.background = new Color(0x223344);
    scene.add(new Mesh(new BoxGeometry(1, 1, 1), new MeshBasicMaterial({ color: 0xff8800 })));
    if (transparent) {
      const glass = new Mesh(new BoxGeometry(2, 2, 0.1), new MeshBasicMaterial({ color: 0x88ccff, transparent: true, opacity: 0.4 }));
      glass.position.z = 1;
      scene.add(glass);
    }
    const camera = new PerspectiveCamera(50, 16 / 9, 0.1, 100);
    camera.position.z = 5;
    const p = new RenderPipeline(canvas, scene, camera, qualitySettings('high'), { preserveDrawingBuffer: true });
    return { p, canvas };
  }

  it('화면 배율로 단계 표를 만들고 맨 위(원래 화질)에서 시작한다', () => {
    const { p, canvas } = highPipeline();
    p.setSize(160, 90, 2);
    expect(p.ladder.map((r) => `${r.pixelRatio}/${r.msaa}`)).toEqual(['1.5/4', '1.5/2', '1.375/2', '1.25/2', '1.125/2', '1/2']);
    expect(p.renderLevel).toBe(0);
    p.render(1 / 60);
    expect([canvas.width, canvas.height]).toEqual([240, 135]);
    expect(p.composer.multisampling).toBe(4);
    p.dispose();
  });

  it('단계를 바꾸면 캔버스·합성기 버퍼·AO가 같은 크기로 바뀌고 MSAA도 따라간다', () => {
    const { p, canvas } = highPipeline();
    p.setSize(160, 90, 2);
    p.render(1 / 60);
    expect(p.setRenderLevel(5)).toBe(true);
    p.render(1 / 60);
    expect([canvas.width, canvas.height]).toEqual([160, 90]);
    expect([p.composer.inputBuffer.width, p.composer.inputBuffer.height]).toEqual([160, 90]);
    expect([p.composer.outputBuffer.width, p.composer.outputBuffer.height]).toEqual([160, 90]);
    expect([p.ao!.width, p.ao!.height]).toEqual([160, 90]);
    expect(p.composer.multisampling).toBe(2);
    expect(p.renderRung).toEqual({ pixelRatio: 1, msaa: 2 });
    // 같은 단계는 아무것도 하지 않는다.
    expect(p.setRenderLevel(5)).toBe(false);
    // 범위 밖은 끝 단계로.
    expect(p.setRenderLevel(99)).toBe(false);
    expect(p.setRenderLevel(-3)).toBe(true);
    expect(p.renderLevel).toBe(0);
    p.render(1 / 60);
    expect([canvas.width, canvas.height]).toEqual([240, 135]);
    expect(p.renderer.getContext().getError()).toBe(0);
    p.dispose();
  });

  it('창 크기가 바뀌어도 고른 단계(픽셀 비율)를 지킨다', () => {
    const { p, canvas } = highPipeline();
    p.setSize(160, 90, 2);
    p.setRenderLevel(3);
    p.setSize(320, 180, 2);
    p.render(1 / 60);
    expect(p.renderLevel).toBe(3);
    expect([canvas.width, canvas.height]).toEqual([400, 225]);
    p.dispose();
  });

  it('AO는 투명 물체를 따로 두 번 더 그리지 않는다(장면에 유리가 있어도)', () => {
    const { p } = highPipeline(true);
    p.setSize(160, 90, 1);
    p.render(1 / 60);
    p.render(1 / 60);
    expect(p.ao!.configuration.transparencyAware).toBe(false);
    p.dispose();
  });

  it('AO 해상도는 품질 표를 따른다(높음도 반 해상도)', () => {
    const { p } = highPipeline();
    expect(p.ao!.configuration.halfRes).toBe(qualitySettings('high').aoHalfRes);
    p.dispose();
  });
});
