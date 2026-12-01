import { BoxGeometry, Color, InstancedMesh, Matrix4, MeshStandardMaterial, PerspectiveCamera, DirectionalLight, Scene, WebGLRenderer, AmbientLight, type Mesh } from 'three';
import { describe, expect, it } from 'vitest';
import { splitScenery } from './tiles';

const SIZE = 96;

/** 3km 범위에 흩어진 상자 5000개(삼각형 6만). */
function field(): InstancedMesh {
  const n = 5000;
  const mesh = new InstancedMesh(new BoxGeometry(6, 12, 6), new MeshStandardMaterial({ color: 0x8899aa }), n);
  for (let i = 0; i < n; i++) {
    const x = ((i * 37) % 3000) - 1500;
    const z = ((i * 91) % 3000) - 1500;
    mesh.setMatrixAt(i, new Matrix4().makeTranslation(x, 6, z));
    mesh.setColorAt(i, new Color().setHSL((i % 17) / 17, 0.5, 0.5));
  }
  mesh.computeBoundingSphere();
  return mesh;
}

function render(parts: readonly Mesh[]): { px: Uint8Array; triangles: number; calls: number } {
  const canvas = document.createElement('canvas');
  const renderer = new WebGLRenderer({ canvas, antialias: false, preserveDrawingBuffer: true });
  renderer.setSize(SIZE, SIZE, false);
  const scene = new Scene();
  scene.background = new Color(0x223344);
  const sun = new DirectionalLight(0xffffff, 2);
  sun.position.set(1, 2, 1);
  scene.add(sun, new AmbientLight(0xffffff, 0.4), ...parts);
  // 도시 한쪽 끝에서 바깥쪽 아래를 본다: 범위 대부분이 화면 뒤다.
  const camera = new PerspectiveCamera(60, 1, 0.5, 9000);
  camera.position.set(-1400, 40, -1400);
  camera.lookAt(-1500, 0, -1600);
  renderer.render(scene, camera);
  const gl = renderer.getContext();
  const px = new Uint8Array(SIZE * SIZE * 4);
  gl.readPixels(0, 0, SIZE, SIZE, gl.RGBA, gl.UNSIGNED_BYTE, px);
  const out = { px, triangles: renderer.info.render.triangles, calls: renderer.info.render.calls };
  renderer.dispose();
  return out;
}

describe('splitScenery(실제 GPU)', () => {
  it('나눠 그려도 화면이 같고, 화면 밖 칸은 그리지 않는다', () => {
    const merged = render([field()]);
    const tiles = splitScenery(field(), { minTriangles: 50_000, divisions: 3, minSize: 500 });
    expect(tiles.length).toBeGreaterThan(1);
    const split = render(tiles);
    let diff = 0;
    for (let i = 0; i < merged.px.length; i++) diff = Math.max(diff, Math.abs(merged.px[i]! - split.px[i]!));
    expect(diff).toBe(0);
    expect(split.triangles).toBeLessThan(merged.triangles / 2);
  });
});
