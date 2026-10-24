import {
  BufferAttribute,
  BufferGeometry,
  CubeUVReflectionMapping,
  HalfFloatType,
  LinearFilter,
  LinearSRGBColorSpace,
  Mesh,
  NoBlending,
  OrthographicCamera,
  RGBAFormat,
  ShaderMaterial,
  WebGLRenderTarget,
  type Texture,
  type WebGLRenderer,
} from 'three';

/** three PMREMGenerator와 같은 배치 상수(cube_uv_reflection_fragment가 이 배치를 읽는다). */
const LOD_MIN = 4;
const EXTRA_LODS = 6;

/**
 * three cube_uv_reflection_fragment의 roughnessToMip 역함수: cubeUV 단(mip 값)이 맡는 거칠기.
 * mip 4 이상은 −2·log2(1.16·r), 그 아래는 같은 꼭짓점을 잇는 구간 선형.
 */
export function mipRoughness(mip: number): number {
  if (mip >= LOD_MIN) return Math.pow(2, -mip / 2) / 1.16;
  const pts: readonly [number, number][] = [
    [4, 0.21],
    [3, 0.305],
    [2, 0.4],
    [-1, 0.8],
    [-2, 1],
  ];
  for (let k = 0; k < pts.length - 1; k++) {
    const [m0, r0] = pts[k]!;
    const [m1, r1] = pts[k + 1]!;
    if (mip <= m0 && mip >= m1) return r0 + ((r1 - r0) * (m0 - mip)) / (m0 - m1);
  }
  return 1;
}

/** cubeUV 한 단의 크기·자리(three PMREMGenerator._createPlanes·_applyGGXFilter와 같은 계산). */
export interface CubeUVLevel {
  /** 면 한 변(px). */
  size: number;
  /** 아틀라스 안 뷰포트(px). */
  x: number;
  y: number;
  /** 이 단의 GGX 거칠기(0이면 그대로 복사). */
  roughness: number;
}

export function cubeUVLayout(cubeSize: number): { width: number; height: number; levels: CubeUVLevel[] } {
  const lodMax = Math.floor(Math.log2(cubeSize));
  const size = Math.pow(2, lodMax);
  const total = lodMax - LOD_MIN + 1 + EXTRA_LODS;
  const levels: CubeUVLevel[] = [];
  let lod = lodMax;
  for (let i = 0; i < total; i++) {
    const s = Math.pow(2, lod);
    const extra = i > lodMax - LOD_MIN ? i - lodMax + LOD_MIN : 0;
    const mip = i <= lodMax - LOD_MIN ? lodMax - i : LOD_MIN - extra;
    levels.push({ size: s, x: 3 * s * extra, y: 4 * (size - s), roughness: i === 0 ? 0 : mipRoughness(mip) });
    if (lod > LOD_MIN) lod--;
  }
  return { width: 3 * Math.max(size, 16 * 7), height: 4 * size, levels };
}

