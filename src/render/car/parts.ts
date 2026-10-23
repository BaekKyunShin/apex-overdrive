import {
  BoxGeometry,
  BufferGeometry,
  CatmullRomCurve3,
  CircleGeometry,
  CylinderGeometry,
  ExtrudeGeometry,
  Shape,
  SphereGeometry,
  TubeGeometry,
  Vector3,
} from 'three';
import type { BodySpec } from './bodySpec';
import type { BodySampler, WheelPlacement } from './bodyGeometry';
import { mergeParts, paint, PATTERN, type PbrPaint } from './partsMaterial';

const CARBON: PbrPaint = { color: 0x1c1d20, roughness: 0.34, metalness: 0.1, clearcoat: 1, pattern: PATTERN.carbon };
const BLACK: PbrPaint = { color: 0x08090a, roughness: 0.55, metalness: 0, clearcoat: 0.2 };
const DEEP: PbrPaint = { color: 0x030303, roughness: 0.9, metalness: 0 };

/** 뒤집힌 날개 단면(다운포스용: 아랫면이 더 불룩). 시위는 z, 앞전이 +z. */
function airfoil(chord: number, thickness: number, camber: number, aoaDeg: number): Shape {
  const n = 20;
  const top: [number, number][] = [];
  const bottom: [number, number][] = [];
  for (let i = 0; i <= n; i++) {
    const u = (1 - Math.cos((i / n) * Math.PI)) / 2;
    const yt = 5 * thickness * (0.2969 * Math.sqrt(u) - 0.126 * u - 0.3516 * u * u + 0.2843 * u ** 3 - 0.1036 * u ** 4);
    const yc = -camber * 4 * u * (1 - u);
    top.push([u, yc + yt]);
    bottom.push([u, yc - yt]);
  }
  const a = (aoaDeg * Math.PI) / 180;
  const map = ([u, y]: [number, number]): [number, number] => {
    // 앞전 기준 회전(뒤끝이 올라가도록), 시위 중앙을 원점으로.
    const x = (u - 0.5) * chord;
    const yy = y * chord;
    return [x * Math.cos(a) - yy * Math.sin(a), x * Math.sin(a) + yy * Math.cos(a)];
  };
  const s = new Shape();
  const first = map(top[0]!);
  s.moveTo(first[0], first[1]);
  for (const p of top.slice(1)) s.lineTo(...map(p));
  for (const p of bottom.slice().reverse().slice(1)) s.lineTo(...map(p));
  s.closePath();
  return s;
}

/** 날개 판: 단면을 x로 늘린다(shape x → 월드 −z가 되므로 앞전이 +z). */
function wingPlane(shape: Shape, span: number): BufferGeometry {
  const g = new ExtrudeGeometry(shape, { depth: span, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.003, bevelSegments: 1, curveSegments: 4 });
  g.translate(0, 0, -span / 2);
  g.rotateY(Math.PI / 2);
  return g;
}

