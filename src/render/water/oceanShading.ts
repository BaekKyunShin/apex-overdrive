import type { QualityLevel } from '../core/quality';
import { OCEAN_GRID_DEFAULTS, type OceanGridOptions } from './oceanGrid';
import { SEA_WAVES, glf, lodFade, waveTerms, type Wave } from './waves';

/**
 * 바다 재질(ocean.ts)의 순수 계산: 품질별 구성, 멀어서 뺀 파의 기울기 분산 → 거칠기, 안벽 앞 물거품 띠.
 * 셰이더와 같은 식을 TS로 두어 시험한다.
 */

export interface OceanQuality {
  /** 정점 변위·조각 법선에 쓰는 거스트너 파. */
  waves: readonly Wave[];
  grid: OceanGridOptions;
  /** 잔물결 법선 텍스처 장 수(1~3). */
  normalLayers: 1 | 2 | 3;
  /** 먼 물거품 줄기(두 번째 거품 표본). */
  foamStreaks: boolean;
}

/**
 * 낮음: 너울(60m)·바람 물결(17m)·잔물결(6m) 셋만 남겨 각 크기대를 하나씩 둔다. 격자는 정점 40% 수준.
 * 중간: 파 전부, 격자 70%, 텍스처 두 장. 높음: 전부 + 가까운 잔 물살 텍스처 한 장 더.
 */
const TABLE: Record<QualityLevel, OceanQuality> = {
  low: { waves: [SEA_WAVES[0]!, SEA_WAVES[2]!, SEA_WAVES[4]!], grid: { inner: 1.2, rings: 96, segments: 160, outer: 8000 }, normalLayers: 1, foamStreaks: false },
  medium: { waves: SEA_WAVES, grid: { inner: 1.0, rings: 120, segments: 208, outer: 8000 }, normalLayers: 2, foamStreaks: true },
  high: { waves: SEA_WAVES, grid: { ...OCEAN_GRID_DEFAULTS }, normalLayers: 3, foamStreaks: true },
};

export function oceanQuality(level: QualityLevel): OceanQuality {
  const q = TABLE[level];
  return { ...q, grid: { ...q.grid } };
}

/**
 * 간격 spacing(m)으로는 그리지 못해 뺀 파들의 기울기 분산(두 축 합). 파 하나 h = a·sin f의 기울기 분산은 (k·a)²/2 = s²/2
 * (s = 가파름). 남긴 비율이 f면 (1 − f²)만큼을 잃는다. 잃은 만큼 재질 거칠기를 올려 먼바다가 반짝이 점 대신
 * 부드럽고 넓은 해 반사가 되게 한다(LEAN·Toksvig 매핑과 같은 생각).
 */
export function lostSlopeVariance(waves: readonly Wave[], amp: number, spacing: number): number {
  let v = 0;
  for (const w of waves) {
    const f = lodFade(w.length, spacing);
    v += (1 - f * f) * ((amp * w.steep) ** 2 / 2);
  }
  return v;
}

/** lostSlopeVariance와 같은 식의 GLSL `float seaLostVar(float amp, float spacing)`. */
export function oceanLodGlsl(waves: readonly Wave[]): string {
  const terms = waveTerms(waves);
  const body = terms
    .map((w, i) => `  f = 1.0 - smoothstep(${glf(w.lodLo)}, ${glf(w.lodHi)}, spacing); v += (1.0 - f * f) * ${glf(waves[i]!.steep ** 2 / 2)};`)
    .join('\n');
  return `float seaLostVar(float amp, float spacing) {\n  float v = 0.0; float f;\n${body}\n  return v * amp * amp;\n}\n`;
}

/**
 * 거칠기(three 관례: α = r²)에 기울기 분산을 더한다: α' = √(α² + 분산), r' = √α'.
 * GGX α²가 미세면 기울기 분산(두 축 합)에 해당한다고 본다.
 */
export function roughnessWithVariance(roughness: number, variance: number): number {
  const a = roughness * roughness;
  return Math.min(1, Math.sqrt(Math.sqrt(a * a + Math.max(0, variance))));
}

export const ROUGHNESS_VARIANCE_GLSL = /* glsl */ `
float seaRoughnessWithVariance(float r, float variance) {
  float a = r * r;
  return min(1.0, sqrt(sqrt(a * a + max(variance, 0.0))));
}
`;

/** 물거품 띠가 닿는 가장 먼 거리(m): 밀려옴 0 → 1.8m, 1 → 5m, 거품 양에 따라 0.75~1.55배. 최대 7.75m. */
function foamReach(surge: number, amount: number): number {
  const s = Math.min(1, Math.max(0, surge));
  const a = Math.min(1, Math.max(0, amount));
  return (1.8 + 3.2 * s) * (0.75 + 0.8 * a);
}

/**
 * 안벽 앞 물거품 띠 세기(0~1): 안벽(거리 ≤ 0)에서 1, 파가 밀려와 물이 높을 때(surge → 1) 더 멀리 퍼지고
 * 빠질 때 안벽 쪽으로 줄어든다. 재질은 이 값으로 거품 텍스처의 문턱을 낮춘다.
 */
export function shoreFoamBand(d: number, surge: number, amount: number): number {
  const reach = foamReach(surge, amount);
  if (d <= 0) return 1;
  if (d >= reach) return 0;
  const t = d / reach;
  return (1 - t) * (1 - t);
}

export const SHORE_FOAM_GLSL = /* glsl */ `
float seaShoreFoamBand(float d, float surge, float amount) {
  float reach = (1.8 + 3.2 * clamp(surge, 0.0, 1.0)) * (0.75 + 0.8 * clamp(amount, 0.0, 1.0));
  float t = clamp(d / reach, 0.0, 1.0);
  return (1.0 - t) * (1.0 - t);
}
`;

/** 그 자리 물 높이 dy(m)와 파 진폭 합 → 밀려옴 0(골)~1(마루). 진폭 합이 0이면 0.5. */
export function surgeFromHeight(dy: number, ampSum: number): number {
  if (ampSum <= 1e-6) return 0.5;
  return Math.min(1, Math.max(0, 0.5 + (0.5 * dy) / ampSum));
}
