import { Color, PerspectiveCamera, Scene, WebGLRenderer } from 'three';
import { describe, expect, it } from 'vitest';
import { resolveConditions } from '../../data/conditions';
import { SlipstreamFx } from './slipstreamFx';

const SIZE = 160;

/** 추적 카메라처럼 내 차(원점) 뒤 위에서 +Z로 달리는 앞차(12m 앞)를 보며 몇 프레임 그린다. */
function shoot(strength: number, weather: 'clear' | 'rain' = 'clear', frames = 30): { px: Uint8Array; calls: number; triangles: number; glError: number } {
  const canvas = document.createElement('canvas');
  canvas.width = SIZE;
  canvas.height = SIZE;
  const renderer = new WebGLRenderer({ canvas, preserveDrawingBuffer: true });
  renderer.setSize(SIZE, SIZE, false);
  const scene = new Scene();
  scene.background = new Color(0x303844);
  const camera = new PerspectiveCamera(70, 1, 0.2, 500);
  const fx = new SlipstreamFx(scene, 160);
  fx.apply(resolveConditions('day', weather));
  const dt = 1 / 60;
  for (let k = 0; k < frames; k++) {
    const z = k * 50 * dt;
    camera.position.set(0, 1.7, z - 5.6);
    camera.lookAt(0, 1, z + 5);
    camera.updateMatrixWorld();
    fx.update(dt, { x: 0, y: 0, z: z + 12, yaw: 0, halfLength: 2.25 }, { x: 0, y: 0, z }, strength);
    renderer.render(scene, camera);
  }
  const gl = renderer.getContext();
  const px = new Uint8Array(SIZE * SIZE * 4);
  gl.readPixels(0, 0, SIZE, SIZE, gl.RGBA, gl.UNSIGNED_BYTE, px);
  const { calls, triangles } = renderer.info.render;
  const glError = gl.getError();
  fx.dispose();
  renderer.dispose();
  return { px, calls, triangles, glError };
}

function changed(a: Uint8Array, b: Uint8Array, x0 = 0, x1 = SIZE, y0 = 0, y1 = SIZE): number {
  let n = 0;
  for (let y = y0; y < y1; y++)
    for (let x = x0; x < x1; x++) {
      const i = (y * SIZE + x) * 4;
      if (Math.abs(a[i]! - b[i]!) + Math.abs(a[i + 1]! - b[i + 1]!) + Math.abs(a[i + 2]! - b[i + 2]!) > 6) n++;
    }
  return n;
}

describe('SlipstreamFx: 슬립스트림 바람 터널', () => {
  it('슬립스트림이 없으면 그리지 않는다(그리기 0회)', () => {
    const off = shoot(0);
    expect(off.glError).toBe(0);
    expect(off.calls).toBe(0);
  });

  it('앞차 뒤에 붙으면 두 차 사이·둘레로 흐르는 옅은 공기 줄무늬를 그리기 1회로 그린다(삼각형 1천 개 미만)', () => {
    const off = shoot(0);
    const on = shoot(1);
    expect(on.glError).toBe(0);
    expect(on.calls).toBe(1);
    expect(on.triangles).toBeLessThan(1000);
    expect(changed(on.px, off.px)).toBeGreaterThan(60);
    // 가운데(두 차 사이 터널)에 보인다
    const c0 = Math.round(SIZE * 0.25);
    const c1 = Math.round(SIZE * 0.75);
    expect(changed(on.px, off.px, c0, c1, c0, c1)).toBeGreaterThan(20);
  });

  it('은은하게: 줄무늬가 화면을 하얗게 덮지 않는다', () => {
    const off = shoot(0);
    const on = shoot(1);
    let sum = 0;
    let n = 0;
    for (let i = 0; i < on.px.length; i += 4) {
      const d = on.px[i]! - off.px[i]! + on.px[i + 1]! - off.px[i + 1]! + on.px[i + 2]! - off.px[i + 2]!;
      if (d > 6) {
        sum += d / 3;
        n++;
      }
    }
    expect(n).toBeGreaterThan(0);
    expect(sum / n).toBeLessThan(90);
  });

  it('비·눈이 오면 물보라·강수가 대신하므로 그리지 않는다', () => {
    expect(shoot(1, 'rain').calls).toBe(0);
  });

  it('슬립스트림에서 빠지면 잠깐 사이 서서히 사라진다', () => {
    const canvas = document.createElement('canvas');
    const renderer = new WebGLRenderer({ canvas });
    const scene = new Scene();
    const fx = new SlipstreamFx(scene, 160);
    fx.apply(resolveConditions('day', 'clear'));
    const lead = { x: 0, y: 0, z: 12, yaw: 0, halfLength: 2.25 };
    const me = { x: 0, y: 0, z: 0 };
    for (let k = 0; k < 60; k++) fx.update(1 / 60, lead, me, 1);
    expect(fx.visible).toBe(true);
    fx.update(1 / 60, null, me, 0);
    expect(fx.visible).toBe(true);
    for (let k = 0; k < 90; k++) fx.update(1 / 60, null, me, 0);
    expect(fx.visible).toBe(false);
    fx.dispose();
    renderer.dispose();
  });
});
