import { createRng } from '../../../core/rng';
import type { Track } from '../../../sim/track/track';
import type { Overpass } from './cityPlan';

/**
 * 서킷 구조물(관중석·고가도로·출발 게이트·피트 건물) 배치 규칙(순수 데이터).
 * 모든 구조물은 수평 국소 좌표계(x = U 방향, y = 위, z = V 방향)에서 설계하고 toWorld로 옮긴다.
 */
export interface Frame {
  ox: number;
  oy: number;
  oz: number;
  /** 국소 x축(수평 단위벡터). */
  ux: number;
  uz: number;
  /** 국소 z축(수평 단위벡터, U와 수직). */
  vx: number;
  vz: number;
}

export function toWorld(f: Frame, x: number, y: number, z: number): [number, number, number] {
  return [f.ox + f.ux * x + f.vx * z, f.oy + y, f.oz + f.uz * x + f.vz * z];
}

/** 트랙 옆 직선 부지: x = 진행 방향 거리(0~length), z = 벽 안쪽 면에서 바깥쪽 거리, y = 절대 높이. */
export interface SideStrip extends Frame {
  length: number;
  /** x = 0, x = length 쪽 지면(트랙) 높이. */
  y0: number;
  y1: number;
}

/**
 * index0→index1 구간 옆(side: 1 왼쪽, −1 오른쪽) 직선 부지. z = 0은 구간 안 모든 벽 안쪽 면 중 가장 바깥이라
 * z > 0인 구조물은 어디서도 벽을 파고들지 않는다.
 */
export function sideStrip(track: Track, index0: number, index1: number, side: 1 | -1): SideStrip {
  const n = track.count;
  const ax = track.px[index0]!;
  const az = track.pz[index0]!;
  const bx = track.px[index1]!;
  const bz = track.pz[index1]!;
  const length = Math.hypot(bx - ax, bz - az);
  const ux = (bx - ax) / length;
  const uz = (bz - az) / length;
  // 진행 방향의 왼쪽 = (uz, −ux). 바깥쪽 = 왼쪽 × side.
  const vx = uz * side;
  const vz = -ux * side;
  let reach = -Infinity;
  const span = (index1 - index0 + n) % n;
  for (let k = 0; k <= span; k++) {
    const i = (index0 + k) % n;
    const h = Math.hypot(track.tx[i]!, track.tz[i]!) || 1;
    const wall = side > 0 ? track.wallLeft[i]! : track.wallRight[i]!;
    const wx = track.px[i]! + (track.tz[i]! / h) * wall * side;
    const wz = track.pz[i]! - (track.tx[i]! / h) * wall * side;
    reach = Math.max(reach, (wx - ax) * vx + (wz - az) * vz);
  }
  return { ox: ax + vx * reach, oy: 0, oz: az + vz * reach, ux, uz, vx, vz, length, y0: track.py[index0]!, y1: track.py[index1]! };
}

/** 관중석 단면 치수(m). z는 벽 안쪽 면에서 바깥쪽, y는 관중석 바닥(지면)에서 위. */
export const STAND = {
  /** 벽 → 관중석 앞벽(아래는 통로). */
  walkway: 2.6,
  /** 첫 줄 바닥 높이(앞벽 높이). */
  podium: 2.4,
  rows: 13,
  rowDepth: 0.85,
  rise: 0.44,
  /** 맨 뒷줄 뒤 통로. */
  concourse: 2.2,
  backWall: 0.35,
  /** 통로(계단) 간격·폭. */
  aisleEvery: 24,
  aisleWidth: 1.4,
  /** 양 끝 벽 두께. */
  endMargin: 1,
  seatPitch: 0.55,
} as const;

export type StandParams = { readonly [K in keyof typeof STAND]: number };

export interface StandRow {
  /** 줄 바닥 앞·뒤 z. */
  z0: number;
  z1: number;
  /** 줄 바닥 높이. */
  y: number;
}

export function standRows(p: StandParams = STAND): StandRow[] {
  return Array.from({ length: p.rows }, (_, k) => ({ z0: p.walkway + k * p.rowDepth, z1: p.walkway + (k + 1) * p.rowDepth, y: p.podium + k * p.rise }));
}

/** 벽 안쪽 면 → 관중석 뒷벽 바깥 면. */
export function standDepth(p: StandParams = STAND): number {
  return p.walkway + p.rows * p.rowDepth + p.concourse + p.backWall;
}