function rearWing(spec: BodySpec, s: BodySampler): BufferGeometry[] {
  const p = spec.parts;
  if (p.wing === 'none' || p.wing === 'ducktail') return [];
  const z = s.zAt(p.wingT ?? 0.06);
  const y = p.wingHeight ?? s.top(z) + 0.25;
  const chord = p.wingChord ?? 0.3;
  const span = (p.wingSpan ?? 0.85) * s.frame.halfWidth * 2;
  const out: BufferGeometry[] = [];
  const main = wingPlane(airfoil(chord, 0.11, 0.05, -6), span).translate(0, y, z);
  const flap = wingPlane(airfoil(chord * 0.42, 0.1, 0.04, -24), span * 0.98).translate(0, y + chord * 0.12, z - chord * 0.55);
  out.push(paint(main, CARBON), paint(flap, CARBON));
  // 끝판: 옆에서 본 둥근 사각형
  const plate = new Shape();
  const h = chord * 0.75;
  const l = chord * 1.35;
  plate.moveTo(-l * 0.5, -h * 0.55);
  plate.lineTo(l * 0.5, -h * 0.3);
  plate.lineTo(l * 0.5, h * 0.45);
  plate.lineTo(-l * 0.45, h * 0.55);
  plate.closePath();
  for (const side of [1, -1]) {
    const g = new ExtrudeGeometry(plate, { depth: 0.008, bevelEnabled: false });
    g.rotateY(Math.PI / 2);
    g.translate(side * (span / 2 + 0.004) - 0.004, y + 0.01, z - chord * 0.15);
    out.push(paint(g, CARBON));
  }
  const postX = span * 0.19;
  for (const side of [1, -1]) {
    const x = side * postX;
    let curve: CatmullRomCurve3;
    if (p.wing === 'swanNeck') {
      const z0 = z + chord * 0.75;
      const y0 = s.top(z0) - 0.02;
      curve = new CatmullRomCurve3([
        new Vector3(0, y0, z0),
        new Vector3(0, y0 + (y - y0) * 0.45, z0 + 0.02),
        new Vector3(0, y + chord * 0.32, z + chord * 0.32),
        new Vector3(0, y + chord * 0.2, z + chord * 0.02),
        new Vector3(0, y + 0.01, z - chord * 0.08),
      ]);
    } else {
      const z0 = z - chord * 0.1;
      curve = new CatmullRomCurve3([new Vector3(0, s.top(z0) - 0.02, z0 + 0.04), new Vector3(0, y - 0.01, z0)]);
    }
    const tube = new TubeGeometry(curve, 28, 0.036, 10, false);
    tube.scale(0.3, 1, 1);
    tube.translate(x, 0, 0);
    out.push(paint(tube, { color: 0x15161a, roughness: 0.35, metalness: 0.5, clearcoat: 0.6 }));
  }
  return out;
}

function mirrors(spec: BodySpec, s: BodySampler): BufferGeometry[] {
  const z = s.zAt(spec.parts.mirrors.t);
  const yb = s.belt(z);
  const out: BufferGeometry[] = [];
  const housingPaint: PbrPaint = spec.livery.carbonRoof
    ? CARBON
    : { color: spec.livery.paint, roughness: 0.3, metalness: 0.15 + spec.livery.metallic * 0.6, clearcoat: 1 };
  for (const side of [1, -1]) {
    const x = side * (s.halfBelt(z) + 0.11);
    const housing = new SphereGeometry(1, 20, 12);
    housing.scale(0.085, 0.048, 0.07);
    // 뒷면을 평평하게(거울 면)
    const p = housing.getAttribute('position');
    for (let i = 0; i < p.count; i++) if (p.getZ(i) < -0.02) p.setZ(i, -0.02 - (p.getZ(i) + 0.02) * 0.15);
    housing.computeVertexNormals();
    housing.translate(x, yb + 0.085, z);
    const glass = new CircleGeometry(1, 20).scale(0.07, 0.036, 1).rotateY(Math.PI).translate(x, yb + 0.085, z - 0.0255);
    const stalk = new BoxGeometry(0.11, 0.025, 0.05).translate(side * (s.halfBelt(z) + 0.05), yb + 0.05, z + 0.01);
    out.push(paint(housing, housingPaint), paint(glass, { color: 0xb8c2cc, roughness: 0.05, metalness: 1 }), paint(stalk, BLACK));
  }
  return out;
}

function exhausts(spec: BodySpec, s: BodySampler): BufferGeometry[] {
  const out: BufferGeometry[] = [];
  const zr = s.frame.zRear;
  for (const e of spec.parts.exhausts) {
    for (const side of e.x === 0 ? [0] : [1, -1]) {
      const x = side * e.x;
      const tip = new CylinderGeometry(e.r, e.r * 0.92, 0.16, 28, 1, true).rotateX(Math.PI / 2).translate(x, e.y, zr + 0.03);
      const inner = new CircleGeometry(e.r * 0.9, 24).rotateY(Math.PI).translate(x, e.y, zr + 0.06);
      out.push(paint(tip, { color: 0x8f8a84, roughness: 0.28, metalness: 1 }), paint(inner, DEEP));
    }
  }
  return out;
}

