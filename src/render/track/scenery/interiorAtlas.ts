import { ClampToEdgeWrapping, DataArrayTexture, LinearFilter, LinearMipmapLinearFilter, RGBAFormat, SRGBColorSpace, UnsignedByteType } from 'three';

/**
 * 고층 창 실내 매핑용 방 그림(런타임 생성, 외부 에셋 없음).
 * 그림 한 장 = 창 밖 가운데에서 본 한 점 투시 방(뒷벽이 가운데 ROOM_BACK 크기, 둘레가 천장·바닥·옆벽).
 * 셰이더는 시선 광선을 상자 방과 교차한 뒤 같은 투영식(projectRoom)으로 이 그림을 읽는다(Matrix 데모식 2D 실내).
 * RGB = 반사율(sRGB, 구석 그늘 포함), A = √(밤 인공조명 세기) — 조명 기구 자체는 A = 1.
 * 좌표: x 0~w(밖에서 볼 때 왼→오), y 0~h(바닥→천장), z 0~d(창 → 안쪽). 그림 v = 0이 아래.
 */

/** 뒷벽이 그림에서 차지하는 비율(셰이더와 같아야 한다). */
export const ROOM_BACK = 0.5;
/** 방 그림 한 변(픽셀). */
export const ROOM_SIZE = 256;

type V3 = [number, number, number];
export type RoomFace = 'back' | 'left' | 'right' | 'floor' | 'ceil';
type FloorKind = 'carpet' | 'wood' | 'tile' | 'concrete';
type BoxKind = 'plain' | 'books' | 'screen' | 'fabric' | 'wood' | 'leaf' | 'drawers' | 'steel';

interface Box {
  lo: V3;
  hi: V3;
  col: V3;
  top?: V3;
  kind: BoxKind;
  /** 조명 기구(전등갓·선형등): A = 1. */
  glow: number;
}

interface Light {
  p: V3;
  /** 세기. */
  e: number;
  /** 부드러운 거리 감쇠 반경(m). */
  r: number;
  /** 0 = 사방, 1 = 아래로만(천장 등·펜던트). */
  down: number;
}

interface Decal {
  face: RoomFace;
  /** 면 좌표 사각형: back (x,y), left/right (z,y), floor/ceil (x,z). */
  a: [number, number];
  b: [number, number];
  col: V3;
  glow: number;
  frame?: V3;
}

export interface RoomScene {
  name: string;
  kind: number;
  w: number;
  h: number;
  d: number;
  wall: V3;
  back: V3;
  floorKind: FloorKind;
  floorCol: V3;
  ceil: V3;
  ceilTiles: boolean;
  amb: number;
  boxes: Box[];
  lights: Light[];
  decals: Decal[];
}

/** 방 좌표 → 그림 좌표(u, v). 셰이더 roomUv와 같은 식. */
export function projectRoom(x: number, y: number, z: number, w: number, h: number, d: number): [number, number] {
  const k = 1 / (1 + (z / d) * (1 / ROOM_BACK - 1));
  return [0.5 + (x / w - 0.5) * k, 0.5 + (y / h - 0.5) * k];
}

/** 그림 좌표(u, v)의 광선이 닿는 방 껍데기 점(가구 무시). */
export function roomRayHit(u: number, v: number, w: number, h: number, d: number): { x: number; y: number; z: number; face: RoomFace } {
  const c = 1 / ROOM_BACK - 1;
  const du = u - 0.5;
  const dv = v - 0.5;
  const zx = Math.abs(du) > 1e-9 ? (0.5 / Math.abs(du) - 1) / c : Infinity;
  const zy = Math.abs(dv) > 1e-9 ? (0.5 / Math.abs(dv) - 1) / c : Infinity;
  const zn = Math.min(1, zx, zy);
  const face: RoomFace = zn === 1 ? 'back' : zn === zx ? (du < 0 ? 'left' : 'right') : dv < 0 ? 'floor' : 'ceil';
  let x = (0.5 + du * (1 + zn * c)) * w;
  let y = (0.5 + dv * (1 + zn * c)) * h;
  if (face === 'left') x = 0;
  if (face === 'right') x = w;
  if (face === 'floor') y = 0;
  if (face === 'ceil') y = h;
  return { x, y, z: zn * d, face };
}

// ---------- 장면 만들기 ----------

const box = (lo: V3, hi: V3, col: V3, kind: BoxKind = 'plain', extra: Partial<Box> = {}): Box => ({ lo, hi, col, kind, glow: 0, ...extra });
const glowBox = (lo: V3, hi: V3, col: V3 = [0.97, 0.95, 0.9]): Box => ({ lo, hi, col, kind: 'plain', glow: 1 });
const light = (x: number, y: number, z: number, e: number, r: number, down = 0): Light => ({ p: [x, y, z], e, r, down });
const decal = (face: RoomFace, a: [number, number], b: [number, number], col: V3, glow = 0, frame?: V3): Decal => (frame ? { face, a, b, col, glow, frame } : { face, a, b, col, glow });

/** 천장 매입등(사각 판) + 아래로 비추는 빛. */
function troffers(s: RoomScene, xs: number[], zs: number[], hw = 0.3, hd = 0.6, e = 0.9): void {
  for (const x of xs)
    for (const z of zs) {
      s.decals.push(decal('ceil', [x - hw, z - hd], [x + hw, z + hd], [0.98, 0.98, 0.96], 1));
      s.lights.push(light(x, s.h - 0.05, z, e, 0.55, 1));
    }
}

/** 작은 원형 다운라이트(사각으로 근사). */
function downlights(s: RoomScene, xs: number[], zs: number[], e = 0.35): void {
  for (const x of xs)
    for (const z of zs) {
      s.decals.push(decal('ceil', [x - 0.08, z - 0.08], [x + 0.08, z + 0.08], [1, 0.97, 0.9], 1));
      s.lights.push(light(x, s.h - 0.05, z, e, 0.35, 1));
    }
}

