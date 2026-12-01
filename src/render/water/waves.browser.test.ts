import { describe, expect, it } from 'vitest';
import {
  FloatType,
  Mesh,
  OrthographicCamera,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  WebGLRenderer,
  WebGLRenderTarget,
} from 'three';
import { SEA_WAVES, gerstner, shoreFade, wavesGlsl } from './waves';

const N = 16;
const T = 3.3;
const AMP = 1.4;
const SPACING = 1.5;

/** 픽셀 i가 짚는 세계 점(셰이더와 같은 식). */
function point(i: number): [number, number] {
  const fx = i + 0.5;
  return [fx * 13.7 - 50, fx * -7.1 + 20];
}

function renderer(): { r: WebGLRenderer; errors: string[] } {
  const r = new WebGLRenderer({ canvas: document.createElement('canvas'), antialias: false });
  const errors: string[] = [];
  r.debug.onShaderError = (gl, program, vs, fs) => {
    errors.push(`${gl.getShaderInfoLog(vs) ?? ''}${gl.getShaderInfoLog(fs) ?? ''}${gl.getProgramInfoLog(program) ?? ''}`);
  };
  return { r, errors };
}

/** mode 0: 점 이동(dx,dy,dz,페이드), 1: 법선(LOD 없음), 2: 법선(LOD spacing). */
function gpu(r: WebGLRenderer, mode: number): Float32Array {
  const target = new WebGLRenderTarget(N, 1, { type: FloatType, depthBuffer: false });
  const mat = new ShaderMaterial({
    uniforms: { uMode: { value: mode } },
    vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: /* glsl */ `
precision highp float;
uniform int uMode;
${wavesGlsl(SEA_WAVES)}
void main() {
  float fx = gl_FragCoord.x;
  vec2 p = vec2(fx * 13.7 - 50.0, fx * -7.1 + 20.0);
  vec3 n;
  if (uMode == 0) {
    vec3 d = seaDisplace(p, ${T.toFixed(1)}, ${AMP.toFixed(1)}, n);
    gl_FragColor = vec4(d, seaShoreFade(fx * 4.0 - 6.0));
  } else if (uMode == 1) {
    seaDisplace(p, ${T.toFixed(1)}, ${AMP.toFixed(1)}, n);
    gl_FragColor = vec4(n, 1.0);
  } else {
    seaDisplaceLod(p, ${T.toFixed(1)}, ${AMP.toFixed(1)}, ${SPACING.toFixed(1)}, n);
    gl_FragColor = vec4(n, 1.0);
  }
}`,
  });
  const scene = new Scene();
  scene.add(new Mesh(new PlaneGeometry(2, 2), mat));
  r.setRenderTarget(target);
  r.render(scene, new OrthographicCamera());
  r.setRenderTarget(null);
  const out = new Float32Array(N * 4);
  r.readRenderTargetPixels(target, 0, 0, N, 1, out);
  target.dispose();
  mat.dispose();
  return out;
}

describe('거스트너 파 GLSL', () => {
  it('정점 셰이더에서 수면을 변위하는 재질이 오류 없이 컴파일·렌더된다', () => {
    const { r, errors } = renderer();
    const geo = new PlaneGeometry(200, 200, 64, 64).rotateX(-Math.PI / 2);
    const mat = new ShaderMaterial({
      uniforms: { uTime: { value: 1.5 } },
      vertexShader: /* glsl */ `
uniform float uTime;
varying vec3 vN;
${wavesGlsl(SEA_WAVES)}
void main() {
  vec3 w = (modelMatrix * vec4(position, 1.0)).xyz;
  vec3 n;
  vec3 d = seaDisplaceLod(w.xz, uTime, 1.0, 3.0, n) * seaShoreFade(-w.z);
  vN = n;
  gl_Position = projectionMatrix * viewMatrix * vec4(w + d, 1.0);
}`,
      fragmentShader: 'varying vec3 vN; void main() { gl_FragColor = vec4(vN * 0.5 + 0.5, 1.0); }',
    });
    const scene = new Scene();
    scene.add(new Mesh(geo, mat));
    const cam = new PerspectiveCamera(60, 1, 0.1, 1000);
    cam.position.set(0, 4, 30);
    cam.lookAt(0, 0, 0);
    r.compile(scene, cam);
    r.render(scene, cam);
    expect(errors).toEqual([]);
    const programs = r.info.programs ?? [];
    expect(programs.length).toBeGreaterThan(0);
    for (const p of programs) expect((p as unknown as { diagnostics?: unknown }).diagnostics).toBeUndefined();
    r.dispose();
  });

  it('GPU seaDisplace·seaDisplaceLod·seaShoreFade가 CPU gerstner·shoreFade와 같은 값을 낸다', () => {
    const { r, errors } = renderer();
    const disp = gpu(r, 0);
    const norm = gpu(r, 1);
    const normLod = gpu(r, 2);
    expect(errors).toEqual([]);
    for (let i = 0; i < N; i++) {
      const [x, z] = point(i);
      const c = gerstner(x, z, T, SEA_WAVES, AMP);
      const cl = gerstner(x, z, T, SEA_WAVES, AMP, SPACING);
      // float32 위상(수백 rad)의 반올림 오차만큼 허용.
      expect(disp[i * 4]!).toBeCloseTo(c.dx, 3);
      expect(disp[i * 4 + 1]!).toBeCloseTo(c.dy, 3);
      expect(disp[i * 4 + 2]!).toBeCloseTo(c.dz, 3);
      expect(disp[i * 4 + 3]!).toBeCloseTo(shoreFade((i + 0.5) * 4 - 6), 4);
      expect(norm[i * 4]!).toBeCloseTo(c.nx, 3);
      expect(norm[i * 4 + 1]!).toBeCloseTo(c.ny, 3);
      expect(norm[i * 4 + 2]!).toBeCloseTo(c.nz, 3);
      expect(normLod[i * 4]!).toBeCloseTo(cl.nx, 3);
      expect(normLod[i * 4 + 2]!).toBeCloseTo(cl.nz, 3);
    }
    r.dispose();
  });
});
