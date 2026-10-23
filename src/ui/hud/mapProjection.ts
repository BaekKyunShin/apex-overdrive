import { DEG, wrapAngle } from '../../core/math';

type Coords = ArrayLike<number>;

export interface Point2 {
  x: number;
  y: number;
}

/** 월드 → 미니맵 변환. 지도 원점 = 회전 중심(트랙을 감싸는 최소 원의 중심). */
export interface MapFit {
  cx: number;
  cz: number;
  /** 월드 1m당 지도 단위. */
  scale: number;
}

function segmentDistance(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax;
  const dz = bz - az;
  const len2 = dx * dx + dz * dz;
  const t = len2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / len2)) : 0;
  return Math.hypot(px - (ax + dx * t), pz - (az + dz * t));
}

/** 열린 꺾은선의 Douglas–Peucker 단순화. 남길 점의 인덱스(오름차순, 양 끝 포함). */
export function simplifyIndices(xs: Coords, zs: Coords, tolerance: number, from = 0, to = xs.length - 1): number[] {
  if (to <= from) return [from];
  const keep = new Uint8Array(to - from + 1);
  keep[0] = 1;
  keep[to - from] = 1;
  const stack = [from, to];
  while (stack.length > 0) {
    const b = stack.pop()!;
    const a = stack.pop()!;
    let worst = -1;
    let at = -1;
    for (let i = a + 1; i < b; i++) {
      const d = segmentDistance(xs[i]!, zs[i]!, xs[a]!, zs[a]!, xs[b]!, zs[b]!);
      if (d > worst) {
        worst = d;
        at = i;
      }
    }
    if (at >= 0 && worst > tolerance) {
      keep[at - from] = 1;
      stack.push(a, at, at, b);
    }
  }
  const out: number[] = [];
  for (let i = 0; i < keep.length; i++) if (keep[i]) out.push(from + i);
  return out;
}

/** 닫힌 중심선을 maxPoints개 이하로 줄인다. 첫 점과 가장 먼 점을 고정하고 허용 오차를 키워 가며 맞춘다. */
export function simplifyLoop(xs: Coords, zs: Coords, maxPoints: number): { xs: number[]; zs: number[] } {
  let n = xs.length;
  if (n > 1 && xs[n - 1] === xs[0] && zs[n - 1] === zs[0]) n--;
  const px = Array.from({ length: n }, (_, i) => xs[i]!);
  const pz = Array.from({ length: n }, (_, i) => zs[i]!);
  if (n <= maxPoints) return { xs: px, zs: pz };

  let far = 0;
  let farD = 0;
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (let i = 0; i < n; i++) {
    const d = (px[i]! - px[0]!) ** 2 + (pz[i]! - pz[0]!) ** 2;
    if (d > farD) {
      farD = d;
      far = i;
    }
    minX = Math.min(minX, px[i]!);
    maxX = Math.max(maxX, px[i]!);
    minZ = Math.min(minZ, pz[i]!);
    maxZ = Math.max(maxZ, pz[i]!);
  }
  if (far === 0) return { xs: [px[0]!], zs: [pz[0]!] };

  // 마지막에 첫 점을 한 번 더 붙여 고리를 두 개의 열린 꺾은선으로 나눈다.
  const ux = [...px, px[0]!];
  const uz = [...pz, pz[0]!];
  const size = Math.max(maxX - minX, maxZ - minZ);
  for (let tol = size * 0.0005; ; tol *= 1.5) {
    const idx = simplifyIndices(ux, uz, tol, 0, far).concat(simplifyIndices(ux, uz, tol, far, n).slice(1, -1));
    if (idx.length <= maxPoints || tol > size) return { xs: idx.map((i) => px[i]!), zs: idx.map((i) => pz[i]!) };
  }
}

interface Circle {
  x: number;
  z: number;
  r: number;
}

function contains(c: Circle, x: number, z: number): boolean {
  return Math.hypot(x - c.x, z - c.z) <= c.r + 1e-9 * (1 + c.r);
}

function diameterCircle(ax: number, az: number, bx: number, bz: number): Circle {
  return { x: (ax + bx) / 2, z: (az + bz) / 2, r: Math.hypot(ax - bx, az - bz) / 2 };
}

