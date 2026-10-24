import { BUILDING_STYLE } from './cityPlan';

/**
 * 고층 창: 유리 종류·방 나누기·거리별 비용(LOD)·밝기 조절값.
 * 셰이더(buildingMaterial)와 같은 식을 TS로도 두어 시험한다. 해시는 GLSL bHash와 같은 식(정밀도만 다름).
 */

/** 방 종류(실내 그림 묶음). */
export const ROOM_KIND = { office: 0, home: 1 } as const;
/** 방 그림 층 수: 사무 6장 + 집 6장(interiorAtlas). */
export const ROOM_LAYERS_PER_KIND = 6;
export const ROOM_LAYERS = ROOM_LAYERS_PER_KIND * 2;

/** 실내 매핑을 다 그리는 거리(m)와 평균색으로 다 바뀌는 거리. */
export const INTERIOR_NEAR = 200;
export const INTERIOR_FAR = 250;
/** 창 칸이 화면에서 이 픽셀 수보다 작으면 실내를 평균색으로(시차가 안 보이고 반짝이기만 한다). */
export const INTERIOR_PX0 = 2.5;
export const INTERIOR_PX1 = 6;

export interface GlassType {
  key: 'clear' | 'blue' | 'green' | 'bronze' | 'silver';
  /** 정면 반사율(선형). 비스듬할수록 1로 오른다(프레넬). */
  f0: [number, number, number];
  /** 유리를 지나 실내가 보이는 비율(색). */
  transmit: [number, number, number];
  /** 표면 거칠기. */
  rough: number;
}

/** 유리 종류: 투명(주거), 코팅 유리 4종(푸른·초록·청동·은색 반사). */
export const GLASS_TYPES: readonly GlassType[] = [
  { key: 'clear', f0: [0.045, 0.047, 0.048], transmit: [0.86, 0.9, 0.88], rough: 0.02 },
  { key: 'blue', f0: [0.07, 0.12, 0.18], transmit: [0.42, 0.58, 0.72], rough: 0.02 },
  { key: 'green', f0: [0.07, 0.14, 0.12], transmit: [0.46, 0.68, 0.58], rough: 0.02 },
  { key: 'bronze', f0: [0.15, 0.11, 0.075], transmit: [0.55, 0.42, 0.3], rough: 0.025 },
  { key: 'silver', f0: [0.2, 0.21, 0.22], transmit: [0.3, 0.31, 0.32], rough: 0.015 },
];
const GLASS_INDEX = Object.fromEntries(GLASS_TYPES.map((g, i) => [g.key, i])) as Record<GlassType['key'], number>;

/**
 * 밝기 조절값(한곳). lookdev가 노출을 바꾸면 여기만 맞춘다. 모두 셰이더 유니폼이라 실행 중에도 바꿀 수 있다.
 * - interiorDay: 낮 실내 반사율 배수(장면 빛을 받는다). 클수록 낮에 방 안이 잘 보인다.
 * - nightGain: 밤에 켜진 방(벽·바닥) 밝기. fixtureGain: 천장 등·전등갓 자체 밝기(블룸).
 * - dayLights: 낮에 켜 둔 사무실 조명 밝기(밤 대비).
 * - coverDay: 블라인드·커튼 낮 반사율 배수. coverGlow: 켜진 방 뒤에서 비치는 커튼·블라인드 밝기.
 * - farGlow: 먼 창(실내 평균색) 밤 밝기 배수.
 * - oppGlow: 유리에 비친 맞은편 건물 창 불빛 밝기.
 */
export const WINDOW_LOOK = {
  interiorDay: 0.45,
  nightGain: 2.4,
  fixtureGain: 5.0,
  dayLights: 0.12,
  coverDay: 0.55,
  coverGlow: 0.9,
  farGlow: 1.0,
  oppGlow: 0.5,
};

export interface WindowSpec {
  /** GLASS_TYPES 번호. */
  glass: number;
  /** ROOM_KIND. */
  kind: number;
  /** 밤에 불 켜진 방 비율 배수(0.1~1). */
  occupancy: number;
  /** 0~1: 이 건물 전등 색온도 쪽(높을수록 따뜻함 비율이 큼). */
  warmth: number;
}

function fract(x: number): number {
  return x - Math.floor(x);
}

/** GLSL bHash(vec2)와 같은 식. */
export function hash12(x: number, y: number): number {
  let ax = fract(x * 0.1031);
  let ay = fract(y * 0.1031);
  let az = fract(x * 0.1031);
  const d = ax * (ay + 33.33) + ay * (az + 33.33) + az * (ax + 33.33);
  ax += d;
  ay += d;
  az += d;
  return fract((ax + ay) * az);
}

function pick(r: number, table: [GlassType['key'], number][]): number {
  let acc = 0;
  for (const [k, w] of table) {
    acc += w;
    if (r < acc) return GLASS_INDEX[k];
  }
  return GLASS_INDEX[table[table.length - 1]![0]];
}

