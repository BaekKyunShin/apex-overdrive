import { describe, expect, it } from 'vitest';
import { BoxGeometry, Mesh, MeshPhysicalMaterial, PerspectiveCamera, Scene, WebGLRenderer } from 'three';

describe('WebGL 환경', () => {
  it('WebGL2 렌더러를 만들고 물리 재질 셰이더를 컴파일한다', () => {
    const canvas = document.createElement('canvas');
    const renderer = new WebGLRenderer({ canvas });
    expect(renderer.capabilities.isWebGL2).toBe(true);
    const scene = new Scene();
    scene.add(new Mesh(new BoxGeometry(), new MeshPhysicalMaterial({ clearcoat: 1 })));
    const camera = new PerspectiveCamera();
    renderer.compile(scene, camera);
    renderer.render(scene, camera);
    expect(renderer.info.programs?.length ?? 0).toBeGreaterThan(0);
    renderer.dispose();
  });
});
