import { Color, PerspectiveCamera, Scene, WebGLRenderer } from 'three';
import { describe, expect, it } from 'vitest';
import { resolveConditions } from '../../data/conditions';
import { AirStreaks } from './airStreaks';

const SIZE = 160;

/** 카메라를 +Z로 60m/s 속도로 몇 프레임 움직이며 그린 뒤 픽셀과 그리기 횟수를 돌려준다. */
function shoot(strength: number, weather: 'clear' | 'rain' = 'clear'): { px: Uint8Array; calls: number; glError: number } {
  const canvas = document.createElement('canvas');
  canvas.width = SIZE;
  canvas.height = SIZE;
  const renderer = new WebGLRenderer({ canvas, preserveDrawingBuffer: true });
  renderer.setSize(SIZE, SIZE, false);
  const scene = new Scene();
  scene.background = new Color(0x303844);
  const camera = new PerspectiveCamera(80, 1, 0.2, 500);
  const air = new AirStreaks(scene, 400);
  air.apply(resolveConditions('day', weather));
  const dt = 1 / 60;
  for (let k = 0; k < 6; k++) {
    camera.position.set(0, 1.7, k * 60 * dt);
    camera.lookAt(0, 1.7, k * 60 * dt + 10);
    camera.updateMatrixWorld();
    air.update(dt, camera, strength);
    renderer.render(scene, camera);
  }
  const gl = renderer.getContext();
  const px = new Uint8Array(SIZE * SIZE * 4);
  gl.readPixels(0, 0, SIZE, SIZE, gl.RGBA, gl.UNSIGNED_BYTE, px);
  const calls = renderer.info.render.calls;
  const glError = gl.getError();
  air.dispose();
  renderer.dispose();
  return { px, calls, glError };
}

function changed(a: Uint8Array, b: Uint8Array): number {
  let n = 0;
  for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i]! - b[i]!) + Math.abs(a[i + 1]! - b[i + 1]!) + Math.abs(a[i + 2]! - b[i + 2]!) > 6) n++;
  return n;
}

describe('AirStreaks', () => {
  it('세기 0이면 그리지 않는다(그리기 0회, 화면 그대로)', () => {
    const off = shoot(0);
    expect(off.glError).toBe(0);
    expect(off.calls).toBe(0);
  });

  it('고속(세기 1)이면 화면 가장자리에 줄무늬가 보이고, 가운데(차 자리)는 비워 둔다', () => {
    const off = shoot(0);
    const on = shoot(1);
    expect(on.glError).toBe(0);
    expect(on.calls).toBe(1);
    expect(changed(on.px, off.px)).toBeGreaterThan(40);
    // 가운데 사각형(화면 폭 30%)에는 거의 없다
    const c0 = Math.round(SIZE * 0.35);
    const c1 = Math.round(SIZE * 0.65);
    let center = 0;
    for (let y = c0; y < c1; y++)
      for (let x = c0; x < c1; x++) {
        const i = (y * SIZE + x) * 4;
        if (Math.abs(on.px[i]! - off.px[i]!) > 6) center++;
      }
    expect(center).toBeLessThan(10);
  });

  it('비·눈 오는 날에는 강수 입자가 대신하므로 그리지 않는다', () => {
    const rain = shoot(1, 'rain');
    expect(rain.calls).toBe(0);
  });
});
