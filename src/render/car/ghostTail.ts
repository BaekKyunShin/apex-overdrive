/**
 * 반투명한 차의 미등 덮개 무늬(순수 계산, 차를 처음 보일 때 한 번).
 *
 * 전조등을 켜는 조건(밤·노을·악천후)이면 미등 모양 전체를 밝힌다. 예전에는 뒤쪽 램프 무리(가벼운 버전 정점 무늬 7) 전체를 칠했는데,
 * 램프 무리에는 미등 말고도 작은 부품(반사판·통풍구 장식 등)이 섞여 있고, 덮개 유리 바로 밑 면은 깊이 차이가 깊이 당김
 * (ghostCar의 DEPTH_BIAS)보다 작아 덮개 사이로 듬성듬성 비친다 — 가까이서 보면 뒤쪽·지붕에 붉은 점이 흩어졌다.
 * 그래서 칠하는 곳을 맨 앞 면인 덮개로 옮긴다: 미등 렌즈(따로 있는 차)는 통째로, 렌즈가 유리 재질에 섞인 차(812·720S·AMG)는
 * 뒤 램프 속에 붙어 있는 유리 정점만(이 무늬). 덮개는 매끈한 한 면이라 모양이 깨끗하다.
 */

/** 정점(xyz 나열)마다 가장 가까운 램프 점(xyz 나열)까지 거리로 무늬를 낸다: near 안 1, far 밖 0, 사이는 smoothstep으로 줄어든다. */
export function tailCoverMask(positions: ArrayLike<number>, lamps: ArrayLike<number>, near: number, far: number): Float32Array {
  const n = Math.floor(positions.length / 3);
  const out = new Float32Array(n);
  const count = Math.floor(lamps.length / 3);
  if (count === 0) return out;
  // 칸 크기 far의 격자: 한 정점은 둘레 27칸만 본다(램프 점 수만 개 × 유리 정점 수천 개). 칸 번호는 정수 해시(겹치면 한 목록에
  // 남의 점이 섞일 뿐 거리는 실제로 재므로 결과는 같다).
  const cell = far;
  const key = (x: number, y: number, z: number): number => Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791);
  const grid = new Map<number, number[]>();
  for (let i = 0; i < count; i++) {
    const k = key(Math.floor(lamps[i * 3]! / cell), Math.floor(lamps[i * 3 + 1]! / cell), Math.floor(lamps[i * 3 + 2]! / cell));
    let list = grid.get(k);
    if (!list) grid.set(k, (list = []));
    list.push(i);
  }
  const far2 = far * far;
  const near2 = near * near;
  for (let v = 0; v < n; v++) {
    const x = positions[v * 3]!;
    const y = positions[v * 3 + 1]!;
    const z = positions[v * 3 + 2]!;
    const cx = Math.floor(x / cell);
    const cy = Math.floor(y / cell);
    const cz = Math.floor(z / cell);
    let best = far2;
    search: for (let dx = -1; dx <= 1; dx++)
      for (let dy = -1; dy <= 1; dy++)
        for (let dz = -1; dz <= 1; dz++) {
          const list = grid.get(key(cx + dx, cy + dy, cz + dz));
          if (!list) continue;
          for (const i of list) {
            const ex = lamps[i * 3]! - x;
            const ey = lamps[i * 3 + 1]! - y;
            const ez = lamps[i * 3 + 2]! - z;
            const d2 = ex * ex + ey * ey + ez * ez;
            if (d2 < best) best = d2;
            // near 안이면 더 볼 것 없이 1.
            if (best <= near2) break search;
          }
        }
    if (best >= far2) continue;
    const d = Math.sqrt(best);
    if (d <= near) {
      out[v] = 1;
      continue;
    }
    const t = (d - near) / (far - near);
    out[v] = 1 - t * t * (3 - 2 * t);
  }
  return out;
}
