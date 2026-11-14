/**
 * APEX OVERDRIVE 로고 — 글꼴 없이 전부 직접 그린 글자(대문자 높이 100 기준의 SVG path).
 * 메뉴(SVG)·트랙 간판(캔버스, logoCanvas.ts)·내보내기(scripts/assets/brand.mjs)가 이 좌표를 같이 쓴다.
 * 모양(좌표·간격·비례·색)은 확정된 디자인이다: 여기 숫자를 고치면 로고가 바뀐다.
 * 스크립트가 node로 바로 읽으므로 다른 모듈을 import하지 않는다.
 */

/** 대문자 높이(모든 좌표의 기준). */
export const CAP_H = 100;

export interface Glyph {
  /** 글자 폭. */
  w: number;
  /** 몸통(구멍은 evenodd로 뚫는다). */
  d: string;
  /** 몸통과 따로 칠하는 획(R의 다리). */
  extra?: string;
}

export const GLYPH = {
  A: { w: 120, d: 'M0,100 L44,0 L76,0 L120,100 L86,100 L60,40.9 L34,100 Z' },
  P: { w: 113, d: 'M0,0 H80 A33,33 0 0 1 80,66 H34 V100 H0 Z M34,22 H78 A11,11 0 0 1 78,44 H34 Z' },
  E: { w: 104, d: 'M0,0 H104 L94.3,22 H34 V39 H92 L82.3,61 H34 V78 H104 L94.3,100 H0 Z' },
  O: { w: 118, d: 'M50,0 H68 A50,50 0 0 1 68,100 H50 A50,50 0 0 1 50,0 Z M50,22 H68 A16,28 0 0 1 68,78 H50 A16,28 0 0 1 50,22 Z' },
  V: { w: 120, d: 'M0,0 L34,0 L60,59.1 L86,0 L120,0 L76,100 L44,100 Z' },
  R: { w: 116, d: 'M0,0 H80 A33,33 0 0 1 80,66 H34 V100 H0 Z M34,22 H78 A11,11 0 0 1 78,44 H34 Z', extra: 'M52,60 L90,60 L116,100 L79,100 Z' },
  D: { w: 112, d: 'M0,0 H62 A50,50 0 0 1 62,100 H0 Z M34,22 H62 A16,28 0 0 1 62,78 H34 Z' },
  I: { w: 34, d: 'M0,0 H34 V100 H0 Z' },
} as const satisfies Record<string, Glyph>;

/** A 속 빨간 삼각형 = 코너의 정점(A 글자 좌표). */
export const TRI = 'M60,63 L70.1,86 L49.9,86 Z';

/**
 * X: 한 획(over, ／)이 다른 획(under, ＼) 위로 지나간다.
 * 아래 획은 위 획보다 양옆 8씩 넓은 띠(cut)만큼 끊긴다. box = 끊는 계산이 미치는 범위 [x, y, 폭, 높이].
 */
export const X_GLYPH = {
  w: 116,
  under: 'M0,0 L36,0 L116,100 L80,100 Z',
  over: 'M0,100 L36,100 L116,0 L80,0 Z',
  cut: 'M-8,100 L44,100 L124,0 L72,0 Z',
  box: [-10, -5, 140, 110],
} as const;

/** 글자 쌍별 간격. */
export const KERN_APEX: Readonly<Record<string, number>> = { AP: 7, PE: 13, EX: 12 };
export const KERN_OVER: Readonly<Record<string, number>> = { OV: 4, VE: 6, ER: 14, RD: 10, DR: 12, RI: 12, IV: 8 };
/** 쌍별 간격이 없을 때의 간격: APEX 12, OVERDRIVE 14. */
const GAP_APEX = 12;
const GAP_OVER = 14;
/** 가로 로고에서 두 낱말 사이. */
const WORD_GAP = 46;

export interface LogoPaint {
  /** 글자 색. */
  fg: string;
  /** 삼각형 색. */
  red: string;
}

/** dark = 어두운 바탕 위(밝은 글자), light = 밝은 바탕 위(먹색 글자). */
export const LOGO_COLORS = {
  dark: { fg: '#f4f5f1', red: '#ff3b30' },
  light: { fg: '#0b0d11', red: '#e5261b' },
} as const satisfies Record<string, LogoPaint>;

