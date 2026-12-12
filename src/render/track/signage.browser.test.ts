import { beforeAll, describe, expect, it } from 'vitest';
import { LOGO_SIZE } from '../../core/brand/logo';
import { loadLogoImage, logoImage } from '../../core/brand/logoImage';
import { HOUSE_CAP, drawHouseLogo, whenSignsReady } from './signage';

type Rgb = readonly [number, number, number];
const INK: Rgb = [11, 13, 17];
const MAGENTA: Rgb = [255, 0, 255];

const is = (d: Uint8ClampedArray, i: number, [r, g, b]: Rgb): boolean => Math.abs(d[i]! - r) + Math.abs(d[i + 1]! - g) + Math.abs(d[i + 2]! - b) < 12;
/** 로고의 크롬 글자·흰 GT: 밝은 무채색. */
const bright = (d: Uint8ClampedArray, i: number): boolean => d[i]! > 150 && d[i + 1]! > 150 && d[i + 2]! > 150 && Math.abs(d[i]! - d[i + 2]!) < 40;
/** 로고의 빨간 GT 판. */
const red = (d: Uint8ClampedArray, i: number): boolean => d[i]! > 150 && d[i + 1]! < 90 && d[i + 2]! < 90;
/** 로고 그림(그림자를 뺀 칠한 부분)이 차지하는 범위: 원본 좌표 x 6.5~789, y 0~251.4 (상자 798.98 × 260). */
const ART = { x0: 6.5, x1: 788.98, y0: 0, y1: 251.37 } as const;

type Box = { x0: number; x1: number; y0: number; y1: number };

interface Drawn {
  at(x: number, y: number, rgb: Rgb): boolean;
  /** 조건을 만족하는 칸 안 픽셀의 범위(칸 좌표). 없으면 null. */
  bounds(test: (d: Uint8ClampedArray, i: number) => boolean): Box | null;
  outside(x: number, y: number, rgb: Rgb): boolean;
}

