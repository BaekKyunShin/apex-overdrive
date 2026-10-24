import { BoxGeometry, Color, Group, Mesh, MeshBasicMaterial, PerspectiveCamera, Scene } from 'three';
import { describe, expect, it } from 'vitest';
import { RenderPipeline, type PipelineOptions } from './pipeline';
import { qualitySettings } from './quality';

const SIZE = 128;

interface Shot {
  px: Uint8Array;
  glError: number;
}

/**
 * 두 프레임을 그린다: 1프레임 뒤 카메라와 "차"(카메라 앞에 붙은 상자)를 함께 옆으로 옮긴 뒤 2프레임을 읽는다.
 * 배경은 세로 줄무늬 상자들(옆으로 움직이면 번짐이 잘 보인다).
 */
function twoFrames(opts: PipelineOptions, strength: number, move: number): Shot {
  const canvas = document.createElement('canvas');
  const scene = new Scene();
  scene.background = new Color(0x203040);
  for (let i = 0; i < 14; i++) {
    const m = new Mesh(new BoxGeometry(0.18, 3, 0.4), new MeshBasicMaterial({ color: new Color().setHSL(i / 14, 0.9, 0.55) }));
    m.position.set((i - 6.5) * 0.42, 0.6, -1);
    scene.add(m);
  }
  const camera = new PerspectiveCamera(50, 1, 0.1, 100);
  camera.position.set(0, 0, 5);
  // 흑백 세로 줄무늬 차(옆으로 번지면 바로 티가 난다).
  const car = new Group();
  for (let k = 0; k < 6; k++) {
    const stripe = new Mesh(new BoxGeometry(0.15, 0.5, 0.9), new MeshBasicMaterial({ color: k % 2 ? 0x111111 : 0xffffff }));
    stripe.position.set((k - 2.5) * 0.15, 0.25, 0);
    car.add(stripe);
  }
  scene.add(car);
  const place = (x: number): void => {
    camera.position.x = x;
    camera.updateMatrixWorld();
    car.position.set(x, -0.95, 2.6);
    car.updateMatrixWorld(true);
  };
  const p = new RenderPipeline(canvas, scene, camera, qualitySettings('low'), { preserveDrawingBuffer: true, ...opts });
  p.setSize(SIZE, SIZE);
  p.finish.grain = 0;
  if (p.motionBlur) {
    p.motionBlur.strength = strength;
    p.motionBlur.setBodies([car]);
  }
  place(0);
  p.render(1 / 60);
  place(move);
  p.render(1 / 60);
  const gl = p.renderer.getContext();
  const px = new Uint8Array(SIZE * SIZE * 4);
  gl.readPixels(0, 0, SIZE, SIZE, gl.RGBA, gl.UNSIGNED_BYTE, px);
  const glError = gl.getError();
  p.dispose();
  return { px, glError };
}

/** 사각형(픽셀, 아래 왼쪽 원점) 안 최대 차이. */
function maxDiff(a: Uint8Array, b: Uint8Array, x0 = 0, y0 = 0, x1 = SIZE, y1 = SIZE): number {
  let m = 0;
  for (let y = y0; y < y1; y++)
    for (let x = x0; x < x1; x++)
      for (let c = 0; c < 3; c++) {
        const i = (y * SIZE + x) * 4 + c;
        m = Math.max(m, Math.abs(a[i]! - b[i]!));
      }
  return m;
}

describe('카메라 모션 블러', () => {
  it('세기 0이면 모션 블러 패스가 없는 결과와 같다', () => {
    const on = twoFrames({ motionBlur: true }, 0, 0.3);
    const off = twoFrames({ motionBlur: false }, 0, 0.3);
    expect(on.glError).toBe(0);
    expect(maxDiff(on.px, off.px)).toBeLessThanOrEqual(1);
  });

  it('카메라가 움직이지 않으면 세기를 올려도 화면이 그대로다', () => {
    const still = twoFrames({ motionBlur: true }, 1, 0);
    const off = twoFrames({ motionBlur: false }, 0, 0);
    expect(still.glError).toBe(0);
    expect(maxDiff(still.px, off.px)).toBeLessThanOrEqual(1);
  });

  it('카메라가 움직이면 배경이 번지고, 카메라와 함께 움직인 차는 그대로다', () => {
    const blur = twoFrames({ motionBlur: true }, 1, 0.3);
    const sharp = twoFrames({ motionBlur: true }, 0, 0.3);
    expect(blur.glError).toBe(0);
    // 배경(화면 위쪽 절반): 줄무늬 가장자리가 번진다.
    expect(maxDiff(blur.px, sharp.px, 0, SIZE / 2, SIZE, SIZE)).toBeGreaterThan(20);
    // 차 안쪽(화면 아래 가운데): 거의 그대로.
    expect(maxDiff(blur.px, sharp.px, 52, 8, 76, 30)).toBeLessThanOrEqual(3);
  });
});