function circumCircle(ax: number, az: number, bx: number, bz: number, cx: number, cz: number): Circle {
  const ux = bx - ax;
  const uz = bz - az;
  const vx = cx - ax;
  const vz = cz - az;
  const d = 2 * (ux * vz - uz * vx);
  if (Math.abs(d) < 1e-12) {
    // 일직선: 가장 먼 두 점을 지름으로
    const c1 = diameterCircle(ax, az, bx, bz);
    const c2 = diameterCircle(ax, az, cx, cz);
    const c3 = diameterCircle(bx, bz, cx, cz);
    return c1.r >= c2.r && c1.r >= c3.r ? c1 : c2.r >= c3.r ? c2 : c3;
  }
  const u2 = ux * ux + uz * uz;
  const v2 = vx * vx + vz * vz;
  const ox = (vz * u2 - uz * v2) / d;
  const oz = (ux * v2 - vx * u2) / d;
  return { x: ax + ox, z: az + oz, r: Math.hypot(ox, oz) };
}

/** 모든 점을 감싸는 최소 원(Welzl). 고정 시드로 순서를 섞어 기대 O(n). */
export function enclosingCircle(xs: Coords, zs: Coords): Circle {
  const n = xs.length;
  if (n === 0) return { x: 0, z: 0, r: 0 };
  const order = Array.from({ length: n }, (_, i) => i);
  let seed = 0x2545f491;
  for (let i = n - 1; i > 0; i--) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const j = seed % (i + 1);
    [order[i], order[j]] = [order[j]!, order[i]!];
  }
  const X = (i: number): number => xs[order[i]!]!;
  const Z = (i: number): number => zs[order[i]!]!;
  let c: Circle = { x: X(0), z: Z(0), r: 0 };
  for (let i = 1; i < n; i++) {
    if (contains(c, X(i), Z(i))) continue;
    c = { x: X(i), z: Z(i), r: 0 };
    for (let j = 0; j < i; j++) {
      if (contains(c, X(j), Z(j))) continue;
      c = diameterCircle(X(i), Z(i), X(j), Z(j));
      for (let k = 0; k < j; k++) {
        if (contains(c, X(k), Z(k))) continue;
        c = circumCircle(X(i), Z(i), X(j), Z(j), X(k), Z(k));
      }
    }
  }
  return c;
}

/** 트랙이 어느 방향으로 돌아가도 radius 안에 들어오도록 맞춘다. */
export function fitMap(xs: Coords, zs: Coords, radius: number): MapFit {
  const c = enclosingCircle(xs, zs);
  return { cx: c.x, cz: c.z, scale: radius / Math.max(c.r, 1e-6) };
}

/** 회전 전 지도 좌표(y 아래). 위에서 내려다본 모습: +Z 위, +X 왼쪽. */
export function mapPoint(x: number, z: number, fit: MapFit, out: Point2 = { x: 0, y: 0 }): Point2 {
  out.x = -(x - fit.cx) * fit.scale;
  out.y = -(z - fit.cz) * fit.scale;
  return out;
}

/** 진행 방향이 위를 향하도록 지도에 줄 회전(SVG rotate, 시계 방향 도). */
export function mapRotationDeg(yaw: number): number {
  return wrapAngle(yaw) / DEG;
}

/** 월드 점 → 진행 방향 위쪽 지도 좌표(원점 = 지도 중심). */
export function projectToMap(x: number, z: number, fit: MapFit, yaw: number, out: Point2 = { x: 0, y: 0 }): Point2 {
  const u = -(x - fit.cx) * fit.scale;
  const v = -(z - fit.cz) * fit.scale;
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  out.x = u * c - v * s;
  out.y = u * s + v * c;
  return out;
}

/** 위쪽을 향해 그린 표식을 돌릴 각도(시계 방향 도). viewYaw로 돌린 지도에서 markerYaw 방향을 가리킨다. */
export function markerRotationDeg(markerYaw: number, viewYaw: number): number {
  return wrapAngle(viewYaw - markerYaw) / DEG;
}

/** 출발선 위치와 진행 방향 단위 벡터(앞뒤 점의 중앙 차분, 고리 순환). */
export function startLine(xs: Coords, zs: Coords, index: number): { x: number; z: number; tx: number; tz: number } {
  const n = xs.length;
  const i = ((index % n) + n) % n;
  const a = (i - 1 + n) % n;
  const b = (i + 1) % n;
  const dx = xs[b]! - xs[a]!;
  const dz = zs[b]! - zs[a]!;
  const len = Math.hypot(dx, dz) || 1;
  return { x: xs[i]!, z: zs[i]!, tx: dx / len, tz: dz / len };
}
