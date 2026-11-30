import { BufferAttribute, BufferGeometry, Float32BufferAttribute, Sphere, Vector3 } from 'three';
import { glf } from './waves';

/**
 * 카메라를 따라다니는 바다 수면 격자: 원점 중심 동심 고리(중심은 작은 원판).
 * 고리 간격은 안쪽 `inner`에서 시작해 바깥으로 일정 비율씩 늘어나 `outer`(수평선)까지 간다 —
 * 화면에서 정점 간격이 거리와 상관없이 비슷해진다(가까운 물결은 촘촘히, 먼바다는 성기게).
 */
export interface OceanGridOptions {
  /** 첫 고리 반지름 = 가장 안쪽 간격(m). */
  inner: number;
  /** 고리 수. */
  rings: number;
  /** 둘레 칸 수. */
  segments: number;
  /** 마지막 고리 반지름의 최소값(m). */
  outer: number;
}

export const OCEAN_GRID_DEFAULTS: Readonly<OceanGridOptions> = { inner: 1.0, rings: 140, segments: 256, outer: 8000 };

export interface OceanGrid {
  /** position(y = 0)만 있는 격자. 정점 0이 중심, 그다음 고리마다 둘레 칸 수만큼. */
  geometry: BufferGeometry;
  /** 고리 반지름(안쪽부터, 길이 = rings). */
  radii: Float64Array;
  /** 이웃 고리 간격 비(바깥 간격 / 안쪽 간격). */
  ratio: number;
  /**
   * 카메라를 따라 옮길 때 맞출 단위(m) = 가장 안쪽 간격. 카메라 바로 아래 정점이 늘 같은 세계 좌표 격자에
   * 놓여 가까운 물결의 표본 위치가 흔들리지 않는다. 먼 고리는 짧은 파를 LOD로 빼므로(waves.lodFade) 미끄러져도 티가 없다.
   */
  snap: number;
  /** 중심에서 r(m) 떨어진 곳의 격자 간격(반지름 방향·둘레 방향 중 큰 값). waves의 spacing 인자로 넘긴다. */
  spacingAt(r: number): number;
  /** spacingAt과 같은 식의 GLSL `float seaGridSpacing(float r)`. */
  glsl: string;
}

/** inner·(q^R − 1)/(q − 1) ≥ outer를 만족하는 가장 작은 비율 q(이분법). */
function solveRatio(inner: number, rings: number, outer: number): number {
  const target = outer * (1 + 1e-9);
  if (inner * rings >= target) return 1;
  const reach = (q: number) => (inner * (Math.pow(q, rings) - 1)) / (q - 1);
  let lo = 1;
  let hi = 2;
  while (reach(hi) < target) hi *= 2;
  for (let i = 0; i < 200; i++) {
    const mid = (lo + hi) / 2;
    if (reach(mid) >= target) hi = mid;
    else lo = mid;
  }
  return hi;
}

export function oceanGrid(opts: Readonly<OceanGridOptions> = OCEAN_GRID_DEFAULTS): OceanGrid {
  const { inner, rings, segments, outer } = opts;
  const q = solveRatio(inner, rings, outer);
  const radii = new Float64Array(rings);
  for (let j = 1; j <= rings; j++) radii[j - 1] = q === 1 ? inner * j : (inner * (Math.pow(q, j) - 1)) / (q - 1);

  const count = 1 + rings * segments;
  const pos = new Float32Array(count * 3);
  for (let j = 0; j < rings; j++) {
    const r = radii[j]!;
    for (let s = 0; s < segments; s++) {
      const a = (2 * Math.PI * s) / segments;
      const v = 1 + j * segments + s;
      pos[v * 3] = r * Math.cos(a);
      pos[v * 3 + 2] = r * Math.sin(a);
    }
  }

  const triangles = segments + (rings - 1) * segments * 2;
  const index = count <= 65536 ? new Uint16Array(triangles * 3) : new Uint32Array(triangles * 3);
  let o = 0;
  // 중심 원판: (중심, 다음 칸, 이 칸) 순서가 +y를 향한다.
  for (let s = 0; s < segments; s++) {
    index[o++] = 0;
    index[o++] = 1 + ((s + 1) % segments);
    index[o++] = 1 + s;
  }
  // 고리 사이 사각형: 안쪽 a0·a1, 바깥 b0·b1 → (a0, a1, b0), (a1, b1, b0)
  for (let j = 0; j < rings - 1; j++) {
    const inBase = 1 + j * segments;
    const outBase = inBase + segments;
    for (let s = 0; s < segments; s++) {
      const s1 = (s + 1) % segments;
      const a0 = inBase + s;
      const a1 = inBase + s1;
      const b0 = outBase + s;
      const b1 = outBase + s1;
      index[o++] = a0;
      index[o++] = a1;
      index[o++] = b0;
      index[o++] = a1;
      index[o++] = b1;
      index[o++] = b0;
    }
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(pos, 3));
  geometry.setIndex(new BufferAttribute(index, 1));
  geometry.boundingSphere = new Sphere(new Vector3(), radii[rings - 1]!);

  const around = (2 * Math.PI) / segments;
  const spacingAt = (r: number): number => Math.max(inner + (q - 1) * r, around * r);
  const glsl = `float seaGridSpacing(float r) { return max(${glf(inner)} + ${glf(q - 1)} * r, ${glf(around)} * r); }\n`;
  return { geometry, radii, ratio: q, snap: inner, spacingAt, glsl };
}
