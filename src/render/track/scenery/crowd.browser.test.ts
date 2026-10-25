import { describe, expect, it } from 'vitest';
import { DirectionalLight, FogExp2, HemisphereLight, PerspectiveCamera, PMREMGenerator, PointLight, Scene, SpotLight, WebGLRenderer } from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { CROWD_HYPE, buildCrowd } from './crowd';

describe('관중 임포스터·깃발 셰이더', () => {
  it('게임과 같은 빛(그림자 해·전조등 2·가로등 4)·반사맵·안개 장면에서 컴파일되고 그려진다', () => {
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 64;
    const renderer = new WebGLRenderer({ canvas });
    renderer.shadowMap.enabled = true;
    const scene = new Scene();
    const pmrem = new PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.fog = new FogExp2(0x8899aa, 0.002);
    const sun = new DirectionalLight(0xffffff, 3);
    sun.castShadow = true;
    scene.add(sun, new HemisphereLight(0xbbccff, 0x443322, 0.5));
    for (let k = 0; k < 2; k++) scene.add(new SpotLight(0xffffff, 1, 140, 0.42, 0.5, 1.6));
    for (let k = 0; k < 4; k++) scene.add(new PointLight(0xffd0a0, 1, 46, 2));
    const spots = Array.from({ length: 300 }, (_, i) => ({ x: (i % 30) * 0.55 - 8, y: Math.floor(i / 30) * 0.44, z: -10 - Math.floor(i / 30) * 0.85, yaw: 0 }));
    const crowd = buildCrowd(spots, 7);
    crowd.mesh.visible = true;
    crowd.flags!.visible = true;
    scene.add(crowd.mesh, crowd.flags!);
    // 결승처럼 모두 일어나 환호(깃발도 솟는다).
    const hype = CROWD_HYPE.value;
    CROWD_HYPE.value = 1;
    const camera = new PerspectiveCamera(50, 1, 0.5, 500);
    camera.position.set(3, 1.5, 8);
    camera.lookAt(0, 2, -12);
    renderer.compile(scene, camera);
    renderer.render(scene, camera);
    CROWD_HYPE.value = hype;
    const gl = renderer.getContext();
    expect(gl.getError()).toBe(gl.NO_ERROR);
    const programs = renderer.info.programs ?? [];
    expect(programs.length).toBeGreaterThan(1);
    // three는 컴파일·링크 오류가 난 프로그램에 diagnostics를 단다.
    for (const p of programs) expect((p as unknown as { diagnostics?: unknown }).diagnostics).toBeUndefined();
    pmrem.dispose();
    renderer.dispose();
  });
});
