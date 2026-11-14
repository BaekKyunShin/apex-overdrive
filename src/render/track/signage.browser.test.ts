import { describe, expect, it } from 'vitest';
import { HOUSE_MARK, drawHouseLogo, type HouseMark } from './signage';

type Rgb = readonly [number, number, number];
const INK: Rgb = [11, 13, 17];
const PAPER: Rgb = [244, 245, 241];
const RED: Rgb = [255, 59, 48];
const MAGENTA: Rgb = [255, 0, 255];

const is = (d: Uint8ClampedArray, i: number, [r, g, b]: Rgb): boolean => Math.abs(d[i]! - r) + Math.abs(d[i + 1]! - g) + Math.abs(d[i + 2]! - b) < 12;

interface Drawn {
  /** 칸 안 픽셀(x, y는 칸 왼쪽 위 기준)이 그 색인가. */
  at(x: number, y: number, rgb: Rgb): boolean;
  /** 그 색 픽셀이 차지하는 범위(칸 좌표). 없으면 null. */
  bounds(rgb: Rgb): { x0: number; x1: number; y0: number; y1: number } | null;
  /** 칸 밖(캔버스 좌표)의 픽셀. */
  outside(x: number, y: number, rgb: Rgb): boolean;
}

/** 자홍색으로 채운 캔버스의 칸 [cx, cy, w, h]에 자사 상표를 그린다. */
function draw(mark: HouseMark, w: number, h: number, aspect: number, cap: number): Drawn {
  const [cx, cy] = [16, 8];
  const c = document.createElement('canvas');
  c.width = w + 32;
  c.height = h + 16;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.fillStyle = '#ff00ff';
  ctx.fillRect(0, 0, c.width, c.height);
  drawHouseLogo(ctx, [cx, cy, w, h], mark, { aspect, cap });
  const d = ctx.getImageData(0, 0, c.width, c.height).data;
  const idx = (x: number, y: number): number => (Math.round(y) * c.width + Math.round(x)) * 4;
  return {
    at: (x, y, rgb) => is(d, idx(cx + x, cy + y), rgb),
    outside: (x, y, rgb) => is(d, idx(x, y), rgb),
    bounds(rgb) {
      let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity];
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          if (!is(d, idx(cx + x, cy + y), rgb)) continue;
          x0 = Math.min(x0, x);
          x1 = Math.max(x1, x);
          y0 = Math.min(y0, y);
          y1 = Math.max(y1, y);
        }
      }
      return x1 < 0 ? null : { x0, x1: x1 + 1, y0, y1: y1 + 1 };
    },
  };
}

describe('drawHouseLogo — 아틀라스 칸에 그린 자사 상표', () => {
  // 방호벽·구조물 광고판: 512 × 128 칸을 4.8 : 1 판 기준으로. 출발 게이트 전광판: 1024 × 128 칸이 18 × 1.75m 판에.
  const CASES = [
    { name: '"APEX" 낱말(광고판)', mark: 'apex', w: 512, h: 128, aspect: 4.8, cap: 0.56 },
    { name: '가로 로고(게이트 전광판)', mark: 'horizontal', w: 1024, h: 128, aspect: 18 / 1.75, cap: 0.5 },
  ] as const;

  for (const k of CASES) {
    it(`${k.name}: 먹색 바탕 + 밝은 글자 + 빨간 삼각형, 칸 밖은 건드리지 않는다`, () => {
      const p = draw(k.mark, k.w, k.h, k.aspect, k.cap);
      for (const [x, y] of [
        [0, 0],
        [k.w - 1, 0],
        [0, k.h - 1],
        [k.w - 1, k.h - 1],
      ] as const)
        expect(p.at(x, y, INK)).toBe(true);
      expect(p.bounds(PAPER)).not.toBeNull();
      expect(p.bounds(RED)).not.toBeNull();
      expect(p.outside(15, 8 + k.h / 2, MAGENTA)).toBe(true);
      expect(p.outside(16 + k.w, 8 + k.h / 2, MAGENTA)).toBe(true);
      expect(p.outside(16 + k.w / 2, 7, MAGENTA)).toBe(true);
      expect(p.outside(16 + k.w / 2, 8 + k.h, MAGENTA)).toBe(true);
    });

    it(`${k.name}: 판에 붙으면 제 비율(칸 안에서는 그만큼 가로로 눌려 있다), 글자 높이 = 판 높이의 ${k.cap}배`, () => {
      const p = draw(k.mark, k.w, k.h, k.aspect, k.cap);
      const b = p.bounds(PAPER)!;
      const logo = HOUSE_MARK[k.mark];
      // 칸의 가로 1px = 판에서 (판 비율 ÷ 칸 비율)px.
      const stretch = k.aspect / (k.w / k.h);
      const [bw, bh] = [(b.x1 - b.x0) * stretch, b.y1 - b.y0];
      expect(bh / k.h).toBeCloseTo(k.cap, 1);
      expect(bw / bh / (logo.w / logo.h)).toBeCloseTo(1, 1);
      // 한가운데.
      expect((b.x0 + b.x1) / 2 / k.w).toBeCloseTo(0.5, 1);
      expect((b.y0 + b.y1) / 2 / k.h).toBeCloseTo(0.5, 1);
    });

    it(`${k.name}: 칸 양옆 5%는 먹색만(민판·구획 여백이 읽는 자리)`, () => {
      const p = draw(k.mark, k.w, k.h, k.aspect, k.cap);
      const b = p.bounds(PAPER)!;
      expect(b.x0).toBeGreaterThan(k.w * 0.05);
      expect(b.x1).toBeLessThan(k.w * 0.95);
      for (let y = 0; y < k.h; y += 8) {
        expect(p.at(k.w * 0.03, y, INK)).toBe(true);
        expect(p.at(k.w * 0.97, y, INK)).toBe(true);
      }
    });

    it(`${k.name}: 빨강은 A 속 삼각형 한 곳뿐(로고 왼쪽 끝 글자 안, 아래쪽)`, () => {
      const p = draw(k.mark, k.w, k.h, k.aspect, k.cap);
      const b = p.bounds(PAPER)!;
      const r = p.bounds(RED)!;
      const unit = (b.y1 - b.y0) / 100;
      const sx = (b.x1 - b.x0) / HOUSE_MARK[k.mark].w;
      // 삼각형: A 좌표 x 49.9~70.1, y 63~86.
      expect((r.x0 - b.x0) / sx).toBeGreaterThan(46);
      expect((r.x1 - b.x0) / sx).toBeLessThan(74);
      expect((r.y0 - b.y0) / unit).toBeGreaterThan(58);
      expect((r.y1 - b.y0) / unit).toBeLessThan(90);
    });
  }
});