function aero(spec: BodySpec, s: BodySampler): BufferGeometry[] {
  const out: BufferGeometry[] = [];
  const f = s.frame;
  if (spec.parts.splitter) {
    const shape = new Shape();
    const z0 = f.zFront - 0.42;
    const pts: [number, number][] = [];
    for (let i = 0; i <= 16; i++) {
      const z = z0 + ((f.zFront - 0.015 - z0) * i) / 16;
      pts.push([Math.max(0.05, s.planLow(z) * 0.96), z]);
    }
    shape.moveTo(-pts[0]![0], pts[0]![1]);
    for (const [x, z] of pts) shape.lineTo(-x, z);
    for (const [x, z] of pts.slice().reverse()) shape.lineTo(x, z);
    shape.closePath();
    const g = new ExtrudeGeometry(shape, { depth: 0.014, bevelEnabled: false });
    g.rotateX(Math.PI / 2);
    g.translate(0, s.bottom(f.zFront - 0.1) - 0.035, 0);
    out.push(paint(g, CARBON));
  }
  // 디퓨저: 뒤축 뒤 바닥이 올라가는 판 + 세로 핀
  const za = f.axleRear - 0.3;
  const zb = f.zRear + 0.14;
  const yA = 0.17;
  const yB = Math.min(0.34, s.bottom(zb) + 0.02);
  const halfW = s.halfLow(f.axleRear) * 0.7;
  const len = Math.hypot(za - zb, yB - yA);
  const plate = new BoxGeometry(halfW * 2, 0.012, len);
  plate.rotateX(Math.atan2(yB - yA, za - zb));
  plate.translate(0, (yA + yB) / 2, (za + zb) / 2);
  out.push(paint(plate, CARBON));
  const fins = spec.parts.diffuserFins;
  for (let i = 0; i < fins; i++) {
    const x = -halfW + ((i + 0.5) / fins) * halfW * 2;
    const fin = new BoxGeometry(0.008, 0.08, len * 0.7);
    fin.rotateX(Math.atan2(yB - yA, za - zb));
    fin.translate(x, (yA + yB) / 2 - 0.03, (za + zb) / 2 - len * 0.1);
    out.push(paint(fin, CARBON));
  }
  return out;
}

/** 바퀴 집(검은 안감) + 하부 판: 아치 사이로 반대편이 비쳐 보이지 않게. */
function underside(s: BodySampler, wheels: WheelPlacement[]): BufferGeometry[] {
  const out: BufferGeometry[] = [];
  const f = s.frame;
  for (const w of wheels) {
    const side = Math.sign(w.x);
    const outer = s.halfBody(w.z) - 0.02;
    const inner = Math.abs(w.x) - w.width / 2 - 0.05;
    const depth = outer - inner;
    const liner = new CylinderGeometry(f.archR - 0.006, f.archR - 0.006, depth, 28, 1, true, Math.PI - 0.3, Math.PI + 0.6);
    liner.rotateZ(-Math.PI / 2);
    liner.translate(side * (inner + depth / 2), w.y, w.z);
    const wall = new CircleGeometry(f.archR, 24, -0.3, Math.PI + 0.6).rotateY(side > 0 ? Math.PI / 2 : -Math.PI / 2).translate(side * inner, w.y, w.z);
    out.push(paint(liner, DEEP), paint(wall, DEEP));
  }
  // 하부 판은 두 축 사이만(앞뒤 범퍼 아래로 판자가 삐져나오지 않게).
  const floorHalf = s.halfLow(0) - 0.05;
  const z0 = f.axleRear - 0.1;
  const z1 = f.axleFront + 0.15;
  const floor = new BoxGeometry(floorHalf * 2, 0.02, z1 - z0).translate(0, 0.17, (z0 + z1) / 2);
  out.push(paint(floor, DEEP));
  return out;
}

/** 차체에 붙는(서스펜션 위) 모든 부품을 한 지오메트리로. */
export function buildBodyParts(spec: BodySpec, s: BodySampler, wheels: WheelPlacement[]): BufferGeometry {
  return mergeParts([...rearWing(spec, s), ...mirrors(spec, s), ...exhausts(spec, s), ...aero(spec, s), ...underside(s, wheels)]);
}
