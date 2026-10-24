import { describe, expect, it } from 'vitest';
import { dirToEquirectUv, equirectUvToDir, findSun, percentileLuminance } from './equirect';

describe('정방형(equirect) 좌표', () => {
  it('방향 → uv → 방향이 되돌아온다', () => {
    for (const d of [
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, -1],
      [0.3, 0.5, -0.8],
      [-0.6, -0.2, 0.7],
    ] as const) {
      const n = Math.hypot(d[0], d[1], d[2]);
      const [u, v] = dirToEquirectUv(d[0] / n, d[1] / n, d[2] / n);
      const back = equirectUvToDir(u, v);
      expect(back[0]).toBeCloseTo(d[0] / n, 6);
      expect(back[1]).toBeCloseTo(d[1] / n, 6);
      expect(back[2]).toBeCloseTo(d[2] / n, 6);
    }
  });

  it('three.js equirectUv와 같은 규칙: +x는 u=0.5, 위(+y)는 v=1', () => {
    expect(dirToEquirectUv(1, 0, 0)).toEqual([0.5, 0.5]);
    expect(dirToEquirectUv(0, 1, 0)[1]).toBeCloseTo(1);
    // +z는 u = 0.75 (atan2(z, x) = π/2)
    expect(dirToEquirectUv(0, 0, 1)[0]).toBeCloseTo(0.75);
  });
});

describe('findSun', () => {
  it('가장 밝은 점의 방향을 태양으로 찾는다', () => {
    const w = 64;
    const h = 32;
    const data = new Float32Array(w * h * 4).fill(0.2);
    // 행 0이 맨 위(v=1). 태양을 행 8, 열 40에 둔다.
    const row = 8;
    const col = 40;
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        const o = ((row + dy) * w + col + dx) * 4;
        data[o] = data[o + 1] = data[o + 2] = 500;
      }
    const sun = findSun(data, w, h);
    const expected = equirectUvToDir((col + 0.5) / w, 1 - (row + 0.5) / h);
    const dot = sun.dir[0] * expected[0] + sun.dir[1] * expected[1] + sun.dir[2] * expected[2];
    expect(dot).toBeGreaterThan(0.995);
    expect(sun.elevationDeg).toBeGreaterThan(30);
  });
});

describe('percentileLuminance', () => {
  it('위쪽 반구에서 지정 백분위 밝기를 돌려준다(태양 몇 픽셀은 무시)', () => {
    const w = 10;
    const h = 10;
    const data = new Float32Array(w * h * 4);
    for (let i = 0; i < w * h; i++) data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = 1 + (i % 10) * 0.1;
    data[0] = data[1] = data[2] = 1000; // 태양
    const p = percentileLuminance(data, w, h, 0.95);
    expect(p).toBeGreaterThan(1.7);
    expect(p).toBeLessThan(2.0);
  });
});
