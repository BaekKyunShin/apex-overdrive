import type { ProfilePoints } from './profile';

/**
 * 차체 형상 데이터. 모델 좌표: +Z 전방, +X 왼쪽, Y 위, 원점은 무게중심 아래 바닥.
 * 프로파일의 t는 0 = 뒤끝, 1 = 앞끝. 높이는 m, 폭은 반폭(전폭/2) 대비 비율.
 *
 * 단면 키포인트(한쪽, 아래 → 위 → 중앙):
 *   K0 아래 가장자리(wLow, bottom/아치) → K1 하단 옆면 → K2 최대 폭(wBody, mid) → K3 어깨
 *   → K4 벨트라인(wBelt, belt: 창 아래선·펜더 꼭대기) → K5 루프 레일/후드 가장자리(wRoof, roofEdge)
 *   → K6 크라운 → K7 중앙(top)
 */
export interface BodyProfiles {
  top: ProfilePoints;
  roofEdge: ProfilePoints;
  belt: ProfilePoints;
  mid: ProfilePoints;
  bottom: ProfilePoints;
  wBody: ProfilePoints;
  wBelt: ProfilePoints;
  wRoof: ProfilePoints;
  wLow: ProfilePoints;
}

/** 평면도에서 앞·뒤 끝 둥글림. power 2 = 타원, 클수록 각진 모서리. */
export interface EndRound {
  radius: number;
  power: number;
}

/** 유리 위치(t 단위). */
export interface GlassSpec {
  /** 앞유리 아랫선(카울). */
  cowl: number;
  /** 앞유리 윗선(지붕 앞). */
  roofFront: number;
  /** 지붕 뒤(뒷유리 윗선 또는 C필러 위). */
  roofRear: number;
  /** 옆 창 뒤끝(벨트라인 높이). */
  quarter: number;
  /** B필러 중심(t). 없으면 생략. */
  bPillar?: number;
  /** 뒷유리 아랫선(t). 없으면 뒷유리 없음(엔진 커버 등). */
  rearGlassBottom?: number;
  /** A필러 폭(m). */
  pillar?: number;
}

export const STAMP_KINDS = {
  opening: 1, // 검은 흡기구(메시 그릴)
  louver: 2, // 루버(가로 슬랫)
  headlight: 3,
  taillight: 4,
  carbon: 5,
  accent: 6, // 강조색 도장(줄무늬 등)
  chrome: 7,
  trim: 8, // 유광 검정
  seam: 9, // 패널 틈(윤곽선만)
  amber: 10, // 방향지시등
  letters: 11, // 뒷면 브랜드 레터링(텍스처)
} as const;
export type StampKind = keyof typeof STAMP_KINDS;

/** 투영 축: side = 옆에서(z,y), top = 위에서(x,z), front = 앞에서(x,y), rear = 뒤에서(x,y). */
export type StampAxis = 'side' | 'top' | 'front' | 'rear';

/**
 * 차체 표면에 찍는 무늬(셰이더 마스크). 좌우 대칭(|x| 기준).
 * center/half는 투영 평면 좌표(m): side → (z, y), top → (x, z), front/rear → (x, y).
 */
export interface Stamp {
  kind: StampKind;
  axis: StampAxis;
  center: [number, number];
  half: [number, number];
  radius?: number;
  /** 회전(도). */
  rotate?: number;
  /** 투영 축 방향 깊이 범위 [최소, 최대] — 반대편 면에 찍히지 않게. */
  depth?: [number, number];
  /** 이 정도 이상 투영 방향을 향한 면에만(법선 성분). 기본 0.15. */
  facing?: number;
  /** 라이트 무늬 종류(0 기본, 1 = 911식 4점 DRL, 2 = 가로 LED 바). */
  style?: number;
  /** 앞 무늬만: 위로 기울인 투영 각(도). 0이면 정면. 펜더 위 원형 램프처럼 비스듬한 면에 둥글게 찍는다. */
  tilt?: number;
  /** 기울인 앞 무늬의 중심 z(m). center는 이때 (x, y) 3D 위치. */
  z?: number;
}

export type WingType = 'none' | 'ducktail' | 'swanNeck' | 'pedestal';

export interface PartsSpec {
  wing: WingType;
  /** 윙 높이(바닥 기준 m)·위치(t)·폭(반폭 비율)·코드 길이(m). */
  wingHeight?: number;
  wingT?: number;
  wingSpan?: number;
  wingChord?: number;
  /** 배기구: 중앙 2개 / 양쪽 2개 / 양쪽 4개 등. x는 중심에서 거리(m). */
  exhausts: { x: number; y: number; r: number; shape?: 'round' | 'oval' | 'square' }[];
  mirrors: { t: number; style?: 'stalk' | 'door' };
  splitter: boolean;
  diffuserFins: number;
  /** 사이드 스커트 두께(m), 0이면 없음. */
  sideSkirt: number;
}

export interface WheelStyle {
  spokes: number;
  /** 스포크 반폭(m) — 허브 쪽/바깥 쪽. */
  spokeHub: number;
  spokeRim: number;
  /** 스포크가 두 갈래(split)인지. */
  split?: boolean;
  /** 오목함(m). */
  concave: number;
  rimColor: number;
  lipColor?: number;
  caliperColor: number;
  centerLock?: boolean;
  /** 타이어 폭(m) 앞/뒤. */
  tireFront: number;
  tireRear: number;
  /** 림 반지름(m, 인치/2). */
  rimRadius: number;
}

export interface Livery {
  paint: number;
  /** 메탈릭(0 솔리드 ~ 1 강한 메탈릭). */
  metallic: number;
  carbonRoof?: boolean;
  carbonHood?: boolean;
  accent?: number;
}

export interface BodySpec {
  frontOverhang: number;
  profiles: BodyProfiles;
  nose: EndRound;
  tail: EndRound;
  glass: GlassSpec;
  archGap: number;
  /** 아치 위 펜더가 바깥으로 부푸는 정도(반폭 비율). */
  archFlare: number;
  /** 벨트(K4) 어깨선 주름 세기(0 매끈 ~ 1 날카로움)를 t에 따라. 없으면 0. */
  shoulderCrease?: ProfilePoints;
  stamps: Stamp[];
  parts: PartsSpec;
  wheel: WheelStyle;
  livery: Livery;
  /** 뒷면 레터링(실제 차처럼 브랜드명). 없으면 생략. */
  letters?: { text: string; y: number; width: number; height: number; tracking?: number };
}
