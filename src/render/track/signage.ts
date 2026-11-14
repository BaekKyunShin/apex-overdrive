import { apexCurve, type ApexCurve, type Pt } from '../../ui/kit/apexLine';

/**
 * 트랙 간판 공용: 가상 후원사 목록과 자사(APEX OVERDRIVE) 상표.
 * 자사 간판은 UI 로고와 같은 곧은 워드마크 + 에이펙스 라인(얇은 곡선 + 빨간 정점 점)이다.
 * 배치 계산은 순수 함수, 그리기는 캔버스(아틀라스 칸 하나에 그린다).
 */

/** UI 토큰(src/ui/kit/tokens.css)과 같은 값: --ink · --paper · --redline. 빨강은 정점 점에만 쓴다. */
export const HOUSE = { ink: '#0b0d11', paper: '#f4f5f1', redline: '#ff3b30' } as const;

/** 워드마크 글꼴(UI의 --font-wide). */
export const WORDMARK_FONT = '"Zalando Sans SemiExpanded Variable", "Helvetica Neue", Arial, sans-serif';
export const WORDMARK_WEIGHT = 700;
/** 다른 후원사·시설 간판 글꼴. */
export const SIGN_FONT = '"Saira Variable", "Arial Black", sans-serif';
/** 중계 화면·계시판 숫자 글꼴(UI의 --font-num). */
export const NUM_FONT = '"Barlow Semi Condensed", "Arial Narrow", Arial, sans-serif';

/** 워드마크 글꼴의 대문자 높이 ÷ 글자 크기. */
export const CAP = 0.714;

export interface Sponsor {
  text: string;
  bg: string;
  fg: string;
  /** 판 아래 색 띠. */
  accent?: string;
  /** 자사: 먹색 바탕 + 곧은 워드마크 + 에이펙스 라인(drawLockup). 나머지는 남의 상표라 기울임·원색 그대로 둔다. */
  house?: boolean;
}

/** 가상 후원사(방호벽 광고판·구조물 간판 공용, 순서 = 아틀라스 칸 번호). */
export const SPONSORS: readonly Sponsor[] = [
  { text: 'APEX', bg: HOUSE.ink, fg: HOUSE.paper, house: true },
  { text: 'NEON CORE', bg: '#0b0d12', fg: '#34e0ff' },
  { text: 'VOLTA', bg: '#f5f5f2', fg: '#101318', accent: '#ffc542' },
  { text: 'HELIX TYRES', bg: '#ffc800', fg: '#111111' },
  { text: 'KAIROS', bg: '#1a2a6c', fg: '#ffffff' },
  { text: 'ORBITAL', bg: '#111418', fg: '#ff2a3c' },
  { text: 'TURBO-X', bg: '#2fe07a', fg: '#0b0d12' },
  { text: 'SKYWAY', bg: '#ffffff', fg: '#1d4ed8' },
];

/** 자사 판의 칸 번호. */
export const HOUSE_SPONSOR = SPONSORS.findIndex((s) => s.house);

export interface Box {
  w: number;
  h: number;
}

/**
 * 아틀라스 칸(cellW × cellH px)이 가로세로 비 boardAspect인 판에 늘어나 붙을 때,
 * 판 위에서 글자가 제 비율로 보이려면 칸 안에서 가로를 몇 배로 눌러 그려야 하는지.
 */
export function squeezeFor(cellW: number, cellH: number, boardAspect: number): number {
  return cellW / cellH / boardAspect;
}

/**
 * 가로 상표의 모양(글자 크기 1 기준, 원점 = 마크 상자 왼쪽 · 대문자 윗선).
 * UI 메인 화면의 작은 상표(src/ui/menu/screens/main.ts: 44 × 26 마크 + 간격 12 + 글자 20)를 그대로 옮긴 값이다.
 */
const MARK = {
  from: { x: 1.5 / 20, y: -0.016 },
  apex: { x: 33 / 20, y: 0.109 },
  to: { x: 40.5 / 20, y: 0.934 },
  /** 글자가 시작하는 곳(마크 상자 44 + 간격 12). */
  advance: 56 / 20,
  stroke: 2 / 20,
  dot: 3 / 20,
} as const;

/** 잉크가 닿는 범위(글자 크기 1 기준): 위(곡선 시작·정점 점 중 높은 쪽) ~ 아래(곡선 끝). */
const INK_TOP = Math.min(MARK.from.y - MARK.stroke / 2, MARK.apex.y - MARK.dot);
const INK_BOTTOM = MARK.to.y + MARK.stroke / 2;
const INK_LEFT = MARK.from.x - MARK.stroke / 2;

export interface Label {
  fontSize: number;
  /** 글자 왼쪽 끝 x, 기준선 y. */
  textX: number;
  baseline: number;
}