/** 통로(계단) 중심 x: 양 끝 벽 안쪽을 aisleEvery에 가까운 같은 간격 블록으로 나눈 경계. */
export function standAisles(length: number, p: StandParams = STAND): number[] {
  const usable = length - 2 * p.endMargin;
  const n = Math.max(1, Math.round(usable / p.aisleEvery));
  const block = usable / n;
  return Array.from({ length: n - 1 }, (_, k) => p.endMargin + (k + 1) * block);
}

/** 좌석 블록 [x0, x1]: 양 끝 벽과 통로 사이. */
export function seatBlocks(length: number, p: StandParams = STAND): [number, number][] {
  const edges: number[] = [p.endMargin];
  for (const a of standAisles(length, p)) edges.push(a - p.aisleWidth / 2, a + p.aisleWidth / 2);
  edges.push(length - p.endMargin);
  const out: [number, number][] = [];
  for (let k = 0; k < edges.length; k += 2) out.push([edges[k]!, edges[k + 1]!]);
  return out;
}

export interface SeatSlot {
  x: number;
  row: number;
}

/** 좌석 자리(블록마다 가운데 정렬, seatPitch 간격). 블록 → 줄 → x 순서. */
export function seatSlots(length: number, p: StandParams = STAND): SeatSlot[] {
  const out: SeatSlot[] = [];
  for (const [x0, x1] of seatBlocks(length, p)) {
    const n = Math.floor((x1 - x0) / p.seatPitch + 1e-9);
    const pad = (x1 - x0 - n * p.seatPitch) / 2;
    for (let row = 0; row < p.rows; row++) for (let k = 0; k < n; k++) out.push({ x: x0 + pad + (k + 0.5) * p.seatPitch, row });
  }
  return out;
}

/**
 * 관중이 앉은 자리(결정론적). 출발선(xStart) 가까운 곳과 앞줄이 더 붐비고, 줄 방향으로 조금씩 출렁인다.
 */
export function occupiedSeats(slots: readonly SeatSlot[], length: number, xStart: number, seed: number, p: StandParams = STAND): SeatSlot[] {
  const rng = createRng((seed ^ 0x51a7) >>> 0);
  const phase = rng.range(0, Math.PI * 2);
  return slots.filter((s) => {
    const near = Math.exp(-(((s.x - xStart) / (length * 0.35)) ** 2));
    const front = 1 - s.row / (p.rows * 2.2);
    const wave = 0.07 * Math.sin(s.x * 0.19 + phase);
    return rng.next() < Math.min(0.95, (0.33 + 0.42 * near + wave) * (0.85 + 0.3 * front));
  });
}

/** 관중석 앞벽 광고판(m): 첫 판이 시작하는 x, 판 간격·폭, 마지막 판 뒤에 남기는 끝 여유. */
export const STAND_BOARD = { first: 3, pitch: 13, width: 10, endGap: 2 } as const;

/** 관중석 앞벽 광고판 자리(길이 방향 x0~x1). */
export function standBoards(length: number): { x0: number; x1: number }[] {
  const out: { x0: number; x1: number }[] = [];
  for (let x: number = STAND_BOARD.first; x + STAND_BOARD.width < length - STAND_BOARD.endGap; x += STAND_BOARD.pitch) out.push({ x0: x, x1: x + STAND_BOARD.width });
  return out;
}

/**
 * 메뉴 배경이 되는 구간(출발선 기준 m, 진행 방향이 +): 메뉴 차는 출발 그리드(출발선 뒤 6~62m)에 서고,
 * 카메라는 그 옆 관중석 앞벽을 배경으로 쓴다(옆에서 보는 숏은 앞뒤 40m쯤, 뒤에서 보는 숏은 출발선 너머까지 담는다).
 */
export const MENU_BACKDROP = { from: -110, to: 30 } as const;

/**
 * 관중석 앞벽 판 k의 후원사 칸. fromStart = 판 가운데의 출발선 기준 위치(m), count = 후원사 수, house = 자사 칸.
 * 차례대로 돌리되 메뉴 배경 구간에서는 자사 판을 쓰지 않는다: 메뉴 글자·로고 바로 뒤에서 같은 로고가 한 줄로 이어 읽힌다.
 * 그 자리에는 반 바퀴 건너 후원사를 놓는다(양옆 판과 겹치지 않는다).
 */
export function standBoardSponsor(k: number, fromStart: number, count: number, house: number): number {
  const i = ((k % count) + count) % count;
  if (i !== house || !inMenuBackdrop(fromStart)) return i;
  return (i + Math.floor(count / 2)) % count;
}

