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

  it('톤매핑 결과는 0~255 안에서 어둡지도 하얗게 날아가지도 않는다', () => {
    const { px } = renderPixels({});
    let sum = 0;
    for (let i = 0; i < px.length; i += 4) sum += px[i]! + px[i + 1]! + px[i + 2]!;
    const mean = sum / (SIZE * SIZE * 3);
    expect(mean).toBeGreaterThan(25);
    expect(mean).toBeLessThan(230);
  });
});