export interface Lockup extends Label {
  /** 마크 왼쪽 끝 ~ 글자 오른쪽 끝. */
  width: number;
  curve: ApexCurve;
  apex: Pt;
  stroke: number;
  dot: number;
}

export interface LockupOptions {
  /** 대문자 높이 ÷ 판 높이(자리가 모자라면 더 작아진다). 기본 0.44. */
  cap?: number;
  /** 상표 전체 폭 ÷ 판 폭의 상한. 기본 0.9. */
  fill?: number;
}

/**
 * 가로 상표(에이펙스 라인 마크 + 워드마크)를 판 가운데에 놓는다.
 * textEm = 글자 폭 ÷ 글자 크기(캔버스로 잰 값). 좌표는 판 왼쪽 위가 원점.
 */
export function lockupLayout(box: Box, textEm: number, opts: LockupOptions = {}): Lockup {
  const cap = opts.cap ?? 0.44;
  const fill = opts.fill ?? 0.9;
  const span = MARK.advance - INK_LEFT + textEm;
  // 위아래로 판 높이의 3%씩은 비운다.
  const fs = Math.min((cap * box.h) / CAP, (fill * box.w) / span, (0.94 * box.h) / (INK_BOTTOM - INK_TOP));
  const width = span * fs;
  const x0 = (box.w - width) / 2 - INK_LEFT * fs;
  // 대문자 상자를 세로 가운데에 두되(꼬리가 아래로 나가므로 살짝 올린다) 잉크가 판 안에 들게 민다.
  const pad = 0.03 * box.h;
  const capTop = Math.min(Math.max((box.h - CAP * fs) / 2 - 0.04 * fs, pad - INK_TOP * fs), box.h - pad - INK_BOTTOM * fs);
  const at = (p: Pt): Pt => ({ x: x0 + p.x * fs, y: capTop + p.y * fs });
  const apex = at(MARK.apex);
  return {
    fontSize: fs,
    textX: x0 + MARK.advance * fs,
    baseline: capTop + CAP * fs,
    width,
    // UI 로고와 같은 곡선: 길고 곧은 진입 뒤 정점에서 꺾여 나간다.
    curve: apexCurve(at(MARK.from), apex, at(MARK.to), { entry: { x: 1, y: 0.02 }, exit: { x: 0.3, y: 1 }, tension: 0.5, apexTension: 0.2 }),
    apex,
    stroke: MARK.stroke * fs,
    dot: MARK.dot * fs,
  };
}

/** 마크 없는 곧은 글자 한 줄(시설 간판)을 판 가운데에 놓는다. 기본: 대문자 높이 = 판 높이의 0.4, 폭 상한 0.9. */
export function labelLayout(box: Box, textEm: number, opts: LockupOptions = {}): Label {
  const fs = Math.min(((opts.cap ?? 0.4) * box.h) / CAP, ((opts.fill ?? 0.9) * box.w) / textEm);
  return { fontSize: fs, textX: (box.w - textEm * fs) / 2, baseline: (box.h + CAP * fs) / 2 };
}

export interface BoardTile {
  /** 판 위 구간(0~1, y는 아래가 0). */
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  /** 칸 안 구간(0~1, v는 아래가 0). */
  u0: number;
  u1: number;
  v0: number;
  v1: number;
}

/**
 * 가로세로 비 boardAspect인 판에 칸(cellAspect)을 제 비율로 붙이는 조각들(늘 좌우·상하 대칭).
 * 판이 더 길쭉하면 가운데 조각 + 양옆 민판, 더 뭉툭하면 가운데 띠 + 위아래 민판. 민판은 칸 가장자리 한 줄을 늘여 쓴다.
 * margin = 칸 양옆에서 쓰지 않는 폭(멀리서 밉맵이 옆 칸과 섞이는 자리)이자 민판이 읽는 줄의 위치.
 */
export function boardTiles(boardAspect: number, cellAspect: number, margin = 0.03): BoardTile[] {
  const [u0, u1] = [margin, 1 - margin];
  const used = cellAspect * (u1 - u0);
  const full = { x0: 0, x1: 1, y0: 0, y1: 1, u0, u1, v0: 0, v1: 1 };
  const side = (1 - Math.min(used / boardAspect, boardAspect / used)) / 2;
  if (side < 1e-9) return [full];
  if (boardAspect > used) {
    return [
      { ...full, x1: side, u1: u0 },
      { ...full, x0: side, x1: 1 - side },
      { ...full, x0: 1 - side, u0: u1 },
    ];
  }
  return [
    { ...full, y1: side, v0: margin, v1: margin },
    { ...full, y0: side, y1: 1 - side },
    { ...full, y0: 1 - side, v0: 1 - margin, v1: 1 - margin },
  ];
}

/**
 * 긴 판(가로세로 비 pitchAspect)을 tiles구획으로 나눠 구획마다 칸을 한 번씩 놓을 때,
 * 칸이 제 비율로 보이는 구획 안 확대율(1이면 칸이 구획을 꽉 채운다).
 */