/** 출발선 기준 위치(m)가 메뉴 배경 구간 안인가(관중석 판·방호벽 광고판 공용). */
export function inMenuBackdrop(fromStart: number): boolean {
  return fromStart > MENU_BACKDROP.from && fromStart < MENU_BACKDROP.to;
}

/**
 * 메뉴 배경 구간 방호벽 판이 자사 칸 대신 쓸 수 있는 칸들: 자사 칸과 관중석 대체 칸(standBoardSponsor)을 뺀 나머지.
 * 관중석 대체 칸을 빼는 까닭: 관중석 앞벽 판 바로 아래가 방호벽이라 같은 상표가 위아래로 겹쳐 읽힌다.
 */
export function wallBackdropCells(count: number, house: number): number[] {
  const swap = standBoardSponsor(house, 0, count, house);
  return [...Array(count).keys()].filter((i) => i !== house && i !== swap);
}

/** 판 번호마다 돌아가며 대체 칸을 고른다(이웃한 판은 다른 상표, 벽 셰이더와 같은 식). */
export function wallBackdropCell(board: number, cells: readonly number[]): number {
  return cells[Math.abs(board) % cells.length]!;
}

/**
 * 방호벽 광고판 번호(벽 uv의 정수부: 왼쪽 벽 k ≥ 0, 오른쪽 벽은 uv가 음수라 -(k+1)) → 판 가운데의 출발선 기준 위치(m, -L/2 ~ L/2).
 * 벽 셰이더(trackMaterials.createWallMaterial)와 같은 식: 메뉴 배경 구간의 판은 자사 칸 대신 다른 후원사를 쓴다.
 */
export function wallBoardFromStart(board: number, startS: number, length: number, pitch: number): number {
  const d = Math.abs(board + 0.5) * pitch - startS + length / 2;
  return d - length * Math.floor(d / length) - length / 2;
}

/** 고가 상판 좌표계: x = 시작점에서 길이 방향, z = 가로(오른손계), y = 절대 높이. */
export interface DeckFrame extends Frame {
  length: number;
  width: number;
  deckY: number;
}

export function deckFrame(o: Overpass): DeckFrame {
  const length = Math.hypot(o.x1 - o.x0, o.z1 - o.z0);
  const ux = (o.x1 - o.x0) / length;
  const uz = (o.z1 - o.z0) / length;
  // V = U × 위 → (x, 위, z)가 오른손계.
  return { ox: o.x0, oy: 0, oz: o.z0, ux, uz, vx: -uz, vz: ux, length, width: o.width, deckY: o.deckY };
}

/** 고가 상판 단면 치수(m, 상판 윗면 기준). */
export const DECK = {
  /** 상판 윗면 → 거더 밑면(기존 상자 두께와 같아 트랙 위 높이가 그대로). */
  depth: 1.6,
  /** 콘크리트 슬래브 두께. */
  slab: 0.3,
  /** 가장자리 보(처마) 폭·높이. */
  edgeW: 0.45,
  edgeH: 0.9,
  /** 강판 거더 개수·간격, 웹 두께, 아래 플랜지 폭·두께. */
  girders: 5,
  girderSpacing: 4.2,
  webT: 0.05,
  flangeW: 0.55,
  flangeT: 0.07,
  /** 콘크리트 방호벽(F형) 높이·밑폭. */
  parapetH: 0.9,
  parapetW: 0.5,
  /** 방호벽 위 강철 난간 높이. */
  railH: 0.55,
  /** 상판 가장자리 → 난간 기둥 중심. */
  postInset: 0.12,
} as const;

export interface DeckMember {
  kind: 'slab' | 'edge' | 'web' | 'flange';
  /** 단면 사각형: 가로 z0~z1, 높이 y0~y1(상판 윗면 = 0). */
  z0: number;
  z1: number;
  y0: number;
  y1: number;
}

