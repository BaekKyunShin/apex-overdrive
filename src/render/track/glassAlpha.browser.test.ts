import { describe, expect, it } from 'vitest';
import { FloatType, Mesh, OrthographicCamera, PlaneGeometry, Scene, ShaderMaterial, WebGLRenderer, WebGLRenderTarget } from 'three';
import { createGlassMaterial } from './trackMaterials';

describe('해안 유리 난간', () => {
  it('뒤에 그려진 수면·노면의 반사 표시 알파(음수)를 바꾸지 않는다(색만 섞는다)', () => {
    const r = new WebGLRenderer({ canvas: document.createElement('canvas'), antialias: false });
    const target = new WebGLRenderTarget(4, 4, { type: FloatType });
    const scene = new Scene();
    // 수면 대역: 알파 −1.9(수면 반사 표시), 불투명.
    const water = new Mesh(
      new PlaneGeometry(2, 2),
      new ShaderMaterial({
        vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.5, 1.0); }',
        fragmentShader: 'void main() { gl_FragColor = vec4(0.1, 0.2, 0.3, -1.9); }',
      }),
    );
    const glass = new Mesh(new PlaneGeometry(4, 4), createGlassMaterial());
    glass.position.z = 0.5;
    glass.renderOrder = 1;
    scene.add(water, glass);
    const cam = new OrthographicCamera(-1, 1, 1, -1, 0.1, 10);
    cam.position.z = 2;
    r.setRenderTarget(target);
    r.render(scene, cam);
    r.setRenderTarget(null);
    const px = new Float32Array(16 * 4);
    r.readRenderTargetPixels(target, 0, 0, 4, 4, px);
    expect(px[3]).toBeCloseTo(-1.9, 3);
    // 색은 유리와 섞였다.
    expect(px[0]).not.toBeCloseTo(0.1, 3);
    target.dispose();
    r.dispose();
  });
});
