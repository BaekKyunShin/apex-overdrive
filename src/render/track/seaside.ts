import type { Track } from '../../sim/track/track';

/**
 * 바다 쪽 낮은 방호벽(해안 도로 구간). 트랙 점에서 그쪽 벽 + probe(m)가 바다면 해안 구간이다(B3 "해안 비율"과 같은 기준).
 * 짧은 틈은 메우고(close) 짧은 조각은 버린 뒤(open), ramp(m)에 걸쳐 높이가 부드럽게 바뀌게 한다.
 */
export const SEASIDE = { probe: 40, close: 20, ramp: 25 } as const;

/**
 * 바다 쪽 방호벽 높이(m): 광고판 없는 연석 수준 콘크리트 받침. 그 위는 약 1m 유리 판이라 투명하고, 수평선 아래 보이는 범위는
 * 이 윗선이 정한다(추적 카메라 눈 1.7m, 벽까지 약 10.8m면 8°가 넘는다).
 */
export const SEASIDE_KERB = 0.12;

/**
 * 바다 쪽 산책로 높이(m): 노면(해안 스위퍼 2.8m)보다 낮춘 물가 보도. 안벽 갓돌도 이 높이를 따라 내려와(수면 위 약 2.2m)
 * 추적 카메라에서 갓돌 너머로 가까운 물이 보인다(보도가 노면 높이면 갓돌 윗선이 물을 거의 다 가린다).
 */
export const SEASIDE_PROMENADE = 0.8;

/** 바다 쪽 방호벽 너머 땅 높이: 노면에서 산책로 높이까지 blend로(노면보다 높아지지 않는다). */
export function promenadeY(roadY: number, blend: number): number {
  return roadY + (Math.min(roadY, SEASIDE_PROMENADE) - roadY) * blend;
}

/** 트랙 샘플마다 쪽별 "낮은 방호벽 정도"(0 = 원래 벽·펜스, 1 = 낮은 벽 + 유리 난간). */
export interface SeasideProfile {
  left: Float32Array;
  right: Float32Array;
}

/** 벽 높이: 원래 높이에서 낮은 방호벽까지 blend로 섞는다. */
export function wallHeightAt(height: number, blend: number): number {
  return height + (SEASIDE_KERB - height) * blend;
}

/** 원형 배열에서 [i−r, i+r] 안의 1 개수(누적합). */
function windowCount(mask: Uint8Array, r: number): Int32Array {
  const n = mask.length;
  const pre = new Int32Array(n * 3 + 1);
  for (let k = 0; k < n * 3; k++) pre[k + 1] = pre[k]! + mask[k % n]!;
  const out = new Int32Array(n);
  for (let i = 0; i < n; i++) out[i] = pre[n + i + r + 1]! - pre[n + i - r]!;
  return out;
}

function dilate(mask: Uint8Array, r: number): Uint8Array {
  const c = windowCount(mask, r);
  return Uint8Array.from(c, (v) => (v > 0 ? 1 : 0));
}

function erode(mask: Uint8Array, r: number): Uint8Array {
  const c = windowCount(mask, r);
  return Uint8Array.from(c, (v) => (v === 2 * r + 1 ? 1 : 0));
}

function sideProfile(track: Track, side: 1 | -1, isSea: (x: number, z: number) => boolean): Float32Array {
  const n = track.count;
  const raw = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const wall = side > 0 ? track.wallLeft[i]! : track.wallRight[i]!;
    const d = side * (wall + SEASIDE.probe);
    raw[i] = isSea(track.px[i]! + track.lx[i]! * d, track.pz[i]! + track.lz[i]! * d) ? 1 : 0;
  }
  const r = Math.max(1, Math.round(SEASIDE.close / track.spacing));
  const closed = erode(dilate(raw, r), r);
  const opened = dilate(erode(closed, r), r);
  const h = Math.max(1, Math.round(SEASIDE.ramp / 2 / track.spacing));
  const sum = windowCount(opened, h);
  return Float32Array.from(sum, (v) => v / (2 * h + 1));
}

/** 바다 쪽 낮은 방호벽 구간(쪽별 0~1). */
export function seasideProfile(track: Track, isSea: (x: number, z: number) => boolean): SeasideProfile {
  return { left: sideProfile(track, 1, isSea), right: sideProfile(track, -1, isSea) };
}
