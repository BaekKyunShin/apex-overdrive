import { BufferGeometry, Float32BufferAttribute, ShapeUtils, Vector2 } from 'three';
import type { Frame } from './venueLayout';

export type Vec3 = readonly [number, number, number];
type Uv = readonly [number, number];

/** 텍스처 층(0 이상) 밖의 특수 칠. */
export const FLAT = -1;
/** 간판 아틀라스(uv = 아틀라스 좌표 0~1). */
export const SIGN = -2;
/** 좌석 줄 무늬(uv.x = 줄 방향 미터, uv.y = 등받이 아래→위 0~1). */
export const SEAT = -3;

/** 발광 방식(셰이더 venueMaterial과 같은 번호). */
export const EMIT = {
  none: 0,
  /** 늘 켜진 LED(밤에 더 밝게). */
  led: 1,
  /** 가로등·투광등(밤에만). */
  lamp: 2,
  /** 실내 불빛(창문 불빛 세기를 따른다). */
  window: 3,
  /** 조명을 받는 면(밤에 바탕색 × 발광색). */
  floodlit: 4,
  /** 간판 아틀라스 LED 화면(늘 켜짐). */
  screen: 5,
  /** 유리 너머 실내 그림(아틀라스, 창문 불빛 세기를 따른다). */
  interior: 6,
} as const;

/** 표면 칠: 층(텍스처 층 번호 또는 FLAT·SIGN·SEAT), 선형 RGB 색, 거칠기, 금속성, 발광. */
export interface Paint {
  layer: number;
  color: Vec3;
  rough: number;
  metal: number;
  emit?: Vec3;
  emitMode?: number;
}

/** 상자 면 마스크. */
export const FACE = { px: 1, nx: 2, py: 4, ny: 8, pz: 16, nz: 32, all: 63 } as const;

const IDENTITY: Frame = { ox: 0, oy: 0, oz: 0, ux: 1, uz: 0, vx: 0, vz: 1 };
const ZERO: Vec3 = [0, 0, 0];

