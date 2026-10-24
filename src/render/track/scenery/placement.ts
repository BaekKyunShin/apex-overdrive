import type { Track } from '../../../sim/track/track';

/**
 * 장식 배치용 트랙 거리장: 트랙 샘플을 격자에 나눠 담아 "이 점이 도로·런오프에 걸리는가"를 빠르게 답한다.
 * 고가도로 아래처럼 높이가 다른 구간도 평면 기준으로 막는다(건물은 땅에 서므로).
 */
export class TrackField {
  private readonly track: Track;
  private readonly cell: number;
  private readonly buckets = new Map<number, number[]>();
  private readonly maxWall: number;

  constructor(track: Track, cell = 16) {
    this.track = track;
    this.cell = cell;
    let maxWall = 0;
    for (let i = 0; i < track.count; i++) {
      const k = this.key(Math.floor(track.px[i]! / cell), Math.floor(track.pz[i]! / cell));
      let b = this.buckets.get(k);
      if (!b) this.buckets.set(k, (b = []));
      b.push(i);
      maxWall = Math.max(maxWall, track.wallLeft[i]!, track.wallRight[i]!);
    }
    this.maxWall = maxWall;
  }

  private key(cx: number, cz: number): number {
    return (cx + 32768) * 65536 + (cz + 32768);
  }

  private forNear(x: number, z: number, radius: number, fn: (i: number) => boolean | void): void {
    const c = this.cell;
    const r = Math.ceil(radius / c);
    const cx = Math.floor(x / c);
    const cz = Math.floor(z / c);
    for (let dx = -r; dx <= r; dx++) {
      for (let dz = -r; dz <= r; dz++) {
        const b = this.buckets.get(this.key(cx + dx, cz + dz));
        if (!b) continue;
        for (const i of b) if (fn(i) === true) return;
      }
    }
  }

  /** 중심선까지 최단 거리(maxSearch를 넘으면 maxSearch). */
  distance(x: number, z: number, maxSearch = 400): number {
    let best = maxSearch;
    for (let radius = this.cell; radius <= maxSearch; radius *= 2) {
      this.forNear(x, z, radius, (i) => {
        const d = Math.hypot(x - this.track.px[i]!, z - this.track.pz[i]!);
        if (d < best) best = d;
      });
      if (best < radius) break;
    }
    return best;
  }

  /** 가장 가까운 샘플 index(maxSearch 안에 없으면 −1). */
  nearest(x: number, z: number, maxSearch = 400): number {
    let best = maxSearch;
    let idx = -1;
    for (let radius = this.cell; radius <= maxSearch; radius *= 2) {
      this.forNear(x, z, radius, (i) => {
        const d = Math.hypot(x - this.track.px[i]!, z - this.track.pz[i]!);
        if (d < best) {
          best = d;
          idx = i;
        }
      });
      if (idx >= 0 && best < radius) break;
    }
    return idx;
  }

  /** (x, z)가 도로·런오프·벽 + margin 밖이면 true. */
  clear(x: number, z: number, margin: number): boolean {
    const t = this.track;
    const reach = this.maxWall + margin + t.spacing * 2;
    let ok = true;
    this.forNear(x, z, reach, (i) => {
      const dx = x - t.px[i]!;
      const dz = z - t.pz[i]!;
      const along = dx * t.tx[i]! + dz * t.tz[i]!;
      if (Math.abs(along) > t.spacing * 0.75) return;
      const h = Math.hypot(t.lx[i]!, t.lz[i]!) || 1;
      const lat = (dx * t.lx[i]! + dz * t.lz[i]!) / h;
      if (lat <= t.wallLeft[i]! + margin && lat >= -(t.wallRight[i]! + margin)) {
        ok = false;
        return true;
      }
    });
    return ok;
  }

  /** 회전된 사각 부지(중심, 방향 yaw, 폭 w = 좌우, 깊이 d = 앞뒤)가 트랙에 걸리지 않으면 true. */
  rectClear(cx: number, cz: number, yaw: number, w: number, d: number, margin: number): boolean {
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    const lx = Math.cos(yaw);
    const lz = -Math.sin(yaw);
    const nw = Math.max(1, Math.ceil(w / 3));
    const nd = Math.max(1, Math.ceil(d / 3));
    for (let a = 0; a <= nw; a++) {
      for (let b = 0; b <= nd; b++) {
        const u = (a / nw - 0.5) * w;
        const v = (b / nd - 0.5) * d;
        if (!this.clear(cx + lx * u + fx * v, cz + lz * u + fz * v, margin)) return false;
      }
    }
    return true;
  }
}