/** 상판 단면: 콘크리트 슬래브 + 양쪽 가장자리 보 + 강판 거더(웹·아래 플랜지). */
export function deckMembers(d: DeckFrame): DeckMember[] {
  const w = d.width / 2;
  const out: DeckMember[] = [
    { kind: 'slab', z0: -(w - DECK.edgeW), z1: w - DECK.edgeW, y0: -DECK.slab, y1: 0 },
    { kind: 'edge', z0: -w, z1: -(w - DECK.edgeW), y0: -DECK.edgeH, y1: 0 },
    { kind: 'edge', z0: w - DECK.edgeW, z1: w, y0: -DECK.edgeH, y1: 0 },
  ];
  for (let k = 0; k < DECK.girders; k++) {
    const z = (k - (DECK.girders - 1) / 2) * DECK.girderSpacing;
    out.push({ kind: 'web', z0: z - DECK.webT / 2, z1: z + DECK.webT / 2, y0: -DECK.depth + DECK.flangeT, y1: -DECK.slab });
    out.push({ kind: 'flange', z0: z - DECK.flangeW / 2, z1: z + DECK.flangeW / 2, y0: -DECK.depth, y1: -DECK.depth + DECK.flangeT });
  }
  return out;
}

/** 난간 기둥: 양쪽 가장자리를 따라 spacing 간격(x = 길이 방향, z = 가로). */
export function railPosts(d: DeckFrame, spacing: number): { x: number; z: number }[] {
  const out: { x: number; z: number }[] = [];
  const z = d.width / 2 - DECK.postInset;
  const n = Math.floor(d.length / spacing + 1e-9);
  for (let k = 0; k <= n; k++) out.push({ x: k * spacing, z }, { x: k * spacing, z: -z });
  return out;
}

/** 상판 가로등: spacing 간격, 좌우 번갈아(side 1 = +z 쪽). */
export function deckLamps(d: DeckFrame, spacing: number): { x: number; side: 1 | -1 }[] {
  const out: { x: number; side: 1 | -1 }[] = [];
  for (let k = 0; spacing / 2 + k * spacing < d.length; k++) out.push({ x: spacing / 2 + k * spacing, side: k % 2 === 0 ? 1 : -1 });
  return out;
}

/** 고가 상판 가로등 갓(발광면) 세계 위치(venue.ts가 그리는 것과 같은 자리): 수면 빛기둥 등에 쓴다. */
export function deckLampHeads(o: Overpass): [number, number, number][] {
  const d = deckFrame(o);
  const y = o.deckY + DECK.parapetH + 7.7;
  return deckLamps(d, 36).map((l) => {
    const z = l.side * (d.width / 2 - 2.3);
    return [d.ox + d.ux * l.x + d.vx * z, y, d.oz + d.uz * l.x + d.vz * z];
  });
}

/** 출발 게이트 치수(m). */
export const GANTRY = {
  /** 기둥 단면 한 변. */
  pillar: 0.9,
  /** 벽 바깥 면 → 기둥 안쪽 면 여유. */
  gap: 0.25,
  /** 노면 → 트러스 빔 밑면. */
  clearance: 7.4,
  /** 트러스 빔 높이·폭. */
  beamDepth: 1.6,
  beamWidth: 1.2,
} as const;

/** 출발 게이트 좌표계: x = 가로(왼쪽 +), z = 진행 방향, y = 노면 기준. span = 두 기둥 중심 거리. */
export interface GantryFrame extends Frame {
  span: number;
}

export function gantryFrame(track: Track, startS: number): GantryFrame {
  const n = track.count;
  const i = ((Math.round(startS / track.spacing) % n) + n) % n;
  const h = Math.hypot(track.tx[i]!, track.tz[i]!) || 1;
  const tx = track.tx[i]! / h;
  const tz = track.tz[i]! / h;
  const wl = track.wallLeft[i]!;
  const wr = track.wallRight[i]!;
  const mid = (wl - wr) / 2;
  // 기둥은 벽(두께 0.35) 바깥에 여유를 두고 선다.
  const span = wl + wr + 2 * (0.35 + GANTRY.gap + GANTRY.pillar / 2);
  // x축 = 왼쪽(tz, −tx), z축 = 진행 방향 → 오른손계.
  return { ox: track.px[i]! + tz * mid, oy: track.py[i]!, oz: track.pz[i]! - tx * mid, ux: tz, uz: -tx, vx: tx, vz: tz, span };
}

/** 피트 차고 칸: 양 끝 margin을 뺀 길이를 bay에 가까운 같은 폭으로 나눈 [x0, x1]. */
export function pitBays(length: number, bay: number, margin: number): [number, number][] {
  const usable = length - 2 * margin;
  const n = Math.max(1, Math.floor(usable / bay));
  const w = usable / n;
  return Array.from({ length: n }, (_, k) => [margin + k * w, margin + (k + 1) * w] as [number, number]);
}
