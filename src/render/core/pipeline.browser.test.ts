import { BoxGeometry, Color, Mesh, MeshBasicMaterial, PerspectiveCamera, Scene } from 'three';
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

  it('톤매핑 결과는 0~255 안에서 어둡지도 하얗게 날아가지도 않는다', () => {
    const { px } = renderPixels({});
    let sum = 0;
    for (let i = 0; i < px.length; i += 4) sum += px[i]! + px[i + 1]! + px[i + 2]!;
    const mean = sum / (SIZE * SIZE * 3);
    expect(mean).toBeGreaterThan(25);
    expect(mean).toBeLessThan(230);
  });
});
