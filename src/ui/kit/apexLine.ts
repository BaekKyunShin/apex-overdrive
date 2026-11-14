/**
 * 에이펙스 라인: 코너 정점을 스치는 얇은 곡선(연출 자막의 장식선, 화면당 한 번). 로고는 따로 있다(src/core/brand/logo.ts).
 * 진입점 → 정점 → 탈출점을 지나고 정점에서 꺾이지 않는 3차 베지어 두 구간을 만든다(순수 계산).
 */

export interface Pt {
  x: number;
  y: number;
}

export interface Bezier {
  p0: Pt;
  p1: Pt;
  p2: Pt;
  p3: Pt;
}

export interface ApexCurve {
  segments: [Bezier, Bezier];
}

export interface ApexOptions {
  /** 진입 방향(시작점에서 나가는 접선). 없으면 정점을 향한 직선. */
  entry?: Pt;
  /** 탈출 방향(끝점으로 들어오는 접선). 없으면 정점에서 끝점을 향한 직선. */
  exit?: Pt;
  /** 양 끝의 접선 길이(구간 길이의 배수, 0~1). 클수록 끝이 곧게 뻗는다. 기본 0.42. */
  tension?: number;
  /** 정점 쪽 접선 길이. 작을수록 정점에서 급하게 꺾인다(긴 진입 뒤 턴인). 기본은 tension과 같다. */
  apexTension?: number;
}

function unit(v: Pt): Pt {
  const len = Math.hypot(v.x, v.y);
  return len < 1e-9 ? { x: 1, y: 0 } : { x: v.x / len, y: v.y / len };
}

const along = (p: Pt, dir: Pt, d: number): Pt => ({ x: p.x + dir.x * d, y: p.y + dir.y * d });

export function apexCurve(start: Pt, apex: Pt, end: Pt, opts: ApexOptions = {}): ApexCurve {
  const k = opts.tension ?? 0.42;
  const entry = unit(opts.entry ?? { x: apex.x - start.x, y: apex.y - start.y });
  const exit = unit(opts.exit ?? { x: end.x - apex.x, y: end.y - apex.y });
  // 정점의 접선: 진입·탈출 방향의 가운데(둘이 정반대면 진입 방향).
  const through = unit({ x: entry.x + exit.x, y: entry.y + exit.y });
  const ka = opts.apexTension ?? k;
  const d1 = Math.hypot(apex.x - start.x, apex.y - start.y);
  const d2 = Math.hypot(end.x - apex.x, end.y - apex.y);
  return {
    segments: [
      { p0: start, p1: along(start, entry, d1 * k), p2: along(apex, through, -d1 * ka), p3: apex },
      { p0: apex, p1: along(apex, through, d2 * ka), p2: along(end, exit, -d2 * k), p3: end },
    ],
  };
}

/**
 * 정점(점)의 중심: 글자 모서리(corner)에서 dir 방향(기본 오른쪽 위 대각선)으로, 점의 가장자리가 gap만큼 떨어지는 자리.
 * 점이 글자에 붙어 보이지 않게 한다(반지름이 커져도 가장자리 간격은 그대로).
 */
export function apexOffCorner(corner: Pt, radius: number, gap: number, dir: Pt = { x: 1, y: -1 }): Pt {
  return along(corner, unit(dir), Math.max(0, gap) + Math.max(0, radius));
}

/**
 * 꼬리가 끝나는 자리: 정점에서 탈출 방향(exit)으로 뻗어 높이 endY에서 끝난다(화면 좌표, y는 아래로).
 * 끝 높이가 정점보다 위거나 탈출 방향이 내려가지 않으면 정점 그대로다.
 */
export function apexTailEnd(apex: Pt, exit: Pt, endY: number): Pt {
  if (!(exit.y > 1e-9) || !(endY > apex.y)) return { x: apex.x, y: apex.y };
  return { x: apex.x + ((endY - apex.y) * exit.x) / exit.y, y: endY };
}

const n2 = (v: number): string => String(Math.round(v * 100) / 100 || 0);
const pt = (p: Pt): string => `${n2(p.x)} ${n2(p.y)}`;

/** SVG `d` 글자: "M… C… C…". */
export function apexPathD(curve: ApexCurve): string {
  const [a, b] = curve.segments;
  return `M${pt(a.p0)}C${pt(a.p1)} ${pt(a.p2)} ${pt(a.p3)}C${pt(b.p1)} ${pt(b.p2)} ${pt(b.p3)}`;
}
