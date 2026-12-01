import { describe, expect, it } from 'vitest';
import { QUALITY_LEVELS } from '../core/quality';
import { oceanGrid } from './oceanGrid';
import {
  lostSlopeVariance,
  oceanLodGlsl,
  oceanQuality,
  pickSeaLamps,
  roughnessWithVariance,
  foamAge,
  shoreFoamDensity,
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

describe('안벽 앞 물거품(밀도·수명)', () => {
  it('파 위상 → 마루가 지나간 뒤 경과(0~1): 마루에서 0, 반 주기 뒤 0.5', () => {
    expect(foamAge(Math.PI / 2)).toBeCloseTo(0, 10);
    expect(foamAge(Math.PI / 2 - Math.PI)).toBeCloseTo(0.5, 10);
    expect(foamAge(Math.PI / 2 - 1e-3)).toBeLessThan(0.01);
    for (let f = -20; f < 20; f += 0.37) {
      const a = foamAge(f);
      expect(a).toBeGreaterThanOrEqual(0);
      expect(a).toBeLessThan(1);
    }
  });

  it('안벽에 붙은 띠는 끊기지 않는다: 벽 30cm 안은 어느 시점에도 0.5 이상', () => {
    for (let age = 0; age < 1; age += 0.05) {
      for (let d = 0; d <= 0.3; d += 0.05) expect(shoreFoamDensity(d, age, 0.35)).toBeGreaterThanOrEqual(0.5);
    }
    expect(shoreFoamDensity(-1, 0.7, 0.35)).toBe(1);
  });

  it('바다 쪽으로 갈수록 옅어지고(단조) 8m 밖은 없다', () => {
    for (let age = 0; age < 1; age += 0.1) {
      let prev = 2;
      for (let d = 0; d <= 10; d += 0.2) {
        const v = shoreFoamDensity(d, age, 0.8);
        expect(v).toBeLessThanOrEqual(prev + 1e-12);
        prev = v;
      }
      expect(shoreFoamDensity(8, age, 1)).toBe(0);
    }
  });

  it('파가 부딪힌 뒤 거품이 바다 쪽으로 퍼지며(앞자락이 멀어짐) 시간이 지날수록 옅어진다', () => {
    // 벽에서 3m: 마루가 막 부딪혔을 때는 아직 거품이 없고, 시간이 지나 퍼져 온 거품이 옅게 닿는다.
    expect(shoreFoamDensity(3, 0.02, 0.35)).toBe(0);
    expect(shoreFoamDensity(3, 0.6, 0.35)).toBeGreaterThan(0.05);
    expect(shoreFoamDensity(1, 0.15, 0.35)).toBeGreaterThan(shoreFoamDensity(1, 0.85, 0.35));
    // 멀리 퍼진 거품일수록 옅다: 한 주기 동안의 가장 진한 값이 벽에서 멀수록 작다.
    const peak = (d: number): number => {
      let m = 0;
      for (let age = 0; age < 1; age += 0.01) m = Math.max(m, shoreFoamDensity(d, age, 0.35));
      return m;
    };
    expect(peak(3)).toBeLessThan(peak(1.5));
    expect(peak(1.5)).toBeLessThan(peak(0.6));
  });

  it('거품 양이 많으면(비바람) 더 넓게 퍼진다', () => {
    expect(shoreFoamDensity(3, 0.4, 0.8)).toBeGreaterThan(shoreFoamDensity(3, 0.4, 0.2));
  });

  it('물 높이 → 밀려옴 0~1(그 자리 파 진폭 합으로 나눔)', () => {
    expect(surgeFromHeight(0, 0.5)).toBeCloseTo(0.5, 10);
    expect(surgeFromHeight(0.5, 0.5)).toBeCloseTo(1, 10);
    expect(surgeFromHeight(-0.5, 0.5)).toBeCloseTo(0, 10);
    expect(surgeFromHeight(9, 0.5)).toBe(1);
    expect(surgeFromHeight(0.1, 0)).toBeCloseTo(0.5, 10);
  });
});

describe('수면 빛기둥을 계산할 가로등 고르기', () => {
  it('카메라에서 가까운 순으로 최대 n개를 (x, y, z, 1)로 채우고 나머지 칸은 0', () => {
    const lamps = new Float32Array([100, 9, 0, 10, 9, 0, 50, 9, 0, 2000, 9, 0]);
    const out = new Float32Array(3 * 4).fill(7);
    const n = pickSeaLamps(lamps, 0, 0, 1000, out);
    expect(n).toBe(3);
    expect(Array.from(out.slice(0, 4))).toEqual([10, 9, 0, 1]);
    expect(out[4]).toBe(50);
    expect(out[8]).toBe(100);
    const two = new Float32Array(2 * 4);
    expect(pickSeaLamps(lamps, 0, 0, 1000, two)).toBe(2);
    expect(two[4]).toBe(50);
  });

  it('최대 거리 밖은 넣지 않고 빈 칸은 w = 0', () => {
    const out = new Float32Array(4 * 4).fill(5);
    expect(pickSeaLamps(new Float32Array([0, 9, 800, 0, 9, 10]), 0, 0, 500, out)).toBe(1);
    expect(out[3]).toBe(1);
    expect(out[7]).toBe(0);
    expect(out[15]).toBe(0);
  });
});
