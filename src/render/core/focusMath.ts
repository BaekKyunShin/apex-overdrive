import { clamp, smoothstep } from '../../core/math';

/**
 * 메뉴 배경의 얕은 피사계 심도(focusBlur.ts) 수식. 셰이더(FOCUS_MATH_GLSL)와 같은 식을 TS로도 두어 시험한다.
 * 상수를 바꾸면 GLSL에도 그대로 들어간다.
 */

/** 가장 흐린 곳의 번짐 반지름(화면 높이 비율). */
export const FOCUS_RADIUS = 0.02;
/** 흐림 표본 고리 수: 가운데 1 + 고리 k마다 6k개. */
export const FOCUS_RINGS = 4;
export const FOCUS_TAPS = 1 + 3 * FOCUS_RINGS * (FOCUS_RINGS + 1);
/** 표본의 번짐 원 밖으로 무게가 0이 되기까지의 폭(반지름 비율): 고리 간격의 절반. */
const COVER_SOFT = 0.5 / FOCUS_RINGS;

/** 번짐 크기 식의 배수: (1/start − 1/거리)에 곱하면 start + range에서 1이 된다. */
export function focusScale(start: number, range: number): number {
  return 1 / (1 / start - 1 / (start + range));
}

/**
 * 번짐 크기(0~1). dist = 카메라 축 거리(m). start까지는 0(또렷), 그 뒤로 실제 렌즈처럼 1/거리 차에 비례해 커져
 * start + range에서 1에 닿는다. 초점보다 가까운 쪽은 흐리지 않는다(차 앞 노면·차 자체가 번지지 않게).
 */
export function focusCoc(dist: number, start: number, range: number): number {
  return clamp((1 / start - 1 / dist) * focusScale(start, range), 0, 1);
}

export interface FocusTap {
  x: number;
  y: number;
  /** 가운데에서의 거리(0~1). */
  r: number;
}

/** 단위 원 안 표본: 가운데 + 같은 간격의 고리(고리 k에 6k개, 고리마다 반 칸씩 돌려 놓는다). */
export function focusTaps(rings: number): FocusTap[] {
  const out: FocusTap[] = [{ x: 0, y: 0, r: 0 }];
  for (let k = 1; k <= rings; k++) {
    const n = 6 * k;
    const r = k / rings;
    for (let i = 0; i < n; i++) {
      const a = ((i + (k % 2) * 0.5) / n) * Math.PI * 2;
      out.push({ x: Math.cos(a) * r, y: Math.sin(a) * r, r });
    }
  }
  return out;
}

/**
 * 가운데에서 r(반지름 비율) 떨어진 표본(번짐 크기 coc)이 가운데 픽셀에 보태는 무게.
 * 표본의 번짐 원이 가운데까지 닿을 때만 보탠다 → 또렷한 것(차, coc 0)은 흐린 배경으로 번져 나오지 않는다(후광 없음).
 */
export function tapCover(coc: number, r: number): number {
  return coc * (1 - smoothstep(coc, coc + COVER_SOFT, r));
}

/** 셰이더용 같은 식. uFocus = (1/start, focusScale). */
export const FOCUS_MATH_GLSL = /* glsl */ `
float focusCoc(float dist, vec2 f) {
  return clamp((f.x - 1.0 / max(dist, 1e-3)) * f.y, 0.0, 1.0);
}
float tapCover(float coc, float r) {
  return coc * (1.0 - smoothstep(coc, coc + ${COVER_SOFT.toFixed(5)}, r));
}
`;