/** 책상 묶음(마주 보는 두 줄 + 가운데 낮은 칸막이 + 모니터 + 의자). */
function deskPod(s: RoomScene, x0: number, x1: number, z0: number, seats: number, top: V3, part: V3): void {
  const zc = z0 + 0.8;
  s.boxes.push(box([x0, 0.72, z0], [x1, 0.76, z0 + 1.6], top, 'plain', { top }));
  s.boxes.push(box([x0, 0, zc - 0.05], [x1, 0.72, zc + 0.05], [0.2, 0.2, 0.22]));
  s.boxes.push(box([x0, 0.76, zc - 0.03], [x1, 1.18, zc + 0.03], part, 'fabric'));
  const dw = (x1 - x0) / seats;
  for (let i = 0; i < seats; i++) {
    const cx = x0 + dw * (i + 0.5);
    s.boxes.push(box([cx - 0.27, 0.86, zc - 0.2], [cx + 0.27, 1.2, zc - 0.14], [0.03, 0.035, 0.04], 'screen'));
    s.boxes.push(box([cx - 0.27, 0.86, zc + 0.14], [cx + 0.27, 1.2, zc + 0.2], [0.05, 0.05, 0.055]));
    s.boxes.push(box([cx - 0.22, 0, z0 - 0.5], [cx + 0.22, 0.92, z0 - 0.14], [0.07, 0.07, 0.08], 'fabric'));
  }
}

function scene(name: string, kind: number, w: number, h: number, d: number, wall: V3, back: V3, floorKind: FloorKind, floorCol: V3, ceil: V3, ceilTiles: boolean, amb = 0.05): RoomScene {
  return { name, kind, w, h, d, wall, back, floorKind, floorCol, ceil, ceilTiles, amb, boxes: [], lights: [], decals: [] };
}

const OFFICE = 0;
const HOME = 1;