/** 먹색 바탕(아이콘·트랙 간판). */
export const LOGO_INK = '#0b0d11';

export const LOGO_NAME = 'APEX OVERDRIVE';

export interface PlacedGlyph {
  ch: string;
  /** 글자 왼쪽 끝. */
  x: number;
}

export interface WordLayout {
  w: number;
  letters: PlacedGlyph[];
}

function glyphWidth(ch: string): number {
  if (ch === 'X') return X_GLYPH.w;
  const g = (GLYPH as Record<string, Glyph>)[ch];
  if (!g) throw new Error(`logo: no glyph for "${ch}"`);
  return g.w;
}

/** 낱말의 글자 자리와 폭(높이 100). kern = 글자 쌍별 간격, gap = 그 밖의 간격. */
export function layoutWord(text: string, kern: Readonly<Record<string, number>> = {}, gap = GAP_APEX): WordLayout {
  let x = 0;
  const letters: PlacedGlyph[] = [];
  [...text].forEach((ch, i) => {
    if (i > 0) x += kern[text[i - 1]! + ch] ?? gap;
    letters.push({ ch, x });
    x += glyphWidth(ch);
  });
  return { w: x, letters };
}

export interface LogoRow {
  /** 줄의 왼쪽 위(로고 좌표)와 배율. */
  x: number;
  y: number;
  scale: number;
  word: WordLayout;
  /** A 속에 삼각형을 그린다. */
  tri: boolean;
}

export interface LogoLayout {
  w: number;
  h: number;
  rows: LogoRow[];
}

const apexWord = (): WordLayout => layoutWord('APEX', KERN_APEX, GAP_APEX);
const overWord = (): WordLayout => layoutWord('OVERDRIVE', KERN_OVER, GAP_OVER);

/** 세로 로고(두 줄, 기본): 큰 APEX 아래 작은 OVERDRIVE를 넓게 벌려 첫 줄 폭에 맞춘다. */
export function stackedLayout({ scale2 = 0.37, gapY = 21 }: { scale2?: number; gapY?: number } = {}): LogoLayout {
  const a = apexWord();
  const base = overWord();
  // 남는 폭을 글자 사이 8곳에 고르게 나눈다.
  const extra = (a.w / scale2 - base.w) / (base.letters.length - 1);
  const o: WordLayout = { w: a.w / scale2, letters: base.letters.map((g, i) => ({ ch: g.ch, x: g.x + extra * i })) };
  return {
    w: a.w,
    h: CAP_H + gapY + CAP_H * scale2,
    rows: [
      { x: 0, y: 0, scale: 1, word: a, tri: true },
      { x: 0, y: CAP_H + gapY, scale: scale2, word: o, tri: false },
    ],
  };
}

/** 가로 로고(한 줄): APEX + 46 + OVERDRIVE, 같은 높이. */
export function horizontalLayout(): LogoLayout {
  const a = apexWord();
  const o = overWord();
  return {
    w: a.w + WORD_GAP + o.w,
    h: CAP_H,
    rows: [
      { x: 0, y: 0, scale: 1, word: a, tri: true },
      { x: a.w + WORD_GAP, y: 0, scale: 1, word: o, tri: false },
    ],
  };
}

/** "APEX" 낱말만(삼각형 포함): 좁은 자사 광고판용. */
export function apexLayout(): LogoLayout {
  const a = apexWord();
  return { w: a.w, h: CAP_H, rows: [{ x: 0, y: 0, scale: 1, word: a, tri: true }] };
}

/** 아이콘(정사각 200): A + 삼각형. A의 왼쪽 위 자리와 둥근 사각 바탕의 반지름(변의 배수). */
export const ICON = { size: 200, x: 40, y: 50, radius: 0.235 } as const;

export interface LogoSvgOptions extends LogoPaint {
  /** 사방 여백(로고 단위). */
  pad?: number;
  /** X의 mask id. 없으면 만들 때마다 새 id(한 문서에 여럿 넣어도 겹치지 않는다). 내보내는 파일은 정해 준다. */
  id?: string;
  /** 연출용 이름표: 줄 `lg-row`(data-row = 줄 번호), 글자 `lg-ch`(--i = 줄 안 순번), 삼각형 `lg-tri`. 이름표는 변환 없는 묶음에 붙는다(CSS transform을 걸 수 있다). */
  parts?: boolean;
  /** 읽어 줄 이름. null이면 장식(aria-hidden) — 이름을 가진 요소 안에 넣을 때. 기본 "APEX OVERDRIVE". */
  label?: string | null;
}