/** 자홍색으로 채운 캔버스의 칸 [cx, cy, w, h]에 자사 상표를 그린다. */
function draw(w: number, h: number, aspect: number, cap: number): Drawn {
  const [cx, cy] = [16, 8];
  const c = document.createElement('canvas');
  c.width = w + 32;
  c.height = h + 16;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.fillStyle = '#ff00ff';
  ctx.fillRect(0, 0, c.width, c.height);
  drawHouseLogo(ctx, [cx, cy, w, h], { aspect, cap });
  const d = ctx.getImageData(0, 0, c.width, c.height).data;
  const idx = (x: number, y: number): number => (Math.round(y) * c.width + Math.round(x)) * 4;
  return {
    at: (x, y, rgb) => is(d, idx(cx + x, cy + y), rgb),
    outside: (x, y, rgb) => is(d, idx(x, y), rgb),
    bounds(test) {
      let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity];
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          if (!test(d, idx(cx + x, cy + y))) continue;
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

const union = (a: Box, b: Box): Box => ({ x0: Math.min(a.x0, b.x0), x1: Math.max(a.x1, b.x1), y0: Math.min(a.y0, b.y0), y1: Math.max(a.y1, b.y1) });

beforeAll(async () => {
  await loadLogoImage();
});

describe('drawHouseLogo — 아틀라스 칸에 그린 자사 상표(ALL OUT GT)', () => {
  // 방호벽·구조물 광고판: 512 × 128 칸을 4.8 : 1 판 기준으로. 출발 게이트 전광판: 1024 × 128 칸이 18 × 1.75m 판에. 처마 LED 띠: 512 × 64 칸이 4.2 × 0.44m 판에.
  const CASES = [
    { name: '광고판', w: 512, h: 128, aspect: 4.8 },
    { name: '게이트 전광판', w: 1024, h: 128, aspect: 18 / 1.75 },
    { name: '처마 LED 띠', w: 512, h: 64, aspect: 4.2 / 0.44 },
  ] as const;

  for (const k of CASES) {
    it(`${k.name}: 먹색 바탕 + 크롬 ALL OUT + 빨간 GT 판, 칸 밖은 건드리지 않는다`, () => {
      const p = draw(k.w, k.h, k.aspect, HOUSE_CAP);
      for (const [x, y] of [
        [0, 0],
        [k.w - 1, 0],
        [0, k.h - 1],
        [k.w - 1, k.h - 1],
      ] as const)
        expect(p.at(x, y, INK)).toBe(true);
      expect(p.bounds(bright)).not.toBeNull();
      expect(p.bounds(red)).not.toBeNull();
      expect(p.outside(15, 8 + k.h / 2, MAGENTA)).toBe(true);
      expect(p.outside(16 + k.w, 8 + k.h / 2, MAGENTA)).toBe(true);
      expect(p.outside(16 + k.w / 2, 7, MAGENTA)).toBe(true);
      expect(p.outside(16 + k.w / 2, 8 + k.h, MAGENTA)).toBe(true);
    });

    it(`${k.name}: 판에 붙으면 제 비율(칸 안에서는 그만큼 가로로 눌려 있다), 로고 높이 = 판 높이의 ${HOUSE_CAP}배, 한가운데`, () => {
      const p = draw(k.w, k.h, k.aspect, HOUSE_CAP);
      const b = union(p.bounds(bright)!, p.bounds(red)!);
      // 칸의 가로 1px = 판에서 (판 비율 ÷ 칸 비율)px.
      const stretch = k.aspect / (k.w / k.h);
      const [bw, bh] = [(b.x1 - b.x0) * stretch, b.y1 - b.y0];
      const artH = ((ART.y1 - ART.y0) / LOGO_SIZE.h) * HOUSE_CAP * k.h;
      expect(bh / artH).toBeCloseTo(1, 1);
      expect(bw / bh / ((ART.x1 - ART.x0) / (ART.y1 - ART.y0))).toBeCloseTo(1, 1);
      expect((b.x0 + b.x1) / 2 / k.w).toBeCloseTo(0.5, 1);
      expect((b.y0 + b.y1) / 2 / k.h).toBeCloseTo(0.5, 1);
    });

    it(`${k.name}: 칸 양옆 5%는 먹색만(민판·구획 여백이 읽는 자리)`, () => {
      const p = draw(k.w, k.h, k.aspect, HOUSE_CAP);
      const b = union(p.bounds(bright)!, p.bounds(red)!);
      expect(b.x0).toBeGreaterThan(k.w * 0.05);
      expect(b.x1).toBeLessThan(k.w * 0.95);
      for (let y = 0; y < k.h; y += 8) {
        expect(p.at(k.w * 0.03, y, INK)).toBe(true);
        expect(p.at(k.w * 0.97, y, INK)).toBe(true);
      }
    });

    it(`${k.name}: 뒤집히지 않는다 — 빨간 GT 판은 오른쪽, 크롬 ALL OUT은 왼쪽`, () => {
      const p = draw(k.w, k.h, k.aspect, HOUSE_CAP);
      const r = p.bounds(red)!;
      const all = union(p.bounds(bright)!, r);
      expect(r.x0).toBeGreaterThan((all.x0 + all.x1) / 2);
      expect(all.x0).toBeLessThan(r.x0 - (all.x1 - all.x0) * 0.3);
    });
  }
});

describe('whenSignsReady', () => {
  it('간판 글꼴이 오면 한 번, 로고 그림이 오면 한 번 다시 그리기를 부른다(한쪽이 늦거나 실패해도 다른 쪽은 그려진다)', async () => {
    const seen: boolean[] = [];
    await new Promise<void>((done) => {
      whenSignsReady(() => {
        seen.push(logoImage() !== null);
        if (seen.length === 2) done();
      });
    });
    expect(seen).toHaveLength(2);
    expect(seen).toContain(true);
  });
});
