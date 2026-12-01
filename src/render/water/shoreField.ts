import { ClampToEdgeWrapping, DataTexture, FloatType, NearestFilter, RGFormat, Vector4 } from 'three';

/**
 * 해안 거리장: 해안선(cityPlan.seaEdge — x 오름차순, 각 x에서 해안선 z. 바다는 z < 해안선)을
 * 1m 간격 표로 다시 떠서, 아무 점에서나 "해안선까지 바다 쪽 거리"를 싸게 구한다(CPU·셰이더 같은 식).
 *
 * 거리 = (해안선 z − z) × cos(해안선 기울기). 해안선이 비스듬하면 z 방향 거리가 실제(수직) 거리보다 길어지므로
 * 기울기만큼 줄인다. 기울기는 ±4m 중심 차분으로 매끈하게 해서 해안선이 꺾이는 곳에서도 거리가 끊기지 않게 했다.
 */
export interface ShoreField {
  /** 첫 표본의 x(m). */
  x0: number;
  /** 표본 간격(m). */
  step: number;
  count: number;
  /** 각 표본 x의 해안선 z. */
  z: Float32Array;
  /** 각 표본의 기울기 보정 1/√(1 + (dz/dx)²) — 0~1. */
  cos: Float32Array;
  /** 해안선 z(보간, 범위 밖은 끝값). */
  zAt(x: number): number;
  /** 해안선까지 거리(m): 양수 = 바다 안, 음수 = 육지. */
  distance(x: number, z: number): number;
}

/** 기울기 중심 차분 반폭(m). */
const SLOPE_HALF_WINDOW = 4;

export function shoreField(seaEdge: readonly (readonly [number, number])[], step = 1): ShoreField {
  if (seaEdge.length === 0) throw new Error('해안선 점이 없다');
  const x0 = seaEdge[0]![0];
  const xLast = seaEdge[seaEdge.length - 1]![0];
  const count = Math.max(1, Math.ceil((xLast - x0) / step - 1e-9) + 1);
  const z = new Float32Array(count);
  let k = 0;
  for (let i = 0; i < count; i++) {
    const x = Math.min(xLast, x0 + i * step);
    while (k < seaEdge.length - 2 && seaEdge[k + 1]![0] < x) k++;
    const a = seaEdge[k]!;
    const b = seaEdge[Math.min(k + 1, seaEdge.length - 1)]!;
    const t = b[0] > a[0] ? Math.min(1, Math.max(0, (x - a[0]) / (b[0] - a[0]))) : 0;
    z[i] = a[1] + (b[1] - a[1]) * t;
  }
  const cos = new Float32Array(count);
  const h = Math.max(1, Math.round(SLOPE_HALF_WINDOW / step));
  for (let i = 0; i < count; i++) {
    const lo = Math.max(0, i - h);
    const hi = Math.min(count - 1, i + h);
    const slope = hi > lo ? (z[hi]! - z[lo]!) / ((hi - lo) * step) : 0;
    cos[i] = 1 / Math.sqrt(1 + slope * slope);
  }

  /** 표 보간(셰이더 seaShoreSample과 같은 식). */
  const sample = (x: number, table: Float32Array): number => {
    const f = Math.min(count - 1, Math.max(0, (x - x0) / step));
    const i0 = Math.floor(f);
    const i1 = Math.min(i0 + 1, count - 1);
    return table[i0]! + (table[i1]! - table[i0]!) * (f - i0);
  };
  return {
    x0,
    step,
    count,
    z,
    cos,
    zAt: (x) => sample(x, z),
    distance: (x, zz) => (sample(x, z) - zz) * sample(x, cos),
  };
}

/** 거리장 텍스처의 가로 칸 수. 표를 이 폭으로 접어 넣는다(1×N이면 N이 최대 텍스처 크기를 넘을 수 있다). */
export const SHORE_TEX_WIDTH = 1024;

/**
 * 거리장 → 셰이더용 RG32F 텍스처(R = 해안선 z, G = 기울기 보정). 표본 i는 (i % 1024, ⌊i / 1024⌋) 칸.
 * float 텍스처의 선형 필터는 WebGL2 기본이 아니라(OES_texture_float_linear 확장) Nearest로 두고
 * 셰이더에서 두 칸을 직접 읽어 보간한다(SHORE_GLSL).
 */
export function shoreTexture(field: ShoreField): DataTexture {
  const width = SHORE_TEX_WIDTH;
  const height = Math.ceil(field.count / width);
  const data = new Float32Array(width * height * 2);
  for (let i = 0; i < field.count; i++) {
    data[i * 2] = field.z[i]!;
    data[i * 2 + 1] = field.cos[i]!;
  }
  const t = new DataTexture(data, width, height, RGFormat, FloatType);
  t.magFilter = NearestFilter;
  t.minFilter = NearestFilter;
  t.generateMipmaps = false;
  t.wrapS = ClampToEdgeWrapping;
  t.wrapT = ClampToEdgeWrapping;
  t.flipY = false;
  t.needsUpdate = true;
  return t;
}

export interface ShoreUniforms {
  uShoreTex: { value: DataTexture };
  /** (x0, step, count, 가로 칸 수) */
  uShoreInfo: { value: Vector4 };
}

export function shoreUniforms(field: ShoreField, texture = shoreTexture(field)): ShoreUniforms {
  return {
    uShoreTex: { value: texture },
    uShoreInfo: { value: new Vector4(field.x0, field.step, field.count, SHORE_TEX_WIDTH) },
  };
}

/**
 * 셰이더 쪽 해안 거리(정점·조각 어디서나). shoreUniforms의 유니폼 두 개가 필요하다.
 *  - `vec2 seaShoreSample(float x)`: (해안선 z, 기울기 보정) 보간
 *  - `float seaShoreZ(float x)`
 *  - `float seaShoreDistance(vec2 p)`: p = 세계 (x, z), 양수 = 바다 안
 */
export const SHORE_GLSL = /* glsl */ `
uniform highp sampler2D uShoreTex;
uniform vec4 uShoreInfo;
vec2 seaShoreSample(float x) {
  float f = clamp((x - uShoreInfo.x) / uShoreInfo.y, 0.0, uShoreInfo.z - 1.0);
  float i0 = floor(f);
  int a = int(i0);
  int b = int(min(i0 + 1.0, uShoreInfo.z - 1.0));
  int w = int(uShoreInfo.w);
  vec2 s0 = texelFetch(uShoreTex, ivec2(a - (a / w) * w, a / w), 0).rg;
  vec2 s1 = texelFetch(uShoreTex, ivec2(b - (b / w) * w, b / w), 0).rg;
  return mix(s0, s1, f - i0);
}
float seaShoreZ(float x) { return seaShoreSample(x).x; }
float seaShoreDistance(vec2 p) {
  vec2 s = seaShoreSample(p.x);
  return (s.x - p.y) * s.y;
}
`;
