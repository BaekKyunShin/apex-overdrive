import { Vector4 } from 'three';
import { STAMP_KINDS, type Stamp, type StampAxis } from './bodySpec';

export const STAMP_AXIS: Record<StampAxis, number> = { side: 0, top: 1, front: 2, rear: 3 };

export interface PackedStamp {
  /** (종류, 축, 중심 u, 중심 v) */
  a: Vector4;
  /** (반폭 u, 반폭 v, 모서리 반지름, 회전 rad) */
  b: Vector4;
  /** (깊이 최소, 깊이 최대, 향함 기준, 라이트 무늬) */
  c: Vector4;
  /** (cos 기울기, sin 기울기, 0, 0) — 앞 무늬를 위쪽으로 기울여 투영. */
  d: Vector4;
}

/** 무늬 하나를 셰이더 uniform 네 개로 묶는다. 기울인 앞 무늬는 3D 중심(center, z)에서 투영 중심·깊이를 계산한다. */
export function packStamp(st: Stamp): PackedStamp {
  const tilt = st.axis === 'front' ? ((st.tilt ?? 0) * Math.PI) / 180 : 0;
  const cos = Math.cos(tilt);
  const sin = Math.sin(tilt);
  const cu = st.center[0];
  let cv = st.center[1];
  let depth = st.depth;
  if (tilt !== 0) {
    const z = st.z ?? 0;
    cv = st.center[1] * cos - z * sin;
    const d0 = st.center[1] * sin + z * cos;
    depth ??= [d0 - 0.25, d0 + 0.25];
  }
  const half = st.half;
  return {
    a: new Vector4(STAMP_KINDS[st.kind], STAMP_AXIS[st.axis], cu, cv),
    b: new Vector4(half[0], half[1], Math.min(st.radius ?? 0, Math.min(half[0], half[1])), ((st.rotate ?? 0) * Math.PI) / 180),
    c: new Vector4(depth?.[0] ?? -99, depth?.[1] ?? 99, st.facing ?? 0.15, st.style ?? 0),
    d: new Vector4(cos, sin, 0, 0),
  };
}

/** 셰이더와 같은 투영(검증용): 모델 좌표 점 → 무늬 평면 좌표(u, v)와 깊이. 앞 축만. */
export function projectStamp(p: PackedStamp, x: number, y: number, z: number): { u: number; v: number; depth: number } {
  const cos = p.d.x;
  const sin = p.d.y;
  return { u: Math.abs(x) - p.a.z, v: y * cos - z * sin - p.a.w, depth: y * sin + z * cos };
}