/** 건물 하나의 창 성질(유리 종류·방 종류·점유율). 시드만 쓰므로 도시 배치는 그대로다. */
export function windowSpec(style: number, seed: number, facade: string): WindowSpec {
  const r = fract(seed * 13.17 + 0.29);
  const kind = style === BUILDING_STYLE.glass || style === BUILDING_STYLE.office || style === BUILDING_STYLE.pit ? ROOM_KIND.office : ROOM_KIND.home;
  let glass: number;
  if (facade === 'glass')
    glass = pick(r, [
      ['blue', 0.3],
      ['green', 0.2],
      ['bronze', 0.17],
      ['silver', 0.23],
      ['clear', 0.1],
    ]);
  else if (facade === 'office')
    glass = pick(r, [
      ['blue', 0.24],
      ['green', 0.2],
      ['bronze', 0.12],
      ['silver', 0.14],
      ['clear', 0.3],
    ]);
  else
    glass = pick(r, [
      ['clear', 0.76],
      ['green', 0.12],
      ['bronze', 0.07],
      ['blue', 0.05],
    ]);
  const occ = (0.15 + 0.85 * fract(seed * 7.13)) * (style === BUILDING_STYLE.warehouse ? 0.3 : style === BUILDING_STYLE.office ? 0.6 : 1);
  return { glass, kind, occupancy: Math.max(0.1, Math.min(1, occ)), warmth: fract(seed * 5.71) };
}

/**
 * 한 층(floor)의 칸 cellX가 속한 방: 시작 칸·칸 수. 방 가로/층고 비를 사무실 1.6~2.6(트인 사무 공간),
 * 집 1~1.6으로 층마다 정하고 칸 폭(cellAspect = 칸 가로/세로)에 맞춰 반올림한다(방 그림이 덜 늘어난다).
 */
export function roomSpan(cellX: number, floor: number, seed: number, kind: number, cellAspect = 1): { start: number; width: number } {
  const h = hash12(floor * 1.7 + 0.3, seed * 91.7);
  const target = kind === ROOM_KIND.office ? 1.6 + h : 1 + 0.6 * h;
  const width = Math.max(1, Math.round(target / cellAspect));
  return { start: Math.floor(cellX / width) * width, width };
}

/** 방 깊이(m): h = 방 해시(0~1). 사무실 층고의 2~3.2배, 집 1.3~2배. */
export function roomDepth(h: number, kind: number, cellH: number): number {
  return cellH * (kind === ROOM_KIND.office ? 2 + 1.2 * h : 1.3 + 0.7 * h);
}

/** 방 그림 층: 사무 0~5, 집 6~11. */
export function roomLayer(h: number, kind: number): number {
  return kind * ROOM_LAYERS_PER_KIND + Math.min(ROOM_LAYERS_PER_KIND - 1, Math.floor(h * ROOM_LAYERS_PER_KIND));
}

function smoothstep(a: number, b: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/** 실내 매핑 비중(1 = 다 그림, 0 = 평균색만): 거리(m)와 창 칸의 화면 크기(픽셀). */
export function interiorWeight(distance: number, cellPx: number): number {
  return (1 - smoothstep(INTERIOR_NEAR, INTERIOR_FAR, distance)) * smoothstep(INTERIOR_PX0, INTERIOR_PX1, cellPx);
}

const f = (x: number): string => (Number.isInteger(x) ? `${x}.0` : `${x}`);
const v3 = (c: readonly number[]): string => `vec3(${c.map(f).join(', ')})`;

/** 셰이더 쪽 같은 식(bHash 뒤에 넣는다). */
export const WINDOW_ROOMS_GLSL = /* glsl */ `
#define ROOM_LAYERS ${ROOM_LAYERS}
#define GLASS_TYPES ${GLASS_TYPES.length}
const vec3 GLASS_F0[${GLASS_TYPES.length}] = vec3[](${GLASS_TYPES.map((g) => v3(g.f0)).join(', ')});
const vec3 GLASS_T[${GLASS_TYPES.length}] = vec3[](${GLASS_TYPES.map((g) => v3(g.transmit)).join(', ')});
const float GLASS_ROUGH[${GLASS_TYPES.length}] = float[](${GLASS_TYPES.map((g) => f(g.rough)).join(', ')});
float roomWidthCells(float floorId, float seed, float kind, float cellAspect) {
  float h = bHash(vec2(floorId * 1.7 + 0.3, seed * 91.7));
  float target = kind < 0.5 ? 1.6 + h : 1.0 + 0.6 * h;
  return max(1.0, floor(target / cellAspect + 0.5));
}
float roomDepthM(float h, float kind, float cellH) {
  return cellH * (kind < 0.5 ? 2.0 + 1.2 * h : 1.3 + 0.7 * h);
}
float roomLayerOf(float h, float kind) {
  return kind * ${f(ROOM_LAYERS_PER_KIND)} + min(${f(ROOM_LAYERS_PER_KIND - 1)}, floor(h * ${f(ROOM_LAYERS_PER_KIND)}));
}
float interiorWeight(float dist, float cellPx) {
  return (1.0 - smoothstep(${f(INTERIOR_NEAR)}, ${f(INTERIOR_FAR)}, dist)) * smoothstep(${f(INTERIOR_PX0)}, ${f(INTERIOR_PX1)}, cellPx);
}
`;
