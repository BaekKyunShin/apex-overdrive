import { GLYPH, TRI, X_GLYPH, type Glyph, type LogoLayout, type LogoPaint } from './logo';

/**
 * 로고를 2D 캔버스에 그린다(트랙 간판 아틀라스). SVG(logo.ts의 logoSvg)와 같은 path 데이터, 같은 모양.
 * X의 겹침은 mask 대신 자르기로 낸다: 아래 획은 위 획 둘레의 띠를 뺀 자리에만 칠하고, 그 위에 위 획을 칠한다.
 */

const cache = new Map<string, Path2D>();

function path(d: string): Path2D {
  let p = cache.get(d);
  if (!p) {
    p = new Path2D(d);
    cache.set(d, p);
  }
  return p;
}

/** X의 아래 획이 칠해지는 자리: 계산 범위(box)에서 띠(cut)를 뺀 곳(evenodd로 자른다). */
function underClip(): Path2D {
  const [x, y, w, h] = X_GLYPH.box;
  return path(`M${x},${y} h${w} v${h} h${-w} Z ${X_GLYPH.cut}`);
}

/**
 * 로고(layout)를 그린다. (x, y) = 로고 왼쪽 위(px), scale = 로고 단위 1의 px 크기(대문자 높이 = 100 × scale).
 * 바탕은 그리지 않는다. 캔버스 상태(변환·자르기)는 되돌려 놓는다.
 */
export function paintLogo(ctx: CanvasRenderingContext2D, layout: LogoLayout, paint: LogoPaint, x = 0, y = 0, scale = 1): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  for (const row of layout.rows) {
    ctx.save();
    ctx.translate(row.x, row.y);
    ctx.scale(row.scale, row.scale);
    for (const g of row.word.letters) {
      ctx.save();
      ctx.translate(g.x, 0);
      ctx.fillStyle = paint.fg;
      if (g.ch === 'X') {
        ctx.save();
        ctx.clip(underClip(), 'evenodd');
        ctx.fill(path(X_GLYPH.under));
        ctx.restore();
        ctx.fill(path(X_GLYPH.over));
      } else {
        const glyph: Glyph = GLYPH[g.ch as keyof typeof GLYPH];
        ctx.fill(path(glyph.d), 'evenodd');
        if (glyph.extra) ctx.fill(path(glyph.extra));
        if (g.ch === 'A' && row.tri) {
          ctx.fillStyle = paint.red;
          ctx.fill(path(TRI));
        }
      }
      ctx.restore();
    }
    ctx.restore();
  }
  ctx.restore();
}
