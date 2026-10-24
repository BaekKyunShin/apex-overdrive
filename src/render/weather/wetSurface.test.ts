import { describe, expect, it } from 'vitest';
import { gutterWater, puddleCoverage, puddleField, rippleGrad, rubberLine, wetNoise } from './wetSurface';

/** 200m × 200m를 0.5m 간격으로 훑어 웅덩이(덮임 0.5 초과) 비율을 잰다. */
function puddleArea(wetness: number): number {
  let wet = 0;
  let total = 0;
  for (let x = 0; x < 200; x += 0.5)
    for (let z = 0; z < 200; z += 0.5) {
      total++;
      if (puddleCoverage(puddleField(x + 1000, z - 300), wetness) > 0.5) wet++;
    }
  return wet / total;
}

describe('wetNoise', () => {
  it('0~1 사이의 부드러운 값', () => {
    let min = 1;
    let max = 0;
    for (let i = 0; i < 2000; i++) {
      const v = wetNoise(i * 0.37, i * 0.11);
      min = Math.min(min, v);
      max = Math.max(max, v);
    }
    expect(min).toBeGreaterThanOrEqual(0);
    expect(max).toBeLessThanOrEqual(1);
    expect(max - min).toBeGreaterThan(0.6);
    // 1cm 옆은 거의 같은 값(연속)
    expect(Math.abs(wetNoise(3.21, 7.5) - wetNoise(3.22, 7.5))).toBeLessThan(0.02);
  });
});

describe('웅덩이 분포', () => {
  it('마른 노면에는 웅덩이가 없다', () => {
    for (let i = 0; i < 500; i++) expect(puddleCoverage(puddleField(i * 1.7, i * 0.9), 0)).toBe(0);
  });

  it('흠뻑 젖으면(비) 노면의 8~30%가 고인 물', () => {
    const area = puddleArea(1);
    expect(area).toBeGreaterThan(0.08);
    expect(area).toBeLessThan(0.3);
  });

  it('살짝 젖으면(안개·눈) 웅덩이가 훨씬 적다', () => {
    expect(puddleArea(0.3)).toBeLessThan(puddleArea(1) * 0.5);
  });

  it('웅덩이는 점이 아니라 1~15m 크기의 덩어리', () => {
    const runs: number[] = [];
    for (let z = 0; z < 200; z += 5) {
      let run = 0;
      for (let x = 0; x < 400; x += 0.25) {
        const inside = puddleCoverage(puddleField(x, z), 1) > 0.5;
        if (inside) run += 0.25;
        else if (run > 0) {
          runs.push(run);
          run = 0;
        }
      }
    }
    const mean = runs.reduce((a, b) => a + b, 0) / runs.length;
    expect(runs.length).toBeGreaterThan(20);
    expect(mean).toBeGreaterThan(1);
    expect(mean).toBeLessThan(15);
  });
});

describe('gutterWater (가장자리 배수로 물)', () => {
  it('도로 가운데는 0, 가장자리 가까이에서 커진다', () => {
    expect(gutterWater(0, 7)).toBe(0);
    expect(gutterWater(6.6, 7)).toBeGreaterThan(0.5);
    expect(gutterWater(-6.6, 7)).toBeGreaterThan(0.5);
    expect(gutterWater(5, 7)).toBeLessThan(gutterWater(6.5, 7));
  });
});

describe('rubberLine (레이싱 라인 타이어 고무)', () => {
  it('좌우 바퀴 자국 두 줄이 가장 진하고, 라인에서 멀면 없다', () => {
    const at = (d: number): number => rubberLine(d, 120);
    expect(at(0.8)).toBeGreaterThan(0.6);
    expect(at(-0.8)).toBeGreaterThan(0.6);
    expect(at(3.2)).toBeLessThan(0.05);
    expect(at(0)).toBeLessThan(at(0.8));
  });

  it('진행 방향으로 진하기가 조금씩 달라진다(얼룩)', () => {
    const vals = [0, 13, 29, 57, 91].map((s) => rubberLine(0.8, s));
    expect(Math.max(...vals) - Math.min(...vals)).toBeGreaterThan(0.05);
  });
});

describe('rippleGrad (빗방울 파문)', () => {
  it('비가 오는 동안 시간에 따라 바뀌고 크기가 제한된다', () => {
    let changed = 0;
    for (let i = 0; i < 200; i++) {
      const x = i * 0.173;
      const z = i * 0.311;
      const a = rippleGrad(x, z, 1.0);
      const b = rippleGrad(x, z, 1.13);
      expect(Math.hypot(a[0], a[1])).toBeLessThan(1.5);
      if (Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) > 1e-3) changed++;
    }
    expect(changed).toBeGreaterThan(40);
  });

  it('격자 모양으로 줄지어 생기지 않는다(파문 중심이 칸마다 흩어짐)', () => {
    // 같은 칸 위치(정수 좌표)에서의 기울기가 서로 달라야 한다.
    const g = [0, 1, 2, 3, 4, 5].map((k) => rippleGrad(k * 1.0 + 0.5, 0.5, 0.4));
    const distinct = new Set(g.map((v) => `${v[0].toFixed(3)},${v[1].toFixed(3)}`));
    expect(distinct.size).toBeGreaterThan(3);
  });
});