/** 소수 여섯째 자리까지(-0은 0): 원본 좌표와 래스터 결과가 같아지는 자릿수. */
const num = (v: number): string => String(Math.round(v * 1e6) / 1e6 || 0);

let uid = 0;

function wrapSvg(viewBox: string, body: string, label: string | null | undefined): string {
  const a11y = label === null ? 'aria-hidden="true"' : `role="img" aria-label="${label ?? LOGO_NAME}"`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" ${a11y}>${body}</svg>`;
}

function xSvg(fg: string, id: string): string {
  const [bx, by, bw, bh] = X_GLYPH.box;
  const box = `x="${bx}" y="${by}" width="${bw}" height="${bh}"`;
  return (
    `<mask id="${id}" maskUnits="userSpaceOnUse" ${box}><rect ${box} fill="#fff"/><path d="${X_GLYPH.cut}" fill="#000"/></mask>` +
    `<path d="${X_GLYPH.under}" fill="${fg}" mask="url(#${id})"/><path d="${X_GLYPH.over}" fill="${fg}"/>`
  );
}

/** 로고(layout)를 SVG 글자로. 바탕은 그리지 않는다. */
export function logoSvg(layout: LogoLayout, o: LogoSvgOptions): string {
  const pad = o.pad ?? 0;
  let masks = 0;
  const maskId = (): string => {
    const k = masks++;
    if (o.id === undefined) return `apx${uid++}`;
    return k === 0 ? o.id : `${o.id}-${k}`;
  };
  let body = '';
  layout.rows.forEach((row, r) => {
    let s = '';
    row.word.letters.forEach((g, i) => {
      const at = `transform="translate(${num(g.x)},0)"`;
      let ch: string;
      if (g.ch === 'X') ch = `<g ${at}>${xSvg(o.fg, maskId())}</g>`;
      else {
        const glyph: Glyph = GLYPH[g.ch as keyof typeof GLYPH];
        ch = `<path ${at} d="${glyph.d}" fill="${o.fg}" fill-rule="evenodd"/>`;
        if (glyph.extra) ch += `<path ${at} d="${glyph.extra}" fill="${o.fg}"/>`;
      }
      const tri = g.ch === 'A' && row.tri ? `<path ${at} d="${TRI}" fill="${o.red}"/>` : '';
      s += o.parts ? `<g class="lg-ch" style="--i:${i}">${ch}</g>${tri && `<g class="lg-tri">${tri}</g>`}` : ch + tri;
    });
    if (o.parts) s = `<g class="lg-row" data-row="${r}">${s}</g>`;
    const moved = row.x !== 0 || row.y !== 0 || row.scale !== 1;
    body += moved ? `<g transform="translate(${num(row.x)},${num(row.y)})${row.scale !== 1 ? ` scale(${num(row.scale)})` : ''}">${s}</g>` : s;
  });
  return wrapSvg(`${num(-pad)} ${num(-pad)} ${num(layout.w + pad * 2)} ${num(layout.h + pad * 2)}`, body, o.label);
}

export function stackedSvg(o: LogoSvgOptions): string {
  return logoSvg(stackedLayout(), o);
}

export function horizontalSvg(o: LogoSvgOptions): string {
  return logoSvg(horizontalLayout(), o);
}

export interface IconSvgOptions extends LogoPaint {
  /** 둥근 사각 바탕색. 없으면 바탕을 그리지 않는다. */
  bg?: string;
  /** 모서리 반지름 ÷ 변. 기본 0.235. */
  radius?: number;
  label?: string | null;
}

/** 아이콘(정사각): A + 삼각형. */
export function iconSvg({ fg, red, bg, radius = ICON.radius, label }: IconSvgOptions): string {
  const s = ICON.size;
  const plate = bg ? `<rect x="0" y="0" width="${s}" height="${s}" rx="${num(s * radius)}" fill="${bg}"/>` : '';
  return wrapSvg(`0 0 ${s} ${s}`, `${plate}<g transform="translate(${ICON.x},${ICON.y})"><path d="${GLYPH.A.d}" fill="${fg}"/><path d="${TRI}" fill="${red}"/></g>`, label);
}
