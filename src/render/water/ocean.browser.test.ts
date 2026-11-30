import { afterAll, describe, expect, it } from 'vitest';
import {
  BackSide,
  Color,
  DirectionalLight,
  FloatType,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  PMREMGenerator,
  Scene,
  SphereGeometry,
  WebGLRenderer,
  WebGLRenderTarget,
} from 'three';
import { resolveConditions } from '../../data/conditions';
import { GLOBAL_UNIFORMS } from '../core/materialPatch';
import { QUALITY_LEVELS } from '../core/quality';
import { SKY_REFLECTION } from '../env/skyReflection';
import { buildOcean } from './ocean';

const W = 96;
const H = 64;
/** 해안선 z = 0(바다는 z < 0), x −2000~2000. */
const EDGE: [number, number][] = [];
for (let x = -2000; x <= 2000; x += 10) EDGE.push([x, 0]);

const renderer = new WebGLRenderer({ canvas: document.createElement('canvas'), antialias: false });
const errors: string[] = [];
renderer.debug.onShaderError = (gl, program, vs, fs) => {
  errors.push(`${gl.getShaderInfoLog(vs) ?? ''}${gl.getShaderInfoLog(fs) ?? ''}${gl.getProgramInfoLog(program) ?? ''}`);
};

/** 하늘 반사맵: 위는 밝은 하늘색, 아래는 어두운 구(장면의 하늘 사진 대신). */
function skyReflection(): () => void {
  const scene = new Scene();
  const sky = new Mesh(new SphereGeometry(100, 32, 16), new MeshBasicMaterial({ color: new Color(0.45, 0.62, 0.9), side: BackSide }));
  scene.add(sky);
  const pmrem = new PMREMGenerator(renderer);
  const target = pmrem.fromScene(scene, 0, 0.1, 500, { size: 256 });
  pmrem.dispose();
  SKY_REFLECTION.texture = target.texture;
  SKY_REFLECTION.intensity = 1;
  return () => {
    target.dispose();
    sky.geometry.dispose();
    (sky.material as MeshBasicMaterial).dispose();
    SKY_REFLECTION.texture = null;
  };
}
const releaseSky = skyReflection();
afterAll(() => releaseSky());

function scene(quality: (typeof QUALITY_LEVELS)[number]) {
  const s = new Scene();
  const ocean = buildOcean({ seaEdge: EDGE, level: -1.2, quality });
  ocean.applyConditions(resolveConditions('day', 'clear'));
  s.add(ocean.mesh);
  const sun = new DirectionalLight(0xfff4e0, 3);
  sun.position.set(0.3, 0.8, -0.5);
  s.add(sun, new HemisphereLight(0x9fc0ff, 0x404040, 0.6));
  return { s, ocean };
}

/** 장면을 선형 실수 버퍼로 그려 픽셀을 읽는다(RGBA, 아래 행부터). 빈 곳은 알파 0. */
function render(s: Scene, camera: PerspectiveCamera): Float32Array {
  const target = new WebGLRenderTarget(W, H, { type: FloatType });
  renderer.setRenderTarget(target);
  renderer.setClearColor(0x000000, 0);
  renderer.clear();
  renderer.render(s, camera);
  renderer.setRenderTarget(null);
  const out = new Float32Array(W * H * 4);
  renderer.readRenderTargetPixels(target, 0, 0, W, H, out);
  target.dispose();
  return out;
}

/** 바다 쪽(남쪽 z < 0)을 수면 3m 위에서 비스듬히 내려다보는 카메라. */
function seaCamera(): PerspectiveCamera {
  const c = new PerspectiveCamera(60, W / H, 0.2, 9000);
  c.position.set(3, 1.8, 6);
  c.lookAt(3, -1.2, -30);
  c.updateMatrixWorld();
  return c;
}

function mean(px: Float32Array, rows: [number, number]): [number, number, number, number] {
  const s = [0, 0, 0, 0];
  let n = 0;
  for (let y = rows[0]; y < rows[1]; y++) {
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 4;
      if (px[o + 3]! < 0.5) continue;
      for (let k = 0; k < 3; k++) s[k]! += px[o + k]!;
      n++;
    }
  }
  return [s[0]! / Math.max(1, n), s[1]! / Math.max(1, n), s[2]! / Math.max(1, n), n];
}

describe('바다 수면(ocean.ts)', () => {
  it('세 품질 모두 셰이더가 오류 없이 컴파일·렌더된다', () => {
    for (const q of QUALITY_LEVELS) {
      const { s, ocean } = scene(q);
      const px = render(s, seaCamera());
      expect(errors, q).toEqual([]);
      expect(mean(px, [0, H / 2])[3], q).toBeGreaterThan(W * 10);
      ocean.dispose();
    }
  });

  it('맑은 낮: 수면 평균색이 파란·청록 계열이고 검지 않다', () => {
    const { s, ocean } = scene('high');
    GLOBAL_UNIFORMS.uTime.value = 3;
    const [r, g, b] = mean(render(s, seaCamera()), [0, H / 2]);
    ocean.dispose();
    expect(b).toBeGreaterThan(r * 1.5);
    expect(g).toBeGreaterThan(r);
    expect(0.2126 * r + 0.7152 * g + 0.0722 * b).toBeGreaterThan(0.01);
  });

  it('시간이 흐르면 같은 픽셀의 색이 바뀐다(일렁임)', () => {
    const { s, ocean } = scene('high');
    const cam = seaCamera();
    GLOBAL_UNIFORMS.uTime.value = 3;
    const a = render(s, cam);
    GLOBAL_UNIFORMS.uTime.value = 3.5;
    const b = render(s, cam);
    ocean.dispose();
    let changed = 0;
    let water = 0;
    for (let i = 0; i < W * (H / 2); i++) {
      if (a[i * 4 + 3]! < 0.5) continue;
      water++;
      const d = Math.abs(a[i * 4]! - b[i * 4]!) + Math.abs(a[i * 4 + 1]! - b[i * 4 + 1]!) + Math.abs(a[i * 4 + 2]! - b[i * 4 + 2]!);
      if (d > 0.002) changed++;
    }
    expect(water).toBeGreaterThan(W * 10);
    expect(changed / water).toBeGreaterThan(0.5);
  });

  it('해안선 북쪽(육지)에는 물이 그려지지 않는다', () => {
    const { s, ocean } = scene('high');
    // 해안선 위 40m에서 곧장 내려다보기: 화면 위쪽 절반(z > 0)이 육지.
    const cam = new PerspectiveCamera(60, W / H, 0.2, 9000);
    cam.position.set(0, 40, 0);
    cam.up.set(0, 0, -1);
    cam.lookAt(0, -1.2, 0);
    cam.updateMatrixWorld();
    const px = render(s, cam);
    ocean.dispose();
    // 카메라 위쪽 = −z(바다). 화면 아래 행(y 작음) = +z(육지).
    let land = 0;
    let wetLand = 0;
    let sea = 0;
    let wetSea = 0;
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const a = px[(y * W + x) * 4 + 3]!;
        if (y < H / 2 - 4) {
          land++;
          if (a > 0.5) wetLand++;
        } else if (y > H / 2 + 4) {
          sea++;
          if (a > 0.5) wetSea++;
        }
      }
    }
    expect(wetLand / land).toBe(0);
    expect(wetSea / sea).toBe(1);
  });
});