/** 모든 단의 면 사각형을 한 지오메트리로(한 번 그리기로 아틀라스 전체를 채운다). */
function buildPlanes(width: number, height: number, levels: readonly CubeUVLevel[]): BufferGeometry {
  const verts = levels.length * 6 * 6;
  const position = new Float32Array(verts * 3);
  const direction = new Float32Array(verts * 3);
  const rough = new Float32Array(verts);
  let v = 0;
  for (const lv of levels) {
    // 면 경계를 한 텍셀씩 넘겨 cubeUV 테두리에 이웃 면 방향을 굽는다(three와 같다).
    const texel = 1 / (lv.size - 2);
    const min = -texel;
    const max = 1 + texel;
    const uv1 = [min, min, max, min, max, max, min, min, max, max, min, max];
    const vw = 3 * lv.size;
    const vh = 2 * lv.size;
    for (let face = 0; face < 6; face++) {
      const fx = ((face % 3) * 2) / 3 - 1;
      const fy = face > 2 ? 0 : -1;
      const quad = [fx, fy, fx + 2 / 3, fy, fx + 2 / 3, fy + 1, fx, fy, fx + 2 / 3, fy + 1, fx, fy + 1];
      for (let k = 0; k < 6; k++) {
        const nx = quad[k * 2]!;
        const ny = quad[k * 2 + 1]!;
        position[v * 3] = ((lv.x + ((nx + 1) / 2) * vw) / width) * 2 - 1;
        position[v * 3 + 1] = ((lv.y + ((ny + 1) / 2) * vh) / height) * 2 - 1;
        position[v * 3 + 2] = 0;
        const u = uv1[k * 2]! * 2 - 1;
        const w = uv1[k * 2 + 1]! * 2 - 1;
        // RH 좌표계, PMREM 면 순서(+x, +y, +z, −x, −y, −z)
        const d =
          face === 0 ? [1, w, u] : face === 1 ? [-u, 1, -w] : face === 2 ? [-u, w, 1] : face === 3 ? [-1, w, -u] : face === 4 ? [-u, -1, w] : [u, w, -1];
        direction.set(d, v * 3);
        rough[v] = lv.roughness;
        v++;
      }
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(position, 3));
  g.setAttribute('outputDirection', new BufferAttribute(direction, 3));
  g.setAttribute('roughness', new BufferAttribute(rough, 1));
  return g;
}

const vertexShader = /* glsl */ `
attribute vec3 outputDirection;
attribute float roughness;
varying vec3 vDir;
varying float vRough;
void main() {
  vDir = outputDirection;
  vRough = roughness;
  gl_Position = vec4(position, 1.0);
}
`;

/**
 * 거르기 중요 표본(Karis 2013): GGX 분포로 표본 방향을 고르고, 표본이 덮는 입체각에 맞는 원본 밉 단을 읽어
 * 적은 표본으로도 계단·잡음 없이 흐리게 한다. 표본 순서가 고정(Hammersley)이라 프레임마다 흔들리지 않는다.
 */
const fragmentShader = /* glsl */ `
precision highp float;
precision highp int;
uniform samplerCube envMap;
uniform float texelSolidAngle;
varying vec3 vDir;
varying float vRough;
#define PI 3.14159265359

float radicalInverse(uint bits) {
  bits = (bits << 16u) | (bits >> 16u);
  bits = ((bits & 0x55555555u) << 1u) | ((bits & 0xAAAAAAAAu) >> 1u);
  bits = ((bits & 0x33333333u) << 2u) | ((bits & 0xCCCCCCCCu) >> 2u);
  bits = ((bits & 0x0F0F0F0Fu) << 4u) | ((bits & 0xF0F0F0F0u) >> 4u);
  bits = ((bits & 0x00FF00FFu) << 8u) | ((bits & 0xFF00FF00u) >> 8u);
  return float(bits) * 2.3283064365386963e-10;
}

void main() {
  vec3 N = normalize(vDir);
  if (vRough < 0.001) {
    gl_FragColor = vec4(textureLod(envMap, N, 0.0).rgb, 1.0);
    return;
  }
  float a = vRough * vRough;
  float a2 = a * a;
  vec3 up = abs(N.z) < 0.999 ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0);
  vec3 T = normalize(cross(up, N));
  vec3 B = cross(N, T);
  vec3 sum = vec3(0.0);
  float weight = 0.0;
  for (uint i = 0u; i < uint(SAMPLES); i++) {
    float xi0 = float(i) / float(SAMPLES);
    float xi1 = radicalInverse(i);
    float phi = 2.0 * PI * xi0;
    float cosT = sqrt((1.0 - xi1) / (1.0 + (a2 - 1.0) * xi1));
    float sinT = sqrt(max(0.0, 1.0 - cosT * cosT));
    vec3 H = T * (sinT * cos(phi)) + B * (sinT * sin(phi)) + N * cosT;
    vec3 L = 2.0 * dot(N, H) * H - N;
    float NoL = dot(N, L);
    if (NoL > 0.0) {
      float d = cosT * cosT * (a2 - 1.0) + 1.0;
      float D = a2 / (PI * d * d);
      // V = N 가정: pdf = D·NoH / (4·VoH) = D / 4
      float pdf = D * 0.25 + 1e-6;
      float sampleSolidAngle = 1.0 / (float(SAMPLES) * pdf);
      float lod = max(0.5 * log2(sampleSolidAngle / texelSolidAngle) + 1.0, 0.0);
      sum += textureLod(envMap, L, lod).rgb * NoL;
      weight += NoL;
    }
  }
  gl_FragColor = vec4(sum / max(weight, 1e-4), 1.0);
}
`;

/**
 * 큐브맵 → three cubeUV(거칠기별 미리 흐린 반사맵) 변환을 한 번 그리기로 한다.
 * PMREMGenerator는 단마다 두 번씩(약 20번) 그리지만, 매 프레임 갱신하는 반사 프로브에는 그 횟수가 아까워
 * 같은 배치에 바로 쓴다. 원본 큐브맵은 밉맵이 있어야 한다(거친 단은 작은 밉을 읽는다).
 */
export class CubeUVFilter {
  /** 재질 envMap으로 쓰는 cubeUV 텍스처를 담은 대상. */
  readonly target: WebGLRenderTarget;
  private readonly mesh: Mesh<BufferGeometry, ShaderMaterial>;
  private readonly camera = new OrthographicCamera();

  constructor(cubeSize: number, samples = 32) {
    const { width, height, levels } = cubeUVLayout(cubeSize);
    this.target = new WebGLRenderTarget(width, height, {
      type: HalfFloatType,
      format: RGBAFormat,
      colorSpace: LinearSRGBColorSpace,
      magFilter: LinearFilter,
      minFilter: LinearFilter,
      generateMipmaps: false,
      depthBuffer: false,
    });
    this.target.texture.mapping = CubeUVReflectionMapping;
    this.target.texture.name = 'ReflectionProbe.cubeUv';
    const material = new ShaderMaterial({
      name: 'ProbeCubeUVFilter',
      defines: { SAMPLES: samples },
      uniforms: {
        envMap: { value: null },
        texelSolidAngle: { value: (4 * Math.PI) / (6 * cubeSize * cubeSize) },
      },
      vertexShader,
      fragmentShader,
      blending: NoBlending,
      depthTest: false,
      depthWrite: false,
    });
    this.mesh = new Mesh(buildPlanes(width, height, levels), material);
    this.mesh.frustumCulled = false;
  }

  get texture(): Texture {
    return this.target.texture;
  }

  /** source(밉맵 있는 큐브 렌더 대상 텍스처)를 거른다. 렌더 대상은 원래대로 돌려 놓는다. */
  render(renderer: WebGLRenderer, source: Texture): void {
    const prev = renderer.getRenderTarget();
    const prevFace = renderer.getActiveCubeFace();
    const prevMip = renderer.getActiveMipmapLevel();
    this.mesh.material.uniforms['envMap']!.value = source;
    renderer.setRenderTarget(this.target);
    renderer.render(this.mesh, this.camera);
    renderer.setRenderTarget(prev, prevFace, prevMip);
  }

  dispose(): void {
    this.target.dispose();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
