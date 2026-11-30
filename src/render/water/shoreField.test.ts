import { ClampToEdgeWrapping, FloatType, NearestFilter, RGFormat } from 'three';
import { describe, expect, it } from 'vitest';
import { SHORE_GLSL, SHORE_TEX_WIDTH, shoreField, shoreTexture, shoreUniforms } from './shoreField';

/** 10m 간격 해안선(cityPlan.seaEdge와 같은 꼴). */
function edge(x0: number, x1: number, f: (x: number) => number): [number, number][] {
  const out: [number, number][] = [];
  for (let x = x0; x <= x1; x += 10) out.push([x, f(x)]);
  return out;
}

describe('해안 거리장', () => {
  it('1m 간격으로 다시 표본을 뜨고, 원래 점에서는 원래 z와 같다', () => {
    const sea = edge(-200, 300, (x) => -50 + Math.sin(x / 40) * 20);
    const f = shoreField(sea);
    expect(f.step).toBe(1);
    expect(f.x0).toBe(-200);
    expect(f.count).toBe(501);
    expect(f.z.length).toBe(501);
    for (const [x, z] of sea) expect(f.zAt(x)).toBeCloseTo(z, 3);
  });

  it('표본 사이는 선형 보간, 범위 밖은 끝값', () => {
    const f = shoreField([
      [0, 0],
      [10, 10],
      [20, 0],
    ]);
    expect(f.zAt(2.5)).toBeCloseTo(2.5, 6);
    expect(f.zAt(15)).toBeCloseTo(5, 6);
    expect(f.zAt(0.5)).toBeCloseTo(0.5, 6);
    expect(f.zAt(-100)).toBeCloseTo(0, 6);
    expect(f.zAt(999)).toBeCloseTo(0, 6);
  });

  it('수평 해안선: 거리 = 해안선 z − z(바다 양수, 육지 음수)', () => {
    const f = shoreField(edge(-100, 100, () => -40));
    expect(f.distance(0, -70)).toBeCloseTo(30, 5);
    expect(f.distance(55.5, -40)).toBeCloseTo(0, 5);
    expect(f.distance(-20, -10)).toBeCloseTo(-30, 5);
    expect(f.distance(500, -140)).toBeCloseTo(100, 5);
  });

  it('비스듬한 해안선은 수직 거리(기울기 보정)를 낸다', () => {
    // z = x (45°): (0, −10)에서 해안선까지 수직 거리는 10/√2.
    const f = shoreField(edge(-200, 200, (x) => x));
    expect(f.distance(0, -10)).toBeCloseTo(10 / Math.SQRT2, 4);
    expect(f.distance(50, 30)).toBeCloseTo(20 / Math.SQRT2, 4);
  });

  it('해안선이 꺾이는 곳에서도 거리가 끊기지 않는다(물거품 띠가 계단지지 않게)', () => {
    // x = 0에서 평평 → 45° 오르막으로 꺾임.
    const f = shoreField(edge(-200, 200, (x) => (x < 0 ? 0 : x)));
    let prev = f.distance(-30, -5);
    for (let x = -30; x <= 30; x += 0.05) {
      const d = f.distance(x, -5);
      expect(Math.abs(d - prev)).toBeLessThan(0.1);
      prev = d;
    }
  });

  it('보정 계수는 0~1이고 평평한 곳은 1', () => {
    const f = shoreField(edge(-200, 200, (x) => (x < 0 ? -30 : -30 + x * 0.5)));
    for (const c of f.cos) {
      expect(c).toBeGreaterThan(0);
      expect(c).toBeLessThanOrEqual(1);
    }
    expect(f.cos[0]).toBeCloseTo(1, 6);
    expect(f.cos[f.count - 1]).toBeCloseTo(1 / Math.hypot(1, 0.5), 5);
  });
});

describe('해안 거리 텍스처', () => {
  const sea = edge(-1500, 2200, (x) => -300 + Math.sin(x / 90) * 60);
  const f = shoreField(sea);

  it('RG32F(z, 기울기 보정)를 가로 1024칸으로 접어 넣는다', () => {
    const t = shoreTexture(f);
    const { width, height, data } = t.image as { width: number; height: number; data: Float32Array };
    expect(width).toBe(SHORE_TEX_WIDTH);
    expect(width * height).toBeGreaterThanOrEqual(f.count);
    expect((width * (height - 1))).toBeLessThan(f.count);
    expect(t.format).toBe(RGFormat);
    expect(t.type).toBe(FloatType);
    expect(t.magFilter).toBe(NearestFilter);
    expect(t.minFilter).toBe(NearestFilter);
    expect(t.generateMipmaps).toBe(false);
    expect(t.wrapS).toBe(ClampToEdgeWrapping);
    expect(t.version).toBeGreaterThan(0);
    for (const i of [0, 1, 1023, 1024, 2049, f.count - 1]) {
      expect(data[i * 2]).toBe(f.z[i]);
      expect(data[i * 2 + 1]).toBe(f.cos[i]);
    }
  });

  it('유니폼과 GLSL: 텍스처·(x0, step, count, 가로 칸 수)', () => {
    const u = shoreUniforms(f);
    expect(u.uShoreTex.value.image.width).toBe(SHORE_TEX_WIDTH);
    expect(u.uShoreInfo.value.toArray()).toEqual([f.x0, f.step, f.count, SHORE_TEX_WIDTH]);
    expect(SHORE_GLSL).toContain('uniform highp sampler2D uShoreTex;');
    expect(SHORE_GLSL).toContain('uniform vec4 uShoreInfo;');
    expect(SHORE_GLSL).toContain('float seaShoreDistance(vec2 p)');
    expect(SHORE_GLSL).toContain('float seaShoreZ(float x)');
  });
});
