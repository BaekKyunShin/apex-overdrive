import { describe, expect, it } from 'vitest';
import { DirectionalLight, FogExp2, HemisphereLight, PerspectiveCamera, PMREMGenerator, Scene, WebGLRenderer } from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { BUILDING_STYLE } from './cityPlan';
import { buildingInstances, createBuildingMaterial } from './buildingMaterial';
import { buildRoomAtlas, ROOM_COUNT } from './interiorAtlas';
import type { MassBlock } from './massing';

function block(style: number, seed: number, x: number, facade?: string): MassBlock {
  const b: MassBlock = {
    x,
    z: -40,
    y: 0,
    yaw: 0,
    w: 24,
    d: 20,
    h: 60,
    style,
    seed,
    tint: [0.5, 0.5, 0.5],
    floorH: 3.6,
    parent: 0,
    base: 0,
    parapetH: 1,
    parapetT: 0.3,
    top: true,
  };
  if (facade) b.facade = facade;
  return b;
}

describe('건물 재질(유리·실내 매핑) 셰이더', () => {
  it('반사맵·안개·조명이 있는 장면에서 컴파일되고 그려진다', () => {
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 64;
    const renderer = new WebGLRenderer({ canvas });
    const scene = new Scene();
    const pmrem = new PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.fog = new FogExp2(0x8899aa, 0.002);
    scene.add(new DirectionalLight(0xffffff, 3), new HemisphereLight(0xbbccff, 0x443322, 0.5));
    const material = createBuildingMaterial();
    const mesh = buildingInstances(
      [block(BUILDING_STYLE.glass, 0.3, -30, 'glass'), block(BUILDING_STYLE.office, 0.6, 0, 'office'), block(BUILDING_STYLE.residential, 0.8, 30, 'brick')],
      material,
    );
    scene.add(mesh);
    const camera = new PerspectiveCamera(60, 1, 0.5, 2000);
    camera.position.set(0, 10, 10);
    camera.lookAt(0, 20, -40);
    renderer.compile(scene, camera);
    renderer.render(scene, camera);
    const gl = renderer.getContext();
    expect(gl.getError()).toBe(gl.NO_ERROR);
    const programs = renderer.info.programs ?? [];
    expect(programs.length).toBeGreaterThan(0);
    // three는 컴파일·링크 오류가 난 프로그램에 diagnostics를 단다.
    for (const p of programs) expect((p as unknown as { diagnostics?: unknown }).diagnostics).toBeUndefined();
    expect(mesh.geometry.getAttribute('aGlass').count).toBe(3);
    pmrem.dispose();
    renderer.dispose();
  });

  it('방 그림 텍스처 배열을 층 수만큼 만든다', async () => {
    const atlas = await buildRoomAtlas(32);
    expect(atlas.texture.image.depth).toBe(ROOM_COUNT);
    expect(atlas.avg).toHaveLength(ROOM_COUNT);
  });
});
