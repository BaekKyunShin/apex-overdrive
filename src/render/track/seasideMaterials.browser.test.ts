import { BufferGeometry, DirectionalLight, Float32BufferAttribute, HemisphereLight, Mesh, PerspectiveCamera, PMREMGenerator, Scene, WebGLRenderer } from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { describe, expect, it } from 'vitest';
import { whenSignsReady } from './signage';
import { createGlassMaterial, createRailMaterial, createWallMaterial } from './trackMaterials';

const SIZE = 32;

/** 카메라 앞 정면 판 하나(벽 안쪽 면처럼 uv v 0~1, u 0.2~0.8 = 광고판 한 장 가운데). board = aBoard 값. */
function panel(board?: number): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  g.setAttribute('normal', new Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
  g.setAttribute('uv', new Float32BufferAttribute([0.2, 0.05, 0.8, 0.05, 0.8, 0.95, 0.2, 0.95], 2));
  if (board !== undefined) g.setAttribute('aBoard', new Float32BufferAttribute([board, board, board, board], 1));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  return g;
}

function setup(): { renderer: WebGLRenderer; scene: Scene; camera: PerspectiveCamera } {
  const canvas = document.createElement('canvas');
  canvas.width = SIZE;
  canvas.height = SIZE;
  const renderer = new WebGLRenderer({ canvas, preserveDrawingBuffer: true });
  const scene = new Scene();
  scene.environment = new PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
  scene.add(new DirectionalLight(0xffffff, 2), new HemisphereLight(0xbbccff, 0x443322, 0.6));
  const camera = new PerspectiveCamera(40, 1, 0.1, 10);
  camera.position.set(0, 0, 2.2);
  return { renderer, scene, camera };
}

function pixels(renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera): Uint8Array {
  renderer.render(scene, camera);
  const gl = renderer.getContext();
  const px = new Uint8Array(SIZE * SIZE * 4);
  gl.readPixels(0, 0, SIZE, SIZE, gl.RGBA, gl.UNSIGNED_BYTE, px);
  return px;
}

const diff = (a: Uint8Array, b: Uint8Array): number => a.reduce((m, v, i) => Math.max(m, Math.abs(v - b[i]!)), 0);

describe('해안 방호벽·유리 난간 재질', () => {
  it('벽: aBoard 1이면 광고판, 0이면 맨 콘크리트(같은 셰이더, 오류 없음)', async () => {
    const { renderer, scene, camera } = setup();
    const wall = createWallMaterial();
    // 광고판 아틀라스는 글꼴·자사 로고 그림이 오면 다시 그린다: 이 판이 자사 칸이어도(판 고르기 해시는 GPU마다 다르다) 그림이 있게 기다린다.
    await new Promise<void>((done) => whenSignsReady(done));
    await new Promise((done) => setTimeout(done, 0));
    const mesh = new Mesh(panel(1), wall);
    scene.add(mesh);
    const withBoard = pixels(renderer, scene, camera);
    mesh.geometry = panel(0);
    const plain = pixels(renderer, scene, camera);
    expect(diff(withBoard, plain)).toBeGreaterThan(30);
    const gl = renderer.getContext();
    expect(gl.getError()).toBe(gl.NO_ERROR);
    for (const p of renderer.info.programs ?? []) expect((p as unknown as { diagnostics?: unknown }).diagnostics).toBeUndefined();
    renderer.dispose();
  });

  it('유리: 투명(뒤가 비친다)하고 깊이를 쓰지 않으며 AO 이중 그리기에서 빠진다, 틀은 불투명 금속', () => {
    const { renderer, scene, camera } = setup();
    const back = new Mesh(panel(1), createWallMaterial());
    back.position.z = -0.5;
    scene.add(back);
    const behind = pixels(renderer, scene, camera);
    const glass = new Mesh(panel(), createGlassMaterial());
    glass.position.z = 0.3;
    scene.add(glass);
    const through = pixels(renderer, scene, camera);
    const g = glass.material;
    expect(g.transparent).toBe(true);
    expect(g.depthWrite).toBe(false);
    expect(g.opacity).toBeLessThan(0.35);
    // 정면에서는 뒤가 거의 그대로 비친다(살짝 푸르스름한 반사만 더해진다).
    expect(diff(behind, through)).toBeGreaterThan(0);
    expect(diff(behind, through)).toBeLessThan(110);
    const rail = createRailMaterial();
    expect(rail.transparent).toBe(false);
    expect(rail.metalness).toBeGreaterThan(0.5);
    const gl = renderer.getContext();
    expect(gl.getError()).toBe(gl.NO_ERROR);
    for (const p of renderer.info.programs ?? []) expect((p as unknown as { diagnostics?: unknown }).diagnostics).toBeUndefined();
    renderer.dispose();
  });
});
