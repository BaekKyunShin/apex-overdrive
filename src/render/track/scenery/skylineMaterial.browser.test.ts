import { describe, expect, it } from 'vitest';
import { FloatType, HemisphereLight, PerspectiveCamera, Scene, WebGLRenderer, WebGLRenderTarget } from 'three';
import { GLOBAL_UNIFORMS } from '../../core/materialPatch';
import { buildingInstances } from './buildingMaterial';
import { BUILDING_STYLE, type BuildingSpot } from './cityPlan';
import { aviationLights, buildAviationLights, createSkylineMaterial } from './skylineMaterial';

const W = 64;
const H = 64;

describe('먼 스카이라인 재질', () => {
  it('오류 없이 컴파일되고, 밤(창 불빛 1)이 낮(0)보다 밝으며 같은 프로그램을 쓴다(재컴파일 없음)', () => {
    const r = new WebGLRenderer({ canvas: document.createElement('canvas'), antialias: false });
    const errors: string[] = [];
    r.debug.onShaderError = (gl, program, vs, fs) => errors.push(`${gl.getShaderInfoLog(vs) ?? ''}${gl.getShaderInfoLog(fs) ?? ''}${gl.getProgramInfoLog(program) ?? ''}`);
    const spots: BuildingSpot[] = [0, 1, 2].map((k) => ({ x: (k - 1) * 70, z: -600, y: 0, yaw: 0, w: 50, d: 40, h: 160, style: k === 0 ? BUILDING_STYLE.glass : BUILDING_STYLE.office, seed: 0.2 + k * 0.3, tint: [0.4, 0.4, 0.42], floorH: 3.8 }));
    const mat = createSkylineMaterial();
    const mesh = buildingInstances(spots, mat, false);
    const av = buildAviationLights(aviationLights(spots));
    const scene = new Scene();
    scene.add(mesh, av.points, new HemisphereLight(0x8090a0, 0x202020, 0.3));
    const cam = new PerspectiveCamera(40, W / H, 1, 5000);
    cam.position.set(0, 60, 0);
    cam.lookAt(0, 80, -600);
    cam.updateMatrixWorld();
    const sum = (night: number): number => {
      GLOBAL_UNIFORMS.uWindowLights.value = night;
      const t = new WebGLRenderTarget(W, H, { type: FloatType });
      r.setRenderTarget(t);
      r.render(scene, cam);
      r.setRenderTarget(null);
      const px = new Float32Array(W * H * 4);
      r.readRenderTargetPixels(t, 0, 0, W, H, px);
      t.dispose();
      let s = 0;
      for (let i = 0; i < px.length; i += 4) s += px[i]! + px[i + 1]! + px[i + 2]!;
      return s;
    };
    const day = sum(0);
    const programs = r.info.programs?.length ?? 0;
    const night = sum(1);
    GLOBAL_UNIFORMS.uWindowLights.value = 0;
    expect(errors).toEqual([]);
    expect(night).toBeGreaterThan(day * 1.5);
    expect(r.info.programs?.length ?? 0).toBe(programs);
    mat.dispose();
    av.dispose();
    r.dispose();
  });
});