function buildScenes(): RoomScene[] {
  const out: RoomScene[] = [];
  // ----- 사무실 (6 × 3 × 8 m) -----
  {
    const s = scene('open-office', OFFICE, 6, 3, 8, [0.74, 0.74, 0.72], [0.7, 0.71, 0.7], 'carpet', [0.3, 0.32, 0.36], [0.82, 0.82, 0.8], true);
    troffers(s, [1.5, 4.5], [1.6, 4.0, 6.4]);
    deskPod(s, 0.6, 5.4, 3.0, 3, [0.8, 0.78, 0.74], [0.42, 0.46, 0.52]);
    deskPod(s, 0.6, 5.4, 5.6, 3, [0.8, 0.78, 0.74], [0.42, 0.46, 0.52]);
    s.decals.push(decal('back', [1.2, 1.0], [3.2, 2.0], [0.92, 0.92, 0.9], 0, [0.55, 0.56, 0.58]));
    s.decals.push(decal('back', [4.3, 0], [5.2, 2.1], [0.35, 0.22, 0.12], 0, [0.25, 0.25, 0.26]));
    s.boxes.push(box([0, 0, 7.0], [0.55, 1.1, 7.9], [0.62, 0.62, 0.6], 'drawers'));
    out.push(s);
  }
  {
    const s = scene('studio-office', OFFICE, 6, 3, 8, [0.8, 0.8, 0.78], [0.12, 0.14, 0.17], 'concrete', [0.46, 0.45, 0.43], [0.2, 0.2, 0.21], false, 0.06);
    for (const x of [1.5, 4.5]) {
      s.boxes.push(glowBox([x - 0.04, 2.55, 0.6], [x + 0.04, 2.62, 7.2]));
      for (const z of [1.5, 3.5, 5.5, 7.0]) s.lights.push(light(x, 2.5, z, 0.55, 0.45, 1));
    }
    downlights(s, [3], [1.2, 3.2, 5.2, 7.2], 0.2);
    for (const x0 of [0.8, 3.8]) {
      s.boxes.push(box([x0, 0.72, 2.0], [x0 + 1.4, 0.75, 6.8], [0.86, 0.86, 0.84], 'plain', { top: [0.86, 0.86, 0.84] }));
      for (const z of [2.6, 3.8, 5.0, 6.2]) {
        s.boxes.push(box([x0 + 0.66, 0.8, z - 0.25], [x0 + 0.74, 1.15, z + 0.25], [0.04, 0.04, 0.045], 'screen'));
        s.boxes.push(box([x0 - 0.5, 0, z - 0.22], [x0 - 0.06, 0.95, z + 0.22], [0.1, 0.1, 0.11], 'fabric'));
      }
    }
    // 뒷벽 유리 칸막이(회의실) + 문틀
    for (let x = 0.3; x < 5.8; x += 1.35) s.decals.push(decal('back', [x, 0], [x + 1.3, 2.6], [0.12, 0.14, 0.17], 0, [0.3, 0.3, 0.32]));
    s.boxes.push(box([0.15, 0, 7.2], [0.75, 1.5, 7.8], [0.12, 0.25, 0.1], 'leaf'));
    s.boxes.push(box([5.3, 0, 7.1], [5.85, 1.2, 7.7], [0.14, 0.27, 0.11], 'leaf'));
    out.push(s);
  }
  {
    const s = scene('meeting', OFFICE, 6, 3, 8, [0.62, 0.58, 0.54], [0.44, 0.32, 0.22], 'wood', [0.36, 0.24, 0.15], [0.86, 0.86, 0.84], false);
    s.boxes.push(box([1.2, 0.72, 2.8], [4.8, 0.77, 6.0], [0.22, 0.14, 0.09], 'wood', { top: [0.24, 0.15, 0.09] }));
    s.boxes.push(box([2.4, 0, 3.6], [3.6, 0.72, 5.2], [0.1, 0.1, 0.1]));
    for (const z of [3.3, 4.4, 5.5]) {
      s.boxes.push(box([0.65, 0, z - 0.28], [1.1, 1.05, z + 0.28], [0.06, 0.06, 0.07], 'fabric'));
      s.boxes.push(box([4.9, 0, z - 0.28], [5.35, 1.05, z + 0.28], [0.06, 0.06, 0.07], 'fabric'));
    }
    s.boxes.push(glowBox([2.92, 2.25, 3.0], [3.08, 2.3, 5.8]));
    for (const z of [3.4, 4.4, 5.4]) s.lights.push(light(3, 2.2, z, 0.6, 0.4, 1));
    downlights(s, [0.8, 5.2], [1.4, 4.4, 7.2], 0.3);
    s.decals.push(decal('back', [2.0, 1.1], [4.0, 2.2], [0.02, 0.025, 0.03], 0, [0.05, 0.05, 0.05]));
    s.boxes.push(box([1.0, 0, 7.45], [5.0, 0.8, 8.0], [0.3, 0.2, 0.13], 'wood'));
    s.boxes.push(box([5.3, 0, 7.3], [5.85, 1.6, 7.9], [0.12, 0.24, 0.1], 'leaf'));
    out.push(s);
  }
  {
    const s = scene('cubicles', OFFICE, 6, 3, 8, [0.7, 0.7, 0.68], [0.68, 0.68, 0.66], 'carpet', [0.28, 0.28, 0.3], [0.82, 0.82, 0.8], true);
    troffers(s, [1.5, 4.5], [1.6, 4.0, 6.4]);
    const fab: V3 = [0.36, 0.4, 0.46];
    for (const z of [3.4, 5.2, 7.0]) {
      s.boxes.push(box([0.3, 0, z - 0.03], [5.7, 1.25, z + 0.03], fab, 'fabric'));
      for (const x of [2.1, 3.9]) s.boxes.push(box([x - 0.03, 0, z - 1.75], [x + 0.03, 1.25, z], fab, 'fabric'));
      for (const x of [1.2, 3.0, 4.8]) s.boxes.push(box([x - 0.27, 0.86, z - 0.75], [x + 0.27, 1.2, z - 0.69], [0.03, 0.035, 0.04], 'screen'));
    }
    s.boxes.push(box([0.4, 0, 7.45], [5.6, 1.3, 8.0], [0.6, 0.58, 0.53], 'drawers'));
    out.push(s);
  }
  {
    const s = scene('lobby', OFFICE, 6, 3, 8, [0.7, 0.68, 0.64], [0.46, 0.33, 0.21], 'tile', [0.56, 0.54, 0.5], [0.82, 0.82, 0.8], false, 0.07);
    downlights(s, [1.0, 2.5, 3.5, 5.0], [1.4, 3.0, 4.6, 6.2], 0.4);
    for (const x0 of [1.0, 3.9]) s.decals.push(decal('back', [x0, 0], [x0 + 1.1, 2.3], [0.55, 0.56, 0.58], 0, [0.3, 0.3, 0.32]));
    s.decals.push(decal('back', [2.4, 2.0], [3.6, 2.3], [0.98, 0.92, 0.8], 1));
    s.boxes.push(box([1.8, 0, 4.0], [4.2, 1.1, 4.8], [0.86, 0.86, 0.84]));
    s.boxes.push(box([0.2, 0, 6.9], [0.7, 1.3, 7.5], [0.13, 0.25, 0.1], 'leaf'));
    s.boxes.push(box([5.3, 0, 6.9], [5.8, 1.3, 7.5], [0.13, 0.25, 0.1], 'leaf'));
    out.push(s);
  }
  {
    const s = scene('exec-office', OFFICE, 6, 3, 8, [0.72, 0.68, 0.62], [0.7, 0.66, 0.6], 'carpet', [0.5, 0.45, 0.38], [0.86, 0.86, 0.84], true);
    troffers(s, [2, 4], [3, 6], 0.3, 0.6, 0.7);
    downlights(s, [1, 5], [1.5], 0.25);
    s.boxes.push(box([0.4, 0, 7.55], [5.6, 2.2, 8.0], [0.3, 0.2, 0.12], 'books'));
    s.boxes.push(box([1.8, 0.72, 4.5], [4.2, 0.77, 5.4], [0.2, 0.13, 0.08], 'wood', { top: [0.22, 0.14, 0.08] }));
    s.boxes.push(box([1.9, 0, 5.2], [4.1, 0.72, 5.3], [0.18, 0.12, 0.07], 'wood'));
    s.boxes.push(box([2.7, 0, 5.6], [3.3, 1.25, 6.1], [0.05, 0.05, 0.06], 'fabric'));
    s.boxes.push(glowBox([3.78, 0.77, 4.72], [3.96, 1.0, 4.9], [1, 0.9, 0.72]));
    s.lights.push(light(3.87, 0.95, 4.8, 0.25, 0.25));
    s.decals.push(decal('left', [2.2, 1.2], [4.0, 2.1], [0.55, 0.32, 0.18], 0, [0.12, 0.1, 0.08]));
    s.boxes.push(box([0.2, 0, 2.2], [0.75, 1.5, 2.8], [0.12, 0.24, 0.1], 'leaf'));
    out.push(s);
  }
  // ----- 집 (3.6 × 2.8 × 5 m) -----
  {
    const s = scene('living', HOME, 3.6, 2.8, 5, [0.8, 0.76, 0.7], [0.78, 0.74, 0.68], 'wood', [0.42, 0.28, 0.17], [0.88, 0.88, 0.86], false, 0.04);
    const fab: V3 = [0.38, 0.38, 0.4];
    s.boxes.push(box([0.5, 0, 4.1], [3.1, 0.45, 4.95], fab, 'fabric'));
    s.boxes.push(box([0.5, 0.45, 4.65], [3.1, 0.88, 4.95], fab, 'fabric'));
    s.boxes.push(box([0.35, 0, 4.1], [0.5, 0.62, 4.95], fab, 'fabric'));
    s.boxes.push(box([3.1, 0, 4.1], [3.25, 0.62, 4.95], fab, 'fabric'));
    s.boxes.push(box([0.8, 0.45, 4.45], [1.25, 0.8, 4.62], [0.62, 0.36, 0.2], 'fabric'));
    s.boxes.push(box([2.35, 0.45, 4.45], [2.8, 0.8, 4.62], [0.25, 0.34, 0.42], 'fabric'));
    s.decals.push(decal('floor', [0.6, 2.3], [3.0, 4.3], [0.55, 0.42, 0.32]));
    s.boxes.push(box([1.2, 0, 2.8], [2.4, 0.4, 3.6], [0.32, 0.2, 0.12], 'wood'));
    s.boxes.push(box([0.24, 0, 4.48], [0.29, 1.5, 4.53], [0.08, 0.08, 0.08]));
    s.boxes.push(glowBox([0.08, 1.5, 4.3], [0.46, 1.8, 4.72], [1, 0.9, 0.74]));
    s.lights.push(light(0.27, 1.62, 4.5, 0.9, 0.25));
    s.decals.push(decal('back', [1.25, 1.3], [2.35, 2.0], [0.2, 0.3, 0.38], 0, [0.08, 0.07, 0.06]));
    s.decals.push(decal('ceil', [1.62, 2.3], [1.98, 2.7], [1, 0.95, 0.85], 1));
    s.lights.push(light(1.8, 2.7, 2.5, 0.45, 0.4, 1));
    s.decals.push(decal('right', [1.9, 0.9], [3.4, 1.7], [0.015, 0.015, 0.018], 0, [0.04, 0.04, 0.04]));
    s.boxes.push(box([3.2, 0, 1.8], [3.6, 0.5, 3.5], [0.28, 0.2, 0.14], 'wood'));
    out.push(s);
  }
  {
    const s = scene('bedroom', HOME, 3.6, 2.8, 5, [0.66, 0.68, 0.7], [0.62, 0.64, 0.67], 'carpet', [0.62, 0.58, 0.52], [0.88, 0.88, 0.86], false, 0.035);
    s.boxes.push(box([0.8, 0, 4.82], [2.8, 1.15, 5.0], [0.35, 0.28, 0.24], 'fabric'));
    s.boxes.push(box([0.8, 0.25, 2.9], [2.8, 0.58, 4.82], [0.86, 0.85, 0.82], 'fabric', { top: [0.86, 0.85, 0.82] }));
    s.boxes.push(box([0.76, 0.3, 2.85], [2.84, 0.64, 3.95], [0.3, 0.38, 0.5], 'fabric'));
    s.boxes.push(box([1.0, 0.58, 4.3], [1.7, 0.75, 4.75], [0.92, 0.92, 0.9], 'fabric'));
    s.boxes.push(box([1.9, 0.58, 4.3], [2.6, 0.75, 4.75], [0.92, 0.92, 0.9], 'fabric'));
    for (const x of [0.2, 2.9]) {
      s.boxes.push(box([x, 0, 4.45], [x + 0.5, 0.55, 4.95], [0.4, 0.3, 0.2], 'wood'));
      s.boxes.push(glowBox([x + 0.13, 0.62, 4.58], [x + 0.37, 0.88, 4.82], [1, 0.88, 0.7]));
      s.lights.push(light(x + 0.25, 0.8, 4.7, 0.4, 0.2));
    }
    s.boxes.push(box([0, 0, 0.9], [0.6, 2.2, 2.6], [0.55, 0.45, 0.35], 'wood'));
    s.decals.push(decal('back', [1.3, 1.45], [2.3, 1.95], [0.7, 0.6, 0.45], 0, [0.1, 0.08, 0.06]));
    s.decals.push(decal('ceil', [1.65, 2.3], [1.95, 2.6], [1, 0.95, 0.85], 1));
    s.lights.push(light(1.8, 2.7, 2.45, 0.25, 0.4, 1));
    out.push(s);
  }
  {
    const s = scene('kitchen', HOME, 3.6, 2.8, 5, [0.74, 0.73, 0.7], [0.72, 0.71, 0.68], 'tile', [0.58, 0.56, 0.52], [0.84, 0.84, 0.82], false, 0.05);
    const cab: V3 = [0.7, 0.68, 0.64];
    s.boxes.push(box([0.1, 0, 4.4], [3.5, 0.88, 5.0], cab, 'drawers'));
    s.boxes.push(box([0.1, 0.88, 4.36], [3.5, 0.92, 5.0], [0.15, 0.15, 0.16], 'plain', { top: [0.18, 0.18, 0.19] }));
    s.boxes.push(box([0.1, 1.5, 4.65], [2.7, 2.3, 5.0], cab, 'drawers'));
    s.decals.push(decal('back', [0.1, 0.92], [3.5, 1.5], [0.7, 0.72, 0.74]));
    s.decals.push(decal('back', [0.1, 1.45], [2.7, 1.5], [1, 0.95, 0.85], 1));
    for (const x of [0.6, 1.4, 2.2]) s.lights.push(light(x, 1.45, 4.85, 0.3, 0.2, 1));
    s.boxes.push(box([2.85, 0, 3.6], [3.55, 1.95, 4.35], [0.6, 0.6, 0.62], 'steel'));
    s.boxes.push(box([1.0, 0, 2.2], [2.6, 0.9, 3.0], [0.3, 0.22, 0.16], 'wood', { top: [0.75, 0.74, 0.72] }));
    for (const x of [1.45, 2.15]) {
      s.boxes.push(glowBox([x - 0.12, 1.85, 2.48], [x + 0.12, 2.05, 2.72], [1, 0.9, 0.72]));
      s.lights.push(light(x, 1.85, 2.6, 0.4, 0.25, 0.6));
    }
    s.decals.push(decal('ceil', [1.6, 3.6], [2.0, 4.0], [1, 0.97, 0.9], 1));
    s.lights.push(light(1.8, 2.75, 3.8, 0.35, 0.4, 1));
    out.push(s);
  }
  {
    const s = scene('dining', HOME, 3.6, 2.8, 5, [0.72, 0.62, 0.5], [0.68, 0.58, 0.47], 'wood', [0.5, 0.34, 0.2], [0.88, 0.88, 0.86], false, 0.035);
    s.boxes.push(box([0.9, 0.72, 2.4], [2.7, 0.77, 3.8], [0.35, 0.22, 0.12], 'wood', { top: [0.36, 0.23, 0.12] }));
    for (const z of [2.75, 3.45]) {
      s.boxes.push(box([0.55, 0, z - 0.2], [0.9, 0.95, z + 0.2], [0.3, 0.2, 0.12], 'wood'));
      s.boxes.push(box([2.7, 0, z - 0.2], [3.05, 0.95, z + 0.2], [0.3, 0.2, 0.12], 'wood'));
    }
    s.boxes.push(glowBox([1.6, 1.85, 2.95], [2.0, 2.05, 3.25], [1, 0.88, 0.7]));
    s.lights.push(light(1.8, 1.8, 3.1, 0.85, 0.25, 0.7));
    s.boxes.push(box([0.6, 0, 4.55], [3.0, 0.85, 5.0], [0.3, 0.2, 0.12], 'wood'));
    s.boxes.push(box([2.4, 0.85, 4.65], [2.6, 1.25, 4.85], [0.5, 0.6, 0.55]));
    s.decals.push(decal('back', [1.1, 1.3], [2.5, 2.1], [0.45, 0.3, 0.22], 0, [0.12, 0.1, 0.08]));
    out.push(s);
  }
  {
    const s = scene('study', HOME, 3.6, 2.8, 5, [0.46, 0.52, 0.46], [0.44, 0.5, 0.44], 'wood', [0.3, 0.2, 0.13], [0.85, 0.85, 0.83], false, 0.03);
    s.boxes.push(box([0.1, 0, 4.62], [3.5, 2.4, 5.0], [0.25, 0.17, 0.1], 'books'));
    s.boxes.push(box([0.2, 0.72, 2.6], [1.4, 0.76, 3.6], [0.28, 0.18, 0.1], 'wood', { top: [0.3, 0.19, 0.1] }));
    s.boxes.push(glowBox([0.42, 0.76, 3.18], [0.62, 1.0, 3.38], [1, 0.9, 0.72]));
    s.lights.push(light(0.52, 0.95, 3.28, 0.45, 0.2));
    s.boxes.push(box([2.4, 0, 3.4], [3.3, 0.9, 4.2], [0.35, 0.18, 0.1], 'fabric'));
    s.boxes.push(box([3.32, 0, 4.2], [3.37, 1.5, 4.25], [0.08, 0.08, 0.08]));
    s.boxes.push(glowBox([3.15, 1.5, 4.05], [3.5, 1.75, 4.4], [1, 0.9, 0.75]));
    s.lights.push(light(3.33, 1.6, 4.22, 0.5, 0.25));
    out.push(s);
  }
  {
    const s = scene('living-blue', HOME, 3.6, 2.8, 5, [0.3, 0.38, 0.48], [0.28, 0.36, 0.46], 'carpet', [0.4, 0.4, 0.42], [0.86, 0.86, 0.84], false, 0.04);
    s.boxes.push(box([0.6, 0, 2.6], [3.0, 0.85, 3.4], [0.55, 0.5, 0.44], 'fabric'));
    s.decals.push(decal('back', [1.1, 0.9], [2.5, 1.7], [0.015, 0.015, 0.018], 0, [0.04, 0.04, 0.04]));
    s.boxes.push(box([0.8, 0, 4.6], [2.8, 0.5, 5.0], [0.25, 0.18, 0.12], 'wood'));
    s.boxes.push(box([3.2, 0, 3.6], [3.6, 2.0, 4.9], [0.3, 0.22, 0.15], 'books'));
    s.boxes.push(box([0.22, 0, 4.48], [0.27, 1.55, 4.53], [0.08, 0.08, 0.08]));
    s.boxes.push(glowBox([0.05, 1.55, 4.3], [0.45, 1.85, 4.7], [1, 0.9, 0.74]));
    s.lights.push(light(0.25, 1.65, 4.5, 0.85, 0.25));
    s.boxes.push(box([0.1, 0, 1.6], [0.6, 1.3, 2.2], [0.12, 0.24, 0.1], 'leaf'));
    s.decals.push(decal('ceil', [1.65, 2.3], [1.95, 2.6], [1, 0.95, 0.85], 1));
    s.lights.push(light(1.8, 2.7, 2.45, 0.3, 0.4, 1));
    out.push(s);
  }
  return out;
}

