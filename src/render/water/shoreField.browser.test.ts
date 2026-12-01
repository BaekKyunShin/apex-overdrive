import { describe, expect, it } from 'vitest';
import { FloatType, Mesh, OrthographicCamera, PlaneGeometry, Scene, ShaderMaterial, WebGLRenderer, WebGLRenderTarget } from 'three';
import { oceanGrid } from './oceanGrid';
import { SHORE_GLSL, shoreField, shoreUniforms } from './shoreField';

const N = 64;

/** 픽셀 i가 짚는 세계 점(셰이더와 같은 식): 1024칸 줄바꿈을 넘나들도록 x를 넓게 훑는다. */
function point(i: number): [number, number] {
  const fx = i + 0.5;
  return [fx * 61.3 - 1700, -260 - fx * 3.7];
}

describe('해안 거리장·격자 간격 GLSL', () => {
  it('GPU seaShoreDistance·seaShoreZ·seaGridSpacing가 CPU와 같은 값을 낸다', () => {
    const edge: [number, number][] = [];
    for (let x = -1500; x <= 2200; x += 10) edge.push([x, -300 + Math.sin(x / 90) * 60 + (x > 400 ? (x - 400) * 0.3 : 0)]);
    const field = shoreField(edge);
    expect(field.count).toBeGreaterThan(2048);
    const grid = oceanGrid();

    const r = new WebGLRenderer({ canvas: document.createElement('canvas'), antialias: false });
    const errors: string[] = [];
    r.debug.onShaderError = (gl, program, vs, fs) => {
      errors.push(`${gl.getShaderInfoLog(vs) ?? ''}${gl.getShaderInfoLog(fs) ?? ''}${gl.getProgramInfoLog(program) ?? ''}`);
    };
    const target = new WebGLRenderTarget(N, 1, { type: FloatType, depthBuffer: false });
    const mat = new ShaderMaterial({
      uniforms: { ...shoreUniforms(field) },
      vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: /* glsl */ `
precision highp float;
${SHORE_GLSL}
${grid.glsl}
void main() {
  float fx = gl_FragCoord.x;
  vec2 p = vec2(fx * 61.3 - 1700.0, -260.0 - fx * 3.7);
  gl_FragColor = vec4(seaShoreDistance(p), seaShoreZ(p.x), seaGridSpacing(fx * 50.0), 1.0);
}`,
    });
    const scene = new Scene();
    scene.add(new Mesh(new PlaneGeometry(2, 2), mat));
    r.setRenderTarget(target);
    r.render(scene, new OrthographicCamera());
    r.setRenderTarget(null);
    const out = new Float32Array(N * 4);
    r.readRenderTargetPixels(target, 0, 0, N, 1, out);
    expect(errors).toEqual([]);
    for (let i = 0; i < N; i++) {
      const [x, z] = point(i);
      expect(out[i * 4]!, `distance #${i}`).toBeCloseTo(field.distance(x, z), 2);
      expect(out[i * 4 + 1]!, `z #${i}`).toBeCloseTo(field.zAt(x), 2);
      expect(out[i * 4 + 2]! / grid.spacingAt((i + 0.5) * 50)).toBeCloseTo(1, 4);
    }
    target.dispose();
    mat.dispose();
    r.dispose();
  });
});