export function tileZoom(pitchAspect: number, cellAspect: number, tiles: number): number {
  return pitchAspect / (cellAspect * tiles);
}

/** 판 가로 위치 u(0~1) → 칸 가로 좌표. 구획 가운데에 칸을 놓고 그 바깥은 칸 가장자리(inset)로 고정한다(셰이더와 같은 식). */
export function tileU(u: number, tiles: number, zoom: number, inset = 0): number {
  const t = u * tiles - Math.floor(u * tiles);
  return Math.min(1 - inset, Math.max(inset, (t - 0.5) * zoom + 0.5));
}

type Rect = readonly [number, number, number, number];

/** 칸 [x, y, w, h]을 바탕색으로 칠하고, 판 비율(aspect)에 맞춰 가로를 누른 좌표계(원점 = 칸 왼쪽 위)에서 그린다. */
function inCell(ctx: CanvasRenderingContext2D, [x, y, w, h]: Rect, aspect: number | undefined, bg: string, paint: (box: Box) => void): void {
  const s = aspect ? squeezeFor(w, h, aspect) : 1;
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.fillStyle = bg;
  ctx.fillRect(x, y, w, h);
  ctx.translate(x, y);
  ctx.scale(s, 1);
  paint({ w: w / s, h });
  ctx.restore();
}

/** 워드마크 글꼴로 쓴 글자의 폭 ÷ 글자 크기. */
function wordmarkEm(ctx: CanvasRenderingContext2D, text: string): number {
  ctx.font = `${WORDMARK_WEIGHT} 100px ${WORDMARK_FONT}`;
  return ctx.measureText(text).width / 100;
}

function fillWordmark(ctx: CanvasRenderingContext2D, text: string, l: Label, color: string): void {
  ctx.font = `${WORDMARK_WEIGHT} ${l.fontSize}px ${WORDMARK_FONT}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = color;
  ctx.fillText(text, l.textX, l.baseline);
}

export interface LockupDraw extends LockupOptions {
  /** 칸이 붙는 판의 가로세로 비. 없으면 칸과 같다(누르지 않음). */
  aspect?: number;
}

/** 아틀라스 칸에 자사 상표를 그린다: 먹색 바탕 + 밝은 워드마크 + 에이펙스 라인 + 빨간 정점 점. */
export function drawLockup(ctx: CanvasRenderingContext2D, rect: Rect, text: string, o: LockupDraw = {}): void {
  inCell(ctx, rect, o.aspect, HOUSE.ink, (box) => {
    const l = lockupLayout(box, wordmarkEm(ctx, text), o);
    fillWordmark(ctx, text, l, HOUSE.paper);
    const [a, b] = l.curve.segments;
    ctx.strokeStyle = HOUSE.paper;
    ctx.lineWidth = l.stroke;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(a.p0.x, a.p0.y);
    ctx.bezierCurveTo(a.p1.x, a.p1.y, a.p2.x, a.p2.y, a.p3.x, a.p3.y);
    ctx.bezierCurveTo(b.p1.x, b.p1.y, b.p2.x, b.p2.y, b.p3.x, b.p3.y);
    ctx.stroke();
    ctx.fillStyle = HOUSE.redline;
    ctx.beginPath();
    ctx.arc(l.apex.x, l.apex.y, l.dot, 0, Math.PI * 2);
    ctx.fill();
  });
}

export interface LabelDraw extends LockupDraw {
  bg: string;
  fg: string;
}

/** 아틀라스 칸에 시설 간판(바탕색 + 곧은 글자 한 줄)을 그린다. 서킷 자체의 안내판이라 자사 워드마크와 같은 글꼴을 쓴다. */
export function drawLabel(ctx: CanvasRenderingContext2D, rect: Rect, text: string, o: LabelDraw): void {
  inCell(ctx, rect, o.aspect, o.bg, (box) => fillWordmark(ctx, text, labelLayout(box, wordmarkEm(ctx, text), o), o.fg));
}

/**
 * 간판 글꼴(워드마크 Zalando, 후원사 Saira 곧은·기울임, 숫자 Barlow)이 다 온 뒤 redraw를 한 번 부른다.
 * 캔버스 글자는 글꼴이 오기 전에 그리면 시스템 글꼴로 남으므로, 먼저 그려 두고 도착하면 다시 그린다.
 */
export function whenSignFontsReady(redraw: () => void): void {
  if (typeof document === 'undefined' || !document.fonts) return;
  const faces = [`${WORDMARK_WEIGHT} 48px ${WORDMARK_FONT}`, `italic 800 48px ${SIGN_FONT}`, `800 48px ${SIGN_FONT}`, `600 48px ${NUM_FONT}`, `700 48px ${NUM_FONT}`];
  void Promise.allSettled(faces.map((f) => document.fonts.load(f))).then(redraw);
}