export const ROOM_SCENES: readonly RoomScene[] = buildScenes();
export const ROOM_COUNT = ROOM_SCENES.length;

// ---------- 그리기 ----------

function ihash(x: number, y: number, s: number): number {
  let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(s | 0, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function vnoise(x: number, y: number, s: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = ihash(ix, iy, s);
  const b = ihash(ix + 1, iy, s);
  const c = ihash(ix, iy + 1, s);
  const d = ihash(ix + 1, iy + 1, s);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function smooth(a: number, b: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

function toSrgb8(c: number): number {
  const v = c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(Math.max(0, c), 1 / 2.4) - 0.055;
  return Math.max(0, Math.min(255, Math.round(v * 255)));
}

/** 바닥 무늬(반사율 배수 포함 색). */
function floorAlbedo(s: RoomScene, x: number, z: number, out: number[]): void {
  const c = s.floorCol;
  let k = 1;
  if (s.floorKind === 'carpet') k = 0.86 + 0.2 * vnoise(x * 7, z * 7, 3) + 0.06 * vnoise(x * 40, z * 40, 5);
  else if (s.floorKind === 'wood') {
    const plank = Math.floor(x / 0.16);
    const seg = Math.floor(z / 1.7 + ihash(plank, 1, 9) * 3);
    k = 0.78 + 0.34 * ihash(plank, seg, 11) + 0.05 * Math.sin(x * 140 + vnoise(x * 3, z * 0.6, 4) * 6);
    const ex = Math.abs((x / 0.16) - Math.round(x / 0.16)) * 0.16;
    if (ex < 0.006) k *= 0.55;
  } else if (s.floorKind === 'tile') {
    const gx = Math.abs(x / 0.6 - Math.round(x / 0.6)) * 0.6;
    const gz = Math.abs(z / 0.6 - Math.round(z / 0.6)) * 0.6;
    k = (0.94 + 0.08 * ihash(Math.floor(x / 0.6), Math.floor(z / 0.6), 13)) * (Math.min(gx, gz) < 0.008 ? 0.6 : 1);
  } else k = 0.85 + 0.25 * vnoise(x * 1.3, z * 1.3, 17) + 0.06 * vnoise(x * 20, z * 20, 19);
  out[0] = c[0] * k;
  out[1] = c[1] * k;
  out[2] = c[2] * k;
}

/** 가구 면 반사율. n = 법선 축(0 x, 1 y, 2 z)·부호. */
function boxAlbedo(b: Box, px: number, py: number, pz: number, axis: number, sign: number, out: number[]): void {
  let c = b.col;
  if (axis === 1 && sign > 0 && b.top) c = b.top;
  let k = 1;
  const front = axis === 2 && sign < 0;
  switch (b.kind) {
    case 'fabric':
      k = 0.88 + 0.2 * vnoise(px * 9 + pz * 7, py * 9, 23);
      break;
    case 'wood':
      k = 0.85 + 0.25 * vnoise(px * 2 + pz * 2, py * 30, 29);
      break;
    case 'leaf':
      k = 0.55 + 0.8 * vnoise(px * 12 + pz * 9, py * 12, 31);
      break;
    case 'steel':
      k = 0.9 + 0.15 * smooth(0.3, 1.9, py);
      break;
    case 'drawers': {
      const r = Math.abs((py / 0.36) - Math.round(py / 0.36)) * 0.36;
      k = r < 0.01 ? 0.55 : 1;
      if (front) {
        const cx = Math.abs((px / 0.6) - Math.round(px / 0.6)) * 0.6;
        if (cx < 0.008) k *= 0.6;
      }
      break;
    }
    case 'screen':
      if (front) {
        out[0] = 0.012;
        out[1] = 0.014;
        out[2] = 0.018;
        return;
      }
      break;
    case 'books':
      if (front) {
        const row = Math.floor(py / 0.38);
        const ry = py - row * 0.38;
        if (ry < 0.025 || px - b.lo[0] < 0.03 || b.hi[0] - px < 0.03) break;
        const slot = Math.floor(px / 0.045 + ihash(row, 7, 37) * 3);
        const hb = ihash(slot, row, 41);
        const height = 0.2 + 0.13 * ihash(slot, row, 43);
        if (ry > height + 0.025 || hb < 0.12) {
          k = 0.3;
          break;
        }
        const pal: V3[] = [
          [0.45, 0.1, 0.08],
          [0.12, 0.18, 0.32],
          [0.62, 0.55, 0.42],
          [0.15, 0.3, 0.18],
          [0.75, 0.72, 0.65],
          [0.08, 0.08, 0.09],
          [0.55, 0.35, 0.12],
        ];
        const pc = pal[Math.floor(ihash(slot, row, 47) * pal.length)]!;
        const v = 0.75 + 0.4 * ihash(slot, row, 53);
        out[0] = pc[0] * v;
        out[1] = pc[1] * v;
        out[2] = pc[2] * v;
        return;
      }
      break;
    default:
      break;
  }
  out[0] = c[0] * k;
  out[1] = c[1] * k;
  out[2] = c[2] * k;
}

export interface PaintedRoom {
  /** RGBA, 행 0 = 그림 아래(v = 0). */
  data: Uint8Array;
  /** 평균 [반사율 r, g, b(선형), 밤 조명(선형, 기구 포함)]. */
  avg: [number, number, number, number];
}

/** 방 그림 한 장(size × size). */
export function paintRoom(index: number, size: number): PaintedRoom {
  const job = new RoomPainter(index, size);
  job.rows(0, size);
  return job.finish();
}

/** 방 그림을 행 묶음으로 나눠 그린다(한 프레임을 오래 막지 않게). */
class RoomPainter {
  private readonly s: RoomScene;
  private readonly size: number;
  private readonly alb: Float32Array;
  private readonly lit: Float32Array;
  private readonly glowMask: Uint8Array;

  constructor(index: number, size: number) {
    this.s = ROOM_SCENES[index]!;
    this.size = size;
    const n = size * size;
    this.alb = new Float32Array(n * 3);
    this.lit = new Float32Array(n);
    this.glowMask = new Uint8Array(n);
  }

  rows(y0: number, y1: number): void {
    const { s, size, alb, lit, glowMask } = this;
    const { w, h, d } = s;
    const c = 1 / ROOM_BACK - 1;
    const fD = d / c;
    const col = [0, 0, 0];
    const boxes = s.boxes;
    const nb = boxes.length;
    for (let py = y0; py < Math.min(y1, size); py++) {
      const v = (py + 0.5) / size;
      const dv = v - 0.5;
      const zy = Math.abs(dv) > 1e-9 ? (0.5 / Math.abs(dv) - 1) / c : Infinity;
      for (let px = 0; px < size; px++) {
        const u = (px + 0.5) / size;
        const i = py * size + px;
        // 방 껍데기(roomRayHit와 같은 식, 할당 없이)
        const du = u - 0.5;
        const zx = Math.abs(du) > 1e-9 ? (0.5 / Math.abs(du) - 1) / c : Infinity;
        const zn = Math.min(1, zx, zy);
        const hitFace: RoomFace = zn === 1 ? 'back' : zn === zx ? (du < 0 ? 'left' : 'right') : dv < 0 ? 'floor' : 'ceil';
        let tBest = zn * d;
        const ox = u * w;
        const oy = v * h;
        const dx = ((u - 0.5) * w) / fD;
        const dy = ((v - 0.5) * h) / fD;
        let bHit = -1;
        let bAxis = 0;
        let bSign = 0;
        for (let k = 0; k < nb; k++) {
          const b = boxes[k]!;
          let tmin = 0;
          let tmax = tBest;
          let ax = -1;
          let sg = 0;
          // x
          if (Math.abs(dx) < 1e-12) {
            if (ox < b.lo[0] || ox > b.hi[0]) continue;
          } else {
            const t1 = (b.lo[0] - ox) / dx;
            const t2 = (b.hi[0] - ox) / dx;
            const tn = Math.min(t1, t2);
            const tf = Math.max(t1, t2);
            if (tn > tmin) {
              tmin = tn;
              ax = 0;
              sg = t1 < t2 ? -1 : 1;
            }
            tmax = Math.min(tmax, tf);
          }
          if (Math.abs(dy) < 1e-12) {
            if (oy < b.lo[1] || oy > b.hi[1]) continue;
          } else {
            const t1 = (b.lo[1] - oy) / dy;
            const t2 = (b.hi[1] - oy) / dy;
            const tn = Math.min(t1, t2);
            const tf = Math.max(t1, t2);
            if (tn > tmin) {
              tmin = tn;
              ax = 1;
              sg = t1 < t2 ? -1 : 1;
            }
            tmax = Math.min(tmax, tf);
          }
          {
            const t1 = b.lo[2];
            const t2 = b.hi[2];
            if (t1 > tmin) {
              tmin = t1;
              ax = 2;
              sg = -1;
            }
            tmax = Math.min(tmax, t2);
          }
          if (tmin <= tmax && tmin > 0 && tmin < tBest && ax >= 0) {
            tBest = tmin;
            bHit = k;
            bAxis = ax;
            bSign = sg;
          }
        }
        const X = ox + dx * tBest;
        const Y = oy + dy * tBest;
        const Z = tBest;
        let nx = 0;
        let ny = 0;
        let nz = 0;
        let glow = 0;
        let ao = 1;
        if (bHit >= 0) {
          const b = boxes[bHit]!;
          if (bAxis === 0) nx = bSign;
          else if (bAxis === 1) ny = bSign;
          else nz = bSign;
          glow = b.glow;
          if (glow > 0) {
            col[0] = b.col[0];
            col[1] = b.col[1];
            col[2] = b.col[2];
          } else boxAlbedo(b, X, Y, Z, bAxis, bSign, col);
          // 바닥 가까운 가구 아랫부분·뒷벽에 붙은 면은 조금 어둡게
          ao = 0.82 + 0.18 * smooth(0, 0.35, Y);
        } else {
          const f = hitFace;
          let ea = 0;
          let eb = 0;
          let ea1 = 0;
          let eb1 = 0;
          if (f === 'back') {
            nz = -1;
            col[0] = s.back[0];
            col[1] = s.back[1];
            col[2] = s.back[2];
            ea = X;
            eb = Y;
            ea1 = w;
            eb1 = h;
          } else if (f === 'left' || f === 'right') {
            nx = f === 'left' ? 1 : -1;
            col[0] = s.wall[0] * 0.96;
            col[1] = s.wall[1] * 0.96;
            col[2] = s.wall[2] * 0.96;
            ea = Z;
            eb = Y;
            ea1 = d;
            eb1 = h;
          } else if (f === 'floor') {
            ny = 1;
            floorAlbedo(s, X, Z, col);
            ea = X;
            eb = Z;
            ea1 = w;
            eb1 = d;
          } else {
            ny = -1;
            col[0] = s.ceil[0];
            col[1] = s.ceil[1];
            col[2] = s.ceil[2];
            if (s.ceilTiles) {
              const gx = Math.abs(X / 0.6 - Math.round(X / 0.6)) * 0.6;
              const gz = Math.abs(Z / 0.6 - Math.round(Z / 0.6)) * 0.6;
              const kk = Math.min(gx, gz) < 0.012 ? 0.78 : 0.97 + 0.04 * ihash(Math.floor(X / 0.6), Math.floor(Z / 0.6), 61);
              col[0] *= kk;
              col[1] *= kk;
              col[2] *= kk;
            }
            ea = X;
            eb = Z;
            ea1 = w;
            eb1 = d;
          }
          if (f !== 'floor' && f !== 'ceil') {
            // 벽 잔무늬 + 걸레받이
            const kk = 0.96 + 0.06 * vnoise(ea * 3, eb * 3, 67);
            col[0] *= kk;
            col[1] *= kk;
            col[2] *= kk;
            if (Y < 0.09) {
              col[0] *= 0.55;
              col[1] *= 0.55;
              col[2] *= 0.55;
            }
          }
          // 붙인 그림(액자·문·화이트보드·러그·천장 등)
          for (const dc of s.decals) {
            if (dc.face !== f) continue;
            if (ea < dc.a[0] || ea > dc.b[0] || eb < dc.a[1] || eb > dc.b[1]) continue;
            const edge = Math.min(ea - dc.a[0], dc.b[0] - ea, eb - dc.a[1], dc.b[1] - eb);
            if (dc.frame && edge < 0.035) {
              col[0] = dc.frame[0];
              col[1] = dc.frame[1];
              col[2] = dc.frame[2];
              glow = 0;
            } else {
              col[0] = dc.col[0];
              col[1] = dc.col[1];
              col[2] = dc.col[2];
              glow = dc.glow;
            }
          }
          // 방 모서리 그늘
          const dmin = Math.min(ea, ea1 - ea, eb, eb1 - eb);
          ao = 1 - 0.42 * Math.exp(-dmin / 0.22);
        }
        // 가구 밑·뒤 접촉 그늘
        let occ = 0;
        if (bHit < 0) {
          for (let k = 0; k < nb; k++) {
            const b = boxes[k]!;
            if (b.glow > 0) continue;
            if (ny > 0.5) {
              const ddx = Math.max(b.lo[0] - X, 0, X - b.hi[0]);
              const ddz = Math.max(b.lo[2] - Z, 0, Z - b.hi[2]);
              const dd = Math.sqrt(ddx * ddx + ddz * ddz);
              const lift = b.lo[1];
              const o = lift < 0.05 ? 0.55 * (1 - smooth(0, 0.35, dd)) : lift < 1 ? 0.42 * (1 - smooth(0, 0.3 + lift * 0.3, dd)) : 0;
              occ = Math.max(occ, o);
            } else if (nz < -0.5 && b.hi[2] > d - 0.12) {
              const ddx = Math.max(b.lo[0] - X, 0, X - b.hi[0]);
              const ddy = Math.max(b.lo[1] - Y, 0, Y - b.hi[1]);
              occ = Math.max(occ, 0.38 * (1 - smooth(0, 0.28, Math.sqrt(ddx * ddx + ddy * ddy))));
            }
          }
        }
        ao *= 1 - occ;
        // 인공조명
        let e = s.amb;
        if (glow <= 0) {
          for (const l of s.lights) {
            const lx = l.p[0] - X;
            const ly = l.p[1] - Y;
            const lz = l.p[2] - Z;
            const dist2 = lx * lx + ly * ly + lz * lz;
            const inv = 1 / Math.sqrt(dist2 + 1e-9);
            const cs = (nx * lx + ny * ly + nz * lz) * inv;
            if (cs <= 0) continue;
            const cone = l.down > 0 ? 1 - l.down + l.down * (0.08 + 0.92 * Math.max(0, ly * inv)) : 1;
            e += (l.e * cs * cone) / (dist2 + l.r * l.r);
          }
          e *= ao * (1 - occ * 0.6);
        }
        alb[i * 3] = col[0]! * (glow > 0 ? 1 : ao);
        alb[i * 3 + 1] = col[1]! * (glow > 0 ? 1 : ao);
        alb[i * 3 + 2] = col[2]! * (glow > 0 ? 1 : ao);
        lit[i] = e;
        glowMask[i] = glow > 0 ? 1 : 0;
      }
    }
  }

  finish(): PaintedRoom {
    const { size, alb, lit, glowMask } = this;
    const n = size * size;
    // 방마다 밝은 곳(95%)이 0.55가 되게 맞춘다(방 사이 밝기 차는 셰이더가 준다).
    const sample: number[] = [];
    for (let i = 0; i < n; i += 7) if (!glowMask[i]) sample.push(lit[i]!);
    sample.sort((a, b) => a - b);
    const p95 = sample[Math.floor(sample.length * 0.95)] ?? 1;
    const scale = 0.55 / Math.max(1e-6, p95);
    const data = new Uint8Array(n * 4);
    let sr = 0;
    let sg = 0;
    let sb = 0;
    let sl = 0;
    for (let i = 0; i < n; i++) {
      const L = glowMask[i] ? 1 : Math.min(1, lit[i]! * scale);
      data[i * 4] = toSrgb8(alb[i * 3]!);
      data[i * 4 + 1] = toSrgb8(alb[i * 3 + 1]!);
      data[i * 4 + 2] = toSrgb8(alb[i * 3 + 2]!);
      const a = Math.round(Math.sqrt(L) * 255);
      data[i * 4 + 3] = a;
      sr += alb[i * 3]!;
      sg += alb[i * 3 + 1]!;
      sb += alb[i * 3 + 2]!;
      sl += (a / 255) ** 2;
    }
    return { data, avg: [sr / n, sg / n, sb / n, sl / n] };
  }
}

/** 한 번에 그리는 행 수(약 10ms 안팎). */
const ROWS_PER_SLICE = 48;

export interface RoomAtlas {
  texture: DataArrayTexture;
  /** 층마다 [평균 반사율 rgb, 평균 밤 조명]. 먼 창(LOD)이 쓴다. */
  avg: [number, number, number, number][];
}

let shared: Promise<RoomAtlas> | undefined;

/** 게임 전체가 나눠 쓰는 방 그림(처음 부를 때 한 번만 그린다). */
export function roomAtlas(): Promise<RoomAtlas> {
  shared ??= buildRoomAtlas();
  return shared;
}

/**
 * 방 그림 텍스처 배열을 만든다. 한 프레임을 오래 막지 않게 행 묶음마다 쉬어 가며 그리고, 다 그리면 resolve.
 * 층마다 따로라 밉맵이 다른 방과 섞이지 않는다.
 */
export function buildRoomAtlas(size = ROOM_SIZE): Promise<RoomAtlas> {
  const layer = size * size * 4;
  const data = new Uint8Array(layer * ROOM_COUNT);
  const avg: [number, number, number, number][] = [];
  return new Promise((resolve) => {
    let i = 0;
    let row = 0;
    let job = new RoomPainter(0, size);
    const step = (): void => {
      job.rows(row, row + ROWS_PER_SLICE);
      row += ROWS_PER_SLICE;
      if (row < size) {
        setTimeout(step, 0);
        return;
      }
      const r = job.finish();
      data.set(r.data, i * layer);
      avg.push(r.avg);
      i++;
      if (i < ROOM_COUNT) {
        job = new RoomPainter(i, size);
        row = 0;
        setTimeout(step, 0);
        return;
      }
      const tex = new DataArrayTexture(data, size, size, ROOM_COUNT);
      tex.format = RGBAFormat;
      tex.type = UnsignedByteType;
      tex.colorSpace = SRGBColorSpace;
      tex.wrapS = ClampToEdgeWrapping;
      tex.wrapT = ClampToEdgeWrapping;
      tex.magFilter = LinearFilter;
      tex.minFilter = LinearMipmapLinearFilter;
      tex.generateMipmaps = true;
      tex.anisotropy = 4;
      tex.needsUpdate = true;
      resolve({ texture: tex, avg });
    };
    step();
  });
}
