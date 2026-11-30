import { describe, expect, it } from 'vitest';
import { AVIATION, aviationLights, skylineFogScale } from './skylineMaterial';
import type { BuildingSpot } from './cityPlan';

const spot = (x: number, h: number, y = 0, seed = 0.3): BuildingSpot => ({ x, z: 0, y, yaw: 0, w: 30, d: 30, h, style: 0, seed, tint: [0.3, 0.3, 0.3], floorH: 3.8 });

describe('항공 장애등', () => {
  it('높은 건물(꼭대기 높이 ≥ 기준)만, 지붕 가운데 꼭대기 바로 위에 하나씩', () => {
    const lights = aviationLights([spot(0, 40), spot(100, AVIATION.minTop + 5, 0), spot(200, 70, 30)]);
    expect(lights.length).toBe(2);
    expect(lights[0]!.x).toBe(100);
    expect(lights[0]!.y).toBeCloseTo(AVIATION.minTop + 5 + AVIATION.above, 6);
    // 바닥이 높은 곳(y = 30)이면 꼭대기 = y + h
    expect(lights[1]!.y).toBeCloseTo(100 + AVIATION.above, 6);
  });

  it('깜빡임 위상은 0~1이고 건물 시드로 정해진다(같은 입력 → 같은 결과)', () => {
    const a = aviationLights([spot(0, 150, 0, 0.11), spot(50, 150, 0, 0.77)]);
    for (const l of a) {
      expect(l.phase).toBeGreaterThanOrEqual(0);
      expect(l.phase).toBeLessThan(1);
    }
    expect(aviationLights([spot(0, 150, 0, 0.11)])[0]!.phase).toBe(a[0]!.phase);
  });
});

describe('먼 스카이라인 안개', () => {
  it('3km에서도 형체가 남도록 안개 거리를 줄이되(0.3~0.6배) 안개는 남긴다', () => {
    const k = skylineFogScale;
    expect(k).toBeGreaterThan(0.3);
    expect(k).toBeLessThan(0.6);
    const fog = (density: number, d: number) => 1 - Math.exp(-((density * d * k) ** 2));
    // 맑은 낮(밀도 0.0009) 3km: 기본 안개면 0.999 → 줄여서 0.95 미만
    expect(fog(0.0009, 3000)).toBeLessThan(0.95);
    expect(fog(0.0009, 3000)).toBeGreaterThan(0.4);
    // 비(밀도 ≈ 0.002)면 거의 안 보인다.
    expect(fog(0.002, 3000)).toBeGreaterThan(0.85);
  });
});
