import { describe, expect, it } from 'vitest';
import { QUALITY_LEVELS } from '../core/quality';
import { oceanGrid } from './oceanGrid';
import {
  lostSlopeVariance,
  oceanLodGlsl,
  oceanQuality,
  roughnessWithVariance,
  shoreFoamBand,
  surgeFromHeight,
} from './oceanShading';
import { SEA_WAVES, waveTerms } from './waves';

const totalVariance = (amp: number) => SEA_WAVES.reduce((s, w) => s + (amp * w.steep) ** 2 / 2, 0);

describe('품질별 바다', () => {
  it('높음은 파 6개·법선 텍스처 세 장, 중간 두 장, 낮음은 파 3개 이하·한 장·격자 성김', () => {
    const high = oceanQuality('high');
    const low = oceanQuality('low');
    expect(high.waves).toEqual(SEA_WAVES);
    expect(high.normalLayers).toBe(3);
    expect(oceanQuality('medium').normalLayers).toBe(2);
    expect(low.waves.length).toBeGreaterThanOrEqual(2);
    expect(low.waves.length).toBeLessThanOrEqual(3);
    expect(low.normalLayers).toBe(1);
    const vHigh = oceanGrid(high.grid).geometry.getAttribute('position').count;
    const vLow = oceanGrid(low.grid).geometry.getAttribute('position').count;
    expect(vLow).toBeLessThan(vHigh * 0.6);
  });

  it('모든 품질에서 격자가 수평선(8000m)까지 가고 첫 간격 ≤ 1.5m, 낮음의 파도 너울(가장 긴 파)을 남긴다', () => {
    for (const level of QUALITY_LEVELS) {
      const q = oceanQuality(level);
      const g = oceanGrid(q.grid);
      expect(g.radii[g.radii.length - 1]!).toBeGreaterThanOrEqual(8000);
      expect(g.radii[0]!).toBeLessThanOrEqual(1.5);
      expect(q.waves.some((w) => w.length === 60)).toBe(true);
    }
  });

  it('중간은 높음보다 정점이 적고 낮음보다 많다', () => {
    const count = (l: 'low' | 'medium' | 'high') => oceanGrid(oceanQuality(l).grid).geometry.getAttribute('position').count;
    expect(count('medium')).toBeLessThan(count('high'));
    expect(count('medium')).toBeGreaterThan(count('low'));
  });
});

describe('잃은 기울기 분산(멀어져 뺀 파 → 거칠기)', () => {
  it('간격 0이면 0, 아주 크면 모든 파의 기울기 분산 합', () => {
    expect(lostSlopeVariance(SEA_WAVES, 1, 0)).toBe(0);
    expect(lostSlopeVariance(SEA_WAVES, 1, 1e4)).toBeCloseTo(totalVariance(1), 10);
  });

  it('간격이 커질수록 늘어나고(단조), 진폭 제곱에 비례한다', () => {
    let prev = -1;
    for (let s = 0; s <= 40; s += 0.25) {
      const v = lostSlopeVariance(SEA_WAVES, 1, s);
      expect(v).toBeGreaterThanOrEqual(prev - 1e-12);
      prev = v;
    }
    expect(lostSlopeVariance(SEA_WAVES, 2, 5)).toBeCloseTo(4 * lostSlopeVariance(SEA_WAVES, 1, 5), 10);
  });

  it('GLSL 판은 파마다 항이 하나이고 같은 상수를 쓴다', () => {
    const src = oceanLodGlsl(SEA_WAVES);
    expect(src).toContain('float seaLostVar(float amp, float spacing)');
    expect(src.match(/smoothstep\(/g)?.length).toBe(SEA_WAVES.length);
    for (const w of waveTerms(SEA_WAVES)) expect(src).toContain(String(w.lodLo).slice(0, 5));
  });
});

describe('분산을 더한 거칠기', () => {
  it('분산 0이면 그대로, 늘면 커지고 1을 넘지 않는다', () => {
    expect(roughnessWithVariance(0.2, 0)).toBeCloseTo(0.2, 10);
    expect(roughnessWithVariance(0.2, 0.01)).toBeGreaterThan(0.2);
    expect(roughnessWithVariance(0.2, 0.05)).toBeGreaterThan(roughnessWithVariance(0.2, 0.01));
    expect(roughnessWithVariance(0.9, 10)).toBeLessThanOrEqual(1);
  });

  it('잔잔한 바다의 콕스-멍크 분산(풍속 5m/s ≈ 0.029)이면 거칠기 0.35~0.5', () => {
    const r = roughnessWithVariance(0.04, 0.029);
    expect(r).toBeGreaterThan(0.35);
    expect(r).toBeLessThan(0.5);
  });
});

describe('안벽 앞 물거품 띠', () => {
  it('안벽(거리 0 이하)에서 가장 진하고 멀어질수록 줄어 8m 밖은 없다', () => {
    expect(shoreFoamBand(-1, 0.5, 0.35)).toBeCloseTo(1, 5);
    expect(shoreFoamBand(0, 0.5, 0.35)).toBeCloseTo(1, 5);
    let prev = 2;
    for (let d = 0; d <= 10; d += 0.25) {
      const v = shoreFoamBand(d, 0.5, 0.35);
      expect(v).toBeLessThanOrEqual(prev + 1e-12);
      prev = v;
    }
    expect(shoreFoamBand(8, 1, 1)).toBe(0);
  });

  it('파가 밀려오면(높은 물) 띠가 넓어지고 빠지면 좁아진다, 거품 양이 많으면 넓다', () => {
    expect(shoreFoamBand(2.5, 1, 0.35)).toBeGreaterThan(shoreFoamBand(2.5, 0, 0.35));
    expect(shoreFoamBand(2.5, 0.5, 0.8)).toBeGreaterThan(shoreFoamBand(2.5, 0.5, 0.2));
  });

  it('물 높이 → 밀려옴 0~1(그 자리 파 진폭 합으로 나눔)', () => {
    expect(surgeFromHeight(0, 0.5)).toBeCloseTo(0.5, 10);
    expect(surgeFromHeight(0.5, 0.5)).toBeCloseTo(1, 10);
    expect(surgeFromHeight(-0.5, 0.5)).toBeCloseTo(0, 10);
    expect(surgeFromHeight(9, 0.5)).toBe(1);
    expect(surgeFromHeight(0.1, 0)).toBeCloseTo(0.5, 10);
  });
});
