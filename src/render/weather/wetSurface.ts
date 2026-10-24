import { clamp, lerp, smoothstep } from '../../core/math';

/**
 * 젖은 노면 모델(웅덩이·배수로 물·레이싱 라인 고무·빗방울 파문). 노면 셰이더와 반사 패스가 같은 GLSL(WET_GLSL)을
 * 쓰고, 분포 시험을 위해 같은 식을 TS로도 둔다. 좌표는 모두 월드 m(파문·웅덩이) 또는 도로 좌표 m(배수로·고무).
 */

/** 비의 세기(0~1, 비가 아니면 0): 빗방울 파문을 켠다. 날씨 적용 때 Precipitation이 정한다. */
export const WET_UNIFORMS = {
  uRain: { value: 0 },
};

const fract = (x: number): number => x - Math.floor(x);

/** GLSL rHash와 같은 해시(0~1). */
export function wetHash(x: number, y: number): number {
  let p0 = fract(x * 0.1031);
  let p1 = fract(y * 0.1031);
  let p2 = fract(x * 0.1031);
  const d = p0 * (p1 + 33.33) + p1 * (p2 + 33.33) + p2 * (p0 + 33.33);
  p0 += d;
  p1 += d;
  p2 += d;
  return fract((p0 + p1) * p2);
}

/** 값 잡음(0~1, 부드럽게 보간). */
export function wetNoise(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = wetHash(ix, iy);
  const b = wetHash(ix + 1, iy);
  const c = wetHash(ix, iy + 1);
  const d = wetHash(ix + 1, iy + 1);
  return lerp(lerp(a, b, ux), lerp(c, d, ux), uy);
}

/** 웅덩이 바탕 무늬(0~1): 수 m 크기 얼룩 + 작은 굴곡. */
export function puddleField(x: number, z: number): number {
  return wetNoise(x * 0.13, z * 0.13) * 0.62 + wetNoise(x * 0.41, z * 0.41) * 0.28 + wetNoise(x * 1.3, z * 1.3) * 0.1;
}

/** 웅덩이 덮임(0~1): 젖을수록 문턱이 낮아져 웅덩이가 넓어지고, 마르면 없다. */
export function puddleCoverage(field: number, wetness: number): number {
  const threshold = lerp(0.74, 0.585, clamp(wetness, 0, 1));
  return smoothstep(threshold, threshold + 0.05, field) * smoothstep(0.12, 0.45, wetness);
}

/** 도로 가장자리 배수로 쪽에 고이는 물(0~1). lat = 중앙에서 옆 거리, hw = 반폭. */
export function gutterWater(lat: number, hw: number): number {
  return smoothstep(hw - 2.2, hw - 0.35, Math.abs(lat));
}

/** 레이싱 라인 타이어 고무(0~1): 좌우 바퀴 자국 두 줄 + 옅은 띠, 진행 방향으로 진하기가 다르다. d = 라인에서 옆 거리. */
export function rubberLine(d: number, s: number): number {
  const bump = (x: number, w: number): number => 1 - smoothstep(0, w, Math.abs(x));
  const tracks = Math.max(bump(d - 0.8, 0.34), bump(d + 0.8, 0.34));
  const band = bump(d, 1.7) * 0.35;
  const along = 0.62 + 0.38 * wetNoise(s * 0.045, 3.7);
  return clamp(Math.max(tracks, band) * along, 0, 1);
}

/** 빗방울 파문의 수면 기울기(월드 xz, 시간 s): 칸마다 흩어진 중심에서 퍼지며 사라지는 고리 세 겹. */
export function rippleGrad(x: number, z: number, t: number): [number, number] {
  let gx = 0;
  let gz = 0;
  for (let i = 0; i < 3; i++) {
    const scale = 1.35 + i * 0.55;
    const qx = x * scale + i * 7.31;
    const qz = z * scale + i * 7.31;
    const cx = Math.floor(qx);
    const cz = Math.floor(qz);
    const ox = wetHash(cx + 3.1, cz + 3.1) * 0.5 + 0.25;
    const oz = wetHash(cx + 7.7, cz + 7.7) * 0.5 + 0.25;
    const fx = qx - cx - ox;
    const fz = qz - cz - oz;
    const h = wetHash(cx, cz);
    const life = fract(t * (0.9 + 0.4 * h) + h * 7);
    const d = Math.hypot(fx, fz);
    const k = d - life * 0.36;
    const ring = Math.sin(k * 42) * Math.exp(-k * k * 400) * (1 - life) * (1 - life);
    const inv = 1 / Math.max(d, 1e-3);
    gx += fx * inv * ring;
    gz += fz * inv * ring;
  }
  return [gx * 0.33, gz * 0.33];
}

/** 위 식들의 GLSL 판(이름 앞 r: 노면 셰이더 관례). */
export const WET_GLSL = /* glsl */ `
float rHash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float rNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(rHash(i), rHash(i + vec2(1.0, 0.0)), u.x), mix(rHash(i + vec2(0.0, 1.0)), rHash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float puddleField(vec2 w) {
  return rNoise(w * 0.13) * 0.62 + rNoise(w * 0.41) * 0.28 + rNoise(w * 1.3) * 0.1;
}
float puddleCoverage(float field, float wetness) {
  float threshold = mix(0.74, 0.585, clamp(wetness, 0.0, 1.0));
  return smoothstep(threshold, threshold + 0.05, field) * smoothstep(0.12, 0.45, wetness);
}
float gutterWater(float lat, float hw) {
  return smoothstep(hw - 2.2, hw - 0.35, abs(lat));
}
float rubberLine(float d, float s) {
  float tracks = max(1.0 - smoothstep(0.0, 0.34, abs(d - 0.8)), 1.0 - smoothstep(0.0, 0.34, abs(d + 0.8)));
  float band = (1.0 - smoothstep(0.0, 1.7, abs(d))) * 0.35;
  float along = 0.62 + 0.38 * rNoise(vec2(s * 0.045, 3.7));
  return clamp(max(tracks, band) * along, 0.0, 1.0);
}
vec2 rippleGrad(vec2 p, float t) {
  vec2 g = vec2(0.0);
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    vec2 q = p * (1.35 + fi * 0.55) + fi * 7.31;
    vec2 c = floor(q);
    vec2 o = vec2(rHash(c + 3.1), rHash(c + 7.7)) * 0.5 + 0.25;
    vec2 f = fract(q) - o;
    float h = rHash(c);
    float life = fract(t * (0.9 + 0.4 * h) + h * 7.0);
    float d = length(f);
    float k = d - life * 0.36;
    float ring = sin(k * 42.0) * exp(-k * k * 400.0) * (1.0 - life) * (1.0 - life);
    g += (f / max(d, 1e-3)) * ring;
  }
  return g * 0.33;
}
`;
