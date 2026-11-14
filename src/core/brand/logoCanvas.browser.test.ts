import { describe, expect, it } from 'vitest';
import { LOGO_COLORS, LOGO_INK, apexLayout, horizontalLayout, logoSvg, stackedLayout, type LogoLayout } from './logo';
import { paintLogo } from './logoCanvas';

const DARK = LOGO_COLORS.dark;
const INK: [number, number, number] = [11, 13, 17];
const PAPER: [number, number, number] = [244, 245, 241];
const RED: [number, number, number] = [255, 59, 48];

function canvas(w: number, h: number): CanvasRenderingContext2D {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.fillStyle = LOGO_INK;
  ctx.fillRect(0, 0, w, h);
  return ctx;
}

/** 로고 단위 1 = scale px로, 여백 pad(로고 단위)를 두고 캔버스에 직접 그린다. */
function painted(layout: LogoLayout, scale: number, pad: number): CanvasRenderingContext2D {
  const ctx = canvas(Math.round((layout.w + pad * 2) * scale), Math.round((layout.h + pad * 2) * scale));
  paintLogo(ctx, layout, DARK, pad * scale, pad * scale, scale);
  return ctx;
}

/** 같은 로고의 SVG를 브라우저가 그린 결과. */
async function rasterized(layout: LogoLayout, scale: number, pad: number): Promise<CanvasRenderingContext2D> {
  const ctx = canvas(Math.round((layout.w + pad * 2) * scale), Math.round((layout.h + pad * 2) * scale));
  const img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(logoSvg(layout, { ...DARK, pad }))}`;
  await img.decode();
  ctx.drawImage(img, 0, 0, ctx.canvas.width, ctx.canvas.height);
  return ctx;
}

function pixels(ctx: CanvasRenderingContext2D): Uint8ClampedArray {
  return ctx.getImageData(0, 0, ctx.canvas.width, ctx.canvas.height).data;
}

function near(ctx: CanvasRenderingContext2D, x: number, y: number, rgb: [number, number, number]): boolean {
  const d = ctx.getImageData(Math.round(x), Math.round(y), 1, 1).data;
  return Math.abs(d[0]! - rgb[0]) + Math.abs(d[1]! - rgb[1]) + Math.abs(d[2]! - rgb[2]) < 12;
}

describe('paintLogo (캔버스) — SVG와 같은 모양', () => {
  for (const [name, layout] of [
    ['세로', stackedLayout()],
    ['가로', horizontalLayout()],
    ['APEX', apexLayout()],
  ] as const) {
    it(`${name} 로고: 브라우저가 그린 SVG와 가장자리 번짐 말고는 같다`, async () => {
      const scale = name === '가로' ? 1 : 2;
      const a = pixels(painted(layout, scale, 10));
      const b = pixels(await rasterized(layout, scale, 10));
      expect(a.length).toBe(b.length);
      let sum = 0;
      let far = 0;
      for (let i = 0; i < a.length; i += 4) {
        const d = Math.max(Math.abs(a[i]! - b[i]!), Math.abs(a[i + 1]! - b[i + 1]!), Math.abs(a[i + 2]! - b[i + 2]!));
        sum += d;
        if (d > 96) far++;
      }
      const n = a.length / 4;
      // 평균 차이 1/255 미만, 크게 다른 픽셀은 만에 하나꼴 미만(획이 빠지거나 어긋나면 수천 픽셀이 다르다).
      expect(sum / n).toBeLessThan(1);
      expect(far / n).toBeLessThan(1e-4);
    });
  }

  it('X: 위로 지나가는 획은 이어지고, 아래 획은 그 양옆에서 끊긴다', () => {
    const s = 4;
    const ctx = painted(apexLayout(), s, 0);
    // X의 왼쪽 끝 = 369(APEX 안). X 좌표 (x, y) → 캔버스.
    const at = (x: number, y: number, rgb: [number, number, number]): boolean => near(ctx, (369 + x) * s, y * s, rgb);
    // y = 30: 아래 획(＼) 24~48 → 틈 48~56 → 위 획(／) 56~92.
    expect(at(36, 30, PAPER)).toBe(true);
    expect(at(52, 30, INK)).toBe(true);
    expect(at(74, 30, PAPER)).toBe(true);
    // y = 70: 위 획 24~60 → 틈 60~68 → 아래 획 68~92.
    expect(at(42, 70, PAPER)).toBe(true);
    expect(at(64, 70, INK)).toBe(true);
    expect(at(80, 70, PAPER)).toBe(true);
    // 가운데는 위 획.
    expect(at(58, 50, PAPER)).toBe(true);
    // 글자 밖.
    expect(at(58, 6, INK)).toBe(true);
  });

  it('A 속에 빨간 삼각형, P는 구멍이 뚫린다', () => {
    const s = 4;
    const ctx = painted(apexLayout(), s, 0);
    expect(near(ctx, 60 * s, 20 * s, PAPER)).toBe(true);
    expect(near(ctx, 60 * s, 52 * s, INK)).toBe(true);
    expect(near(ctx, 60 * s, 78 * s, RED)).toBe(true);
    // P의 왼쪽 끝 = 127: 기둥(17, 50) · 구멍(60, 33) · 활(100, 33).
    expect(near(ctx, (127 + 17) * s, 50 * s, PAPER)).toBe(true);
    expect(near(ctx, (127 + 60) * s, 33 * s, INK)).toBe(true);
    expect(near(ctx, (127 + 100) * s, 33 * s, PAPER)).toBe(true);
  });

  it('tri가 꺼진 줄에는 삼각형을 그리지 않고, 그린 뒤 캔버스 상태를 되돌린다', () => {
    const layout = apexLayout();
    layout.rows[0]!.tri = false;
    const ctx = painted(layout, 4, 0);
    expect(near(ctx, 60 * 4, 78 * 4, INK)).toBe(true);
    // 변환·자르기가 남지 않는다.
    ctx.fillStyle = '#ff3b30';
    ctx.fillRect(0, 0, 4, 4);
    expect(near(ctx, 1, 1, RED)).toBe(true);
    expect(ctx.getTransform().isIdentity).toBe(true);
  });
});
