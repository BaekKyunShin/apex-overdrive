import type { QualityLevel } from '../core/quality';
import { OCEAN_GRID_DEFAULTS, type OceanGridOptions } from './oceanGrid';
import { SEA_WAVES, glf, lodFade, waveTerms, type Wave, type WaveTerm } from './waves';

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

function smooth(e0: number, e1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

/**
 * 파 위상 f(= k·(D·p) − ωt) → 그 자리에서 마루가 지나간 뒤 경과(한 주기 = 1, 0~1).
 * 시간이 흐르면 f가 줄어드므로 마루(sin f = 1, f = π/2)를 지난 뒤 위상 차 π/2 − f를 한 바퀴로 나눈다.
 */
export function foamAge(phase: number): number {
  const a = (Math.PI / 2 - phase) / (2 * Math.PI);
  return a - Math.floor(a);
}

/**
 * 안벽 앞 물거품 밀도(0~1): 해안 거리 d(m), 마루가 벽에 부딪힌 뒤 경과 age(0~1), 거품 양 amount(seaState.foam).
 * - 벽에 붙은 거품 띠(폭 2m 남짓): 늘 남는다(벽 30cm 안 ≥ 0.5) — 띠가 끊겨 흰 섬만 떠 있지 않게.
 * - 파가 부딪힌 거품: 마루가 닿는 순간 벽 앞 1.5m에 진하게 생겨, 바다 쪽으로 퍼지며(최대 5.7m × 양) 옅어진다.
 */
export function shoreFoamDensity(d: number, age: number, amount: number): number {
  if (d <= 0) return 1;
  const a = Math.min(1, Math.max(0, amount));
  const spread = (1.5 + 4.2 * age) * (0.75 + 0.5 * a);
  const patch = Math.exp(-2.0 * age) * (1 - smooth(spread * 0.35, spread, d));
  const line = (1 - smooth(0.6, 2.4, d)) * (0.5 + 0.25 * a);
  return Math.min(1, Math.max(0, Math.max(patch, line)));
}

export const SHORE_FOAM_GLSL = /* glsl */ `
float seaFoamAge(float phase) {
  return fract((1.5707963 - phase) * 0.15915494);
}
float seaShoreFoamDensity(float d, float age, float amount) {
  if (d <= 0.0) return 1.0;
  float a = clamp(amount, 0.0, 1.0);
  float spread = (1.5 + 4.2 * age) * (0.75 + 0.5 * a);
  float fresh = exp(-2.0 * age) * (1.0 - smoothstep(spread * 0.35, spread, d));
  float line = (1.0 - smoothstep(0.6, 2.4, d)) * (0.5 + 0.25 * a);
  return clamp(max(fresh, line), 0.0, 1.0);
}
`;

/**
 * 안벽 거품의 수명을 정하는 파 두 개(파장이 14m에 가장 가까운 것들 — 너울은 너무 길고 잔물결은 벽을 크게 치지 않는다):
 * GLSL `vec2 seaFoamPhase(vec2 p, float t)` = 두 파의 위상(waves와 같은 식). 비스듬히 오는 파라 마루가 벽을 따라 미끄러진다.
 */
export function foamPhaseGlsl(waves: readonly Wave[]): string {
  const terms = waveTerms(waves);
  const order = terms.map((_, i) => i).sort((i, j) => Math.abs(waves[i]!.length - 14) - Math.abs(waves[j]!.length - 14));
  const pick = order.slice(0, 2).map((i) => terms[i]!);
  while (pick.length < 2) pick.push(pick[0]!);
  const f = (w: WaveTerm) => `dot(p, vec2(${glf(w.k * w.dx)}, ${glf(w.k * w.dz)})) - ${glf(w.omega)} * t`;
  return `vec2 seaFoamPhase(vec2 p, float t) { return vec2(${f(pick[0]!)}, ${f(pick[1]!)}); }\n`;
}

/** 그 자리 물 높이 dy(m)와 파 진폭 합 → 밀려옴 0(골)~1(마루). 진폭 합이 0이면 0.5. */
export function surgeFromHeight(dy: number, ampSum: number): number {
  if (ampSum <= 1e-6) return 0.5;
  return Math.min(1, Math.max(0, 0.5 + (0.5 * dy) / ampSum));
}

/**
 * 수면 빛기둥을 계산할 가로등: 카메라(cx, cz)에서 수평 거리 maxDist 안의 것을 가까운 순으로 out 칸 수만큼
 * (x, y, z, 1)로 채우고, 남은 칸은 (0, 0, 0, 0). lamps = 가로등 갓 위치 xyz 나열. 채운 수를 돌려준다.
 * 매 프레임 부르므로 할당 없이(정렬 대신 칸 수만큼 가장 가까운 것을 차례로 고른다 — 칸 수가 적다).
 */
const pickScratch: number[] = [];
export function pickSeaLamps(lamps: Float32Array, cx: number, cz: number, maxDist: number, out: Float32Array): number {
  const slots = Math.floor(out.length / 4);
  const n = Math.floor(lamps.length / 3);
  const used = pickScratch;
  used.length = 0;
  const max2 = maxDist * maxDist;
  let filled = 0;
  for (let k = 0; k < slots; k++) {
    let best = -1;
    let bestD = max2;
    for (let i = 0; i < n; i++) {
      const dx = lamps[i * 3]! - cx;
      const dz = lamps[i * 3 + 2]! - cz;
      const d2 = dx * dx + dz * dz;
      if (d2 < bestD && !used.includes(i)) {
        bestD = d2;
        best = i;
      }
    }
    if (best < 0) break;
    used.push(best);
    out[k * 4] = lamps[best * 3]!;
    out[k * 4 + 1] = lamps[best * 3 + 1]!;
    out[k * 4 + 2] = lamps[best * 3 + 2]!;
    out[k * 4 + 3] = 1;
    filled++;
  }
  for (let k = filled; k < slots; k++) out.fill(0, k * 4, k * 4 + 4);
  return filled;
}