function sub(a: Vec3, b: Vec3): [number, number, number] {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function cross(a: Vec3, b: Vec3): [number, number, number] {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function norm(a: Vec3): [number, number, number] {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
}

function add3(o: Vec3, a: Vec3, ka: number, b: Vec3, kb: number): [number, number, number] {
  return [o[0] + a[0] * ka + b[0] * kb, o[1] + a[1] * ka + b[1] * kb, o[2] + a[2] * ka + b[2] * kb];
}

/** 법선이 가장 가까운 축에 따른 미터 단위 평면 투영(위·아래 = x·z, 옆 = x·y 또는 z·y). */
function project(q: Vec3, n: Vec3): [number, number] {
  const ax = Math.abs(n[0]);
  const ay = Math.abs(n[1]);
  const az = Math.abs(n[2]);
  if (ay >= ax && ay >= az) return [q[0], q[2]];
  if (ax >= az) return [q[2], q[1]];
  return [q[0], q[1]];
}

/** 두 점을 잇는 축 d에 수직인 단면 축 s(수평 우선)·t. (s, d, t)는 오른손계(s × d = t). */
function sectionAxes(d: Vec3): [[number, number, number], [number, number, number]] {
  let s = cross(d, [0, 1, 0]);
  if (Math.hypot(s[0], s[1], s[2]) < 1e-6) s = [1, 0, 0];
  s = norm(s);
  return [s, cross(s, d)];
}

/**
 * 구조물 지오메트리 누적기. 국소 좌표(x, y, z)로 그리면 좌표계(Frame)로 옮겨 쌓고, 정점마다 칠 속성을 넣는다.
 * 거울 좌표계(왼쪽 부지 등)에서는 감김을 뒤집어 앞면이 계속 바깥을 향하게 한다.
 */
export class GeoBuilder {
  private readonly pos: number[] = [];
  private readonly nor: number[] = [];
  private readonly uvs: number[] = [];
  private readonly col: number[] = [];
  private readonly mat: number[] = [];
  private readonly emi: number[] = [];
  private readonly idx: number[] = [];
  private f: Frame = IDENTITY;
  private flip = false;
  private p: Paint = { layer: FLAT, color: [0.5, 0.5, 0.5], rough: 0.8, metal: 0 };

  setFrame(f: Frame): this {
    this.f = f;
    this.flip = f.ux * f.vz - f.uz * f.vx < 0;
    return this;
  }

  paint(p: Paint): this {
    this.p = p;
    return this;
  }

  /** 지금 좌표계가 거울(왼손계)인지: 간판 글자 방향을 맞출 때 쓴다. */
  get mirrored(): boolean {
    return this.flip;
  }

  get triangles(): number {
    return this.idx.length / 3;
  }

  private vert(q: Vec3, n: Vec3, uv: Uv): number {
    const f = this.f;
    this.pos.push(f.ox + f.ux * q[0] + f.vx * q[2], f.oy + q[1], f.oz + f.uz * q[0] + f.vz * q[2]);
    this.nor.push(f.ux * n[0] + f.vx * n[2], n[1], f.uz * n[0] + f.vz * n[2]);
    this.uvs.push(uv[0], uv[1]);
    const p = this.p;
    const e = p.emit ?? ZERO;
    this.col.push(p.color[0], p.color[1], p.color[2]);
    this.mat.push(p.layer, p.rough, p.metal);
    this.emi.push(e[0], e[1], e[2], p.emitMode ?? EMIT.none);
    return this.pos.length / 3 - 1;
  }

  private tri(a: number, b: number, c: number): void {
    if (this.flip) this.idx.push(a, c, b);
    else this.idx.push(a, b, c);
  }

  /** 정점마다 법선을 준 사각형(a→b→c→d가 앞에서 반시계). */
  private quadN(q: readonly Vec3[], n: readonly Vec3[], uv: readonly Uv[]): void {
    const i = q.map((p, k) => this.vert(p, n[k]!, uv[k]!));
    this.tri(i[0]!, i[1]!, i[2]!);
    this.tri(i[0]!, i[2]!, i[3]!);
  }

  /** 볼록 사각형(국소 좌표, 앞에서 보아 반시계 a→b→c→d). uv를 안 주면 미터 단위 평면 투영. */
  quad(a: Vec3, b: Vec3, c: Vec3, d: Vec3, uv?: readonly Uv[]): this {
    const n = norm(cross(sub(c, a), sub(d, b)));
    const q = [a, b, c, d];
    this.quadN(q, [n, n, n, n], uv ?? q.map((p) => project(p, n)));
    return this;
  }

  /** 축 정렬 상자(국소 좌표). faces로 안 보이는 면을 뺀다. */
  box(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, faces: number = FACE.all): this {
    if (faces & FACE.px) this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]);
    if (faces & FACE.nx) this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]);
    if (faces & FACE.pz) this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]);
    if (faces & FACE.nz) this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]);
    if (faces & FACE.py) this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]);
    if (faces & FACE.ny) this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]);
    return this;
  }

  /** p0→p1을 잇는 각재(단면 폭 w = 수평 쪽, 높이 h). uv: u = 길이 방향 미터. */
  beam(p0: Vec3, p1: Vec3, w: number, h: number, caps = true): this {
    const len = Math.hypot(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]);
    if (len < 1e-6) return this;
    const d = norm(sub(p1, p0));
    const [s, t] = sectionAxes(d);
    const c = (p: Vec3, a: number, b: number) => add3(p, s, (a * w) / 2, t, (b * h) / 2);
    const [a00, a10, a11, a01] = [c(p0, -1, -1), c(p0, 1, -1), c(p0, 1, 1), c(p0, -1, 1)];
    const [b00, b10, b11, b01] = [c(p1, -1, -1), c(p1, 1, -1), c(p1, 1, 1), c(p1, -1, 1)];
    const side = (k: number): Uv[] => [
      [0, 0],
      [len, 0],
      [len, k],
      [0, k],
    ];
    const ns: Vec3 = [-s[0], -s[1], -s[2]];
    const nt: Vec3 = [-t[0], -t[1], -t[2]];
    this.quadN([a10, b10, b11, a11], [s, s, s, s], side(h));
    this.quadN([b00, a00, a01, b01], [ns, ns, ns, ns], side(h).map(([u, v]) => [len - u, v] as const));
    this.quadN([a01, a11, b11, b01], [t, t, t, t], [
      [0, 0],
      [0, w],
      [len, w],
      [len, 0],
    ]);
    this.quadN([a10, a00, b00, b10], [nt, nt, nt, nt], [
      [0, w],
      [0, 0],
      [len, 0],
      [len, w],
    ]);
    if (caps) {
      const nd: Vec3 = [-d[0], -d[1], -d[2]];
      this.quadN([b00, b01, b11, b10], [d, d, d, d], [
        [0, 0],
        [0, h],
        [w, h],
        [w, 0],
      ]);
      this.quadN([a00, a10, a11, a01], [nd, nd, nd, nd], [
        [0, 0],
        [w, 0],
        [w, h],
        [0, h],
      ]);
    }
    return this;
  }

  /** p0→p1 원기둥(반지름 r0 → r1, 매끈한 옆면 법선). uv: u = 둘레 미터, v = 길이 방향 미터. */
  cylinder(p0: Vec3, p1: Vec3, r0: number, seg: number, caps = false, r1 = r0): this {
    const len = Math.hypot(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]);
    if (len < 1e-6) return this;
    const d = norm(sub(p1, p0));
    const [s, t] = sectionAxes(d);
    const dir = (k: number): [number, number, number] => {
      const a = (k / seg) * Math.PI * 2;
      return add3([0, 0, 0], s, Math.cos(a), t, Math.sin(a));
    };
    const rm = (r0 + r1) / 2;
    for (let k = 0; k < seg; k++) {
      const n0 = dir(k);
      const n1 = dir(k + 1);
      const u0 = ((k / seg) * Math.PI * 2 * rm) as number;
      const u1 = (((k + 1) / seg) * Math.PI * 2 * rm) as number;
      this.quadN(
        [add3(p0, n0, r0, ZERO, 0), add3(p1, n0, r1, ZERO, 0), add3(p1, n1, r1, ZERO, 0), add3(p0, n1, r0, ZERO, 0)],
        [n0, n0, n1, n1],
        [
          [u0, 0],
          [u0, len],
          [u1, len],
          [u1, 0],
        ],
      );
    }
    if (caps) {
      const nd: Vec3 = [-d[0], -d[1], -d[2]];
      for (const [p, r, n, flip] of [
        [p0, r0, nd, false],
        [p1, r1, d, true],
      ] as const) {
        const c = this.vert(p, n, [0, 0]);
        const ring = Array.from({ length: seg }, (_, k) => {
          const q = add3(p, dir(k), r, ZERO, 0);
          return this.vert(q, n, project(sub(q, p), n));
        });
        for (let k = 0; k < seg; k++) {
          const a = ring[k]!;
          const b = ring[(k + 1) % seg]!;
          if (flip) this.tri(c, b, a);
          else this.tri(c, a, b);
        }
      }
    }
    return this;
  }

  /** (z, y) 단면 다각형을 x0 → x1로 밀어낸다(면마다 평평한 법선). closed면 양 끝을 막는다. uv: u = x, v = 둘레 미터. */
  extrudeX(section: readonly (readonly [number, number])[], x0: number, x1: number, closed: boolean): this {
    let area = 0;
    for (let k = 0; k < section.length; k++) {
      const [za, ya] = section[k]!;
      const [zb, yb] = section[(k + 1) % section.length]!;
      area += za * yb - zb * ya;
    }
    const poly = area >= 0 ? section : [...section].reverse();
    let v = 0;
    for (let k = 0; k < poly.length; k++) {
      const [za, ya] = poly[k]!;
      const [zb, yb] = poly[(k + 1) % poly.length]!;
      const l = Math.hypot(zb - za, yb - ya);
      if (l < 1e-9) continue;
      this.quad(
        [x0, ya, za],
        [x1, ya, za],
        [x1, yb, zb],
        [x0, yb, zb],
        [
          [x0, v],
          [x1, v],
          [x1, v + l],
          [x0, v + l],
        ],
      );
      v += l;
    }
    if (closed) {
      const tris = ShapeUtils.triangulateShape(
        poly.map(([z, y]) => new Vector2(z, y)),
        [],
      );
      for (const [x, n] of [
        [x0, [-1, 0, 0]],
        [x1, [1, 0, 0]],
      ] as const) {
        const ids = poly.map(([z, y]) => this.vert([x, y, z], n, [z, y]));
        for (const t of tris) {
          const [a, b, c] = [poly[t[0]!]!, poly[t[1]!]!, poly[t[2]!]!];
          // (z, y) 평면에서 반시계인 삼각형은 −x를 향한다.
          const ccw = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) > 0;
          if (ccw === (n[0] < 0)) this.tri(ids[t[0]!]!, ids[t[1]!]!, ids[t[2]!]!);
          else this.tri(ids[t[0]!]!, ids[t[2]!]!, ids[t[1]!]!);
        }
      }
    }
    return this;
  }

  build(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new Float32BufferAttribute(this.uvs, 2));
    g.setAttribute('color', new Float32BufferAttribute(this.col, 3));
    g.setAttribute('aVMat', new Float32BufferAttribute(this.mat, 3));
    g.setAttribute('aVEmit', new Float32BufferAttribute(this.emi, 4));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    return g;
  }
}