interface Box {
  cx: number;
  cz: number;
  ax: [number, number];
  az: [number, number];
  hw: number;
  hd: number;
  r: number;
}

/** 이미 놓인 부지들(회전 사각형)과 겹침 판정(분리축 정리). */
export class Footprints {
  private readonly boxes: Box[] = [];

  overlaps(cx: number, cz: number, yaw: number, w: number, d: number, margin = 0): boolean {
    const b = Footprints.box(cx, cz, yaw, w + margin * 2, d + margin * 2);
    for (const o of this.boxes) {
      if (Math.hypot(o.cx - b.cx, o.cz - b.cz) > o.r + b.r) continue;
      if (Footprints.sat(o, b)) return true;
    }
    return false;
  }

  tryAdd(cx: number, cz: number, yaw: number, w: number, d: number, margin = 0): boolean {
    if (this.overlaps(cx, cz, yaw, w, d, margin)) return false;
    this.add(cx, cz, yaw, w, d);
    return true;
  }

  /** 겹침 검사 없이 더한다(먼저 선 것을 비우고 그 자리를 차지할 때). */
  add(cx: number, cz: number, yaw: number, w: number, d: number): void {
    this.boxes.push(Footprints.box(cx, cz, yaw, w, d));
  }

  get count(): number {
    return this.boxes.length;
  }

  private static box(cx: number, cz: number, yaw: number, w: number, d: number): Box {
    return { cx, cz, ax: [Math.cos(yaw), -Math.sin(yaw)], az: [Math.sin(yaw), Math.cos(yaw)], hw: w / 2, hd: d / 2, r: Math.hypot(w, d) / 2 };
  }

  private static sat(a: Box, b: Box): boolean {
    const dx = b.cx - a.cx;
    const dz = b.cz - a.cz;
    for (const axis of [a.ax, a.az, b.ax, b.az]) {
      const proj = (o: Box) => o.hw * Math.abs(o.ax[0] * axis[0] + o.ax[1] * axis[1]) + o.hd * Math.abs(o.az[0] * axis[0] + o.az[1] * axis[1]);
      if (Math.abs(dx * axis[0] + dz * axis[1]) > proj(a) + proj(b)) return false;
    }
    return true;
  }
}

export interface NearestGrid {
  x0: number;
  z0: number;
  cell: number;
  nx: number;
  nz: number;
  /** 칸마다 가장 가까운 트랙 샘플 index. */
  index: Int32Array;
}

/**
 * 격자 칸마다 가장 가까운 트랙 샘플(점프 플러딩, O(칸 수 × log)). 지형 높이·건물 바닥 높이를 빠르게 얻는 데 쓴다.
 */
export function nearestSampleGrid(track: Track, x0: number, z0: number, cell: number, nx: number, nz: number): NearestGrid {
  const index = new Int32Array(nx * nz).fill(-1);
  const d2 = (c: number, i: number) => {
    const x = x0 + ((c % nx) + 0.5) * cell;
    const z = z0 + (Math.floor(c / nx) + 0.5) * cell;
    const dx = x - track.px[i]!;
    const dz = z - track.pz[i]!;
    return dx * dx + dz * dz;
  };
  for (let i = 0; i < track.count; i++) {
    const cx = Math.floor((track.px[i]! - x0) / cell);
    const cz = Math.floor((track.pz[i]! - z0) / cell);
    if (cx < 0 || cz < 0 || cx >= nx || cz >= nz) continue;
    const c = cz * nx + cx;
    if (index[c]! < 0 || d2(c, i) < d2(c, index[c]!)) index[c] = i;
  }
  let step = 1;
  while (step * 2 < Math.max(nx, nz)) step *= 2;
  for (; step >= 1; step >>= 1) {
    for (let cz = 0; cz < nz; cz++) {
      for (let cx = 0; cx < nx; cx++) {
        const c = cz * nx + cx;
        let best = index[c]!;
        for (let oz = -1; oz <= 1; oz++) {
          for (let ox = -1; ox <= 1; ox++) {
            const qx = cx + ox * step;
            const qz = cz + oz * step;
            if (qx < 0 || qz < 0 || qx >= nx || qz >= nz) continue;
            const cand = index[qz * nx + qx]!;
            if (cand < 0) continue;
            if (best < 0 || d2(c, cand) < d2(c, best)) best = cand;
          }
        }
        index[c] = best;
      }
    }
  }
  return { x0, z0, cell, nx, nz, index };
}
