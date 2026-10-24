import { BufferGeometry, Color, CylinderGeometry, ExtrudeGeometry, LatheGeometry, Path, Shape, Vector2 } from 'three';
import { clamp, smoothstep } from '../../core/math';
import type { WheelStyle } from './bodySpec';
import { mergeParts, paint, PATTERN } from './partsMaterial';

/**
 * 스포크가 얼마나 흐려 보여야 하나(0~1): 60fps 한 프레임에 스포크 간격의 몇 배를 도는지로 정한다.
 * 0.2배부터 흐려지기 시작해 0.75배면 완전히 흐린 원판(이보다 빠르면 스포크가 거꾸로 도는 듯 깜빡인다).
 */
export function spokeBlur(spinRate: number, spokes: number): number {
  const perFrame = Math.abs(spinRate) / 60;
  const pitch = (2 * Math.PI) / Math.max(1, spokes);
  return smoothstep(0.2, 0.75, perFrame / pitch);
}

export interface WheelParts {
  /** 회전하는 부분(타이어·휠·디스크). 축 = X, 바깥 면 = +X, 중심 = 원점. */
  wheel: BufferGeometry;
  /** 돌지 않는 캘리퍼(조향만 따라감). */
  caliper: BufferGeometry;
}

/** 레이스 Y축 회전체를 X축 바퀴로 돌린다. */
function lathe(points: [number, number][], segments: number): BufferGeometry {
  const g = new LatheGeometry(
    points.map(([r, x]) => new Vector2(r, x)),
    segments,
  );
  g.rotateZ(-Math.PI / 2);
  return g;
}

/** 스포크 사이 창(구멍) 경로. 시계 방향(바깥 원과 반대). */
function windowPath(a0: number, a1: number, r1: number, r2: number, half: (r: number) => number): Path {
  const p = new Path();
  const steps = 10;
  const ang = (r: number, edge: number) => edge + (edge === a0 ? 1 : -1) * Math.asin(Math.min(0.95, half(r) / r));
  p.moveTo(Math.cos(ang(r1, a0)) * r1, Math.sin(ang(r1, a0)) * r1);
  for (let i = 1; i <= steps; i++) {
    const a = ang(r1, a0) + ((ang(r1, a1) - ang(r1, a0)) * i) / steps;
    p.lineTo(Math.cos(a) * r1, Math.sin(a) * r1);
  }
  for (let i = 1; i <= steps; i++) {
    const r = r1 + ((r2 - r1) * i) / steps;
    p.lineTo(Math.cos(ang(r, a1)) * r, Math.sin(ang(r, a1)) * r);
  }
  for (let i = 1; i <= steps * 2; i++) {
    const a = ang(r2, a1) + ((ang(r2, a0) - ang(r2, a1)) * i) / (steps * 2);
    p.lineTo(Math.cos(a) * r2, Math.sin(a) * r2);
  }
  for (let i = 1; i < steps; i++) {
    const r = r2 - ((r2 - r1) * i) / steps;
    p.lineTo(Math.cos(ang(r, a0)) * r, Math.sin(ang(r, a0)) * r);
  }
  p.closePath();
  return p;
}

/** 스포크 휠 면: 원판에서 창을 뚫고 두께·모따기를 준 뒤 가운데를 오목하게. */
function rimFace(style: WheelStyle, faceX: number): BufferGeometry {
  const outer = style.rimRadius - 0.012;
  const hub = 0.062;
  const r1 = hub + 0.014;
  const r2 = outer - 0.018;
  const n = style.spokes;
  const half = (r: number) => style.spokeHub + ((style.spokeRim - style.spokeHub) * (r - r1)) / (r2 - r1);
  const shape = new Shape();
  shape.absarc(0, 0, outer, 0, Math.PI * 2, false);
  for (let k = 0; k < n; k++) {
    const a0 = (k / n) * Math.PI * 2;
    const a1 = ((k + 1) / n) * Math.PI * 2;
    shape.holes.push(windowPath(a0, a1, r1, r2, half));
    if (style.split) {
      const slot = windowPath(a0 - 0.0001, a0 + 0.0001, r1 + (r2 - r1) * 0.35, r2 - 0.012, () => -0.0035);
      shape.holes.push(slot);
    }
  }
  const depth = 0.024;
  const bevel = 0.005;
  const g = new ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: 0.004, bevelSegments: 2, curveSegments: 72 });
  g.rotateY(Math.PI / 2);
  g.translate(faceX - depth - bevel, 0, 0);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const r = Math.hypot(p.getY(i), p.getZ(i));
    const k = Math.min(1, Math.max(0, (r - hub) / (outer - hub)));
    p.setX(i, p.getX(i) - style.concave * (1 - k) * (1 - k * 0.5));
  }
  g.computeVertexNormals();
  return g;
}

/**
 * 빠르게 돌 때만 보이는 흐린 원판: 스포크 면을 따라 오목하게 바로 바깥에 붙인다.
 * 색은 림색, aPbr.z에는 그 반지름에서 스포크가 덮는 각도 비율(0~1)을 넣는다 — 셰이더가 그만큼만 가려
 * 나머지로 멈춰 있는 디스크·캘리퍼가 비쳐 보인다(도는 바퀴를 눈으로 볼 때처럼).
 */
function blurDisc(style: WheelStyle, faceX: number): BufferGeometry {
  const hub = 0.062;
  const outer = style.rimRadius - 0.016;
  const r1 = hub + 0.014;
  const r2 = style.rimRadius - 0.012 - 0.018;
  const rings = 10;
  const pts: [number, number][] = [];
  for (let j = 0; j <= rings; j++) {
    const r = hub + ((outer - hub) * j) / rings;
    const k = clamp((r - hub) / (style.rimRadius - 0.012 - hub), 0, 1);
    pts.push([r, faceX + 0.004 - style.concave * (1 - k) * (1 - k * 0.5)]);
  }
  const g = paint(lathe(pts, 48), { color: style.rimColor, roughness: 0.4, metalness: 0.7, pattern: PATTERN.blurDisc });
  const pos = g.getAttribute('position');
  const pbr = g.getAttribute('aPbr');
  for (let i = 0; i < pos.count; i++) {
    const r = Math.hypot(pos.getY(i), pos.getZ(i));
    const t = clamp((r - r1) / (r2 - r1), 0, 1);
    const half = style.spokeHub + (style.spokeRim - style.spokeHub) * t;
    // 허브 가까이·림 가까이는 꽉 찬 금속, 그 사이는 스포크 각도 비율만큼
    const spokes = clamp((style.spokes * 2 * Math.asin(Math.min(0.95, half / Math.max(r, 1e-3)))) / (Math.PI * 2), 0, 1);
    pbr.setZ(i, r < r1 || r > r2 ? 1 : Math.max(0.05, spokes));
  }
  return g;
}

export function buildWheel(style: WheelStyle, radius: number, width: number): WheelParts {
  const R = radius;
  const rr = style.rimRadius;
  const sw = width / 2;
  const side = rr + (R - rr) * 0.5;
  const tire = lathe(
    [
      [rr + 0.004, -sw + 0.018],
      [side, -sw - 0.003],
      [R - 0.024, -sw + 0.004],
      [R - 0.006, -sw + 0.02],
      [R, -sw + 0.042],
      [R, sw - 0.042],
      [R - 0.006, sw - 0.02],
      [R - 0.024, sw - 0.004],
      [side, sw + 0.003],
      [rr + 0.004, sw - 0.018],
    ],
    64,
  );
  const faceX = sw - 0.03;
  const face = rimFace(style, faceX);
  const lip = lathe(
    [
      [rr - 0.017, faceX - 0.004],
      [rr - 0.013, faceX + 0.005],
      [rr - 0.004, faceX + 0.01],
      [rr + 0.006, faceX + 0.008],
      [rr + 0.008, faceX - 0.004],
    ],
    64,
  );
  const barrel = lathe(
    [
      [rr - 0.01, -sw + 0.02],
      [rr - 0.013, faceX - 0.012],
    ],
    48,
  );
  const hubX = faceX - style.concave;
  const hubCap = new CylinderGeometry(0.052, 0.058, 0.03, 24).rotateZ(-Math.PI / 2).translate(hubX - 0.004, 0, 0);
  const nut = new CylinderGeometry(style.centerLock ? 0.034 : 0.022, style.centerLock ? 0.04 : 0.026, 0.034, style.centerLock ? 12 : 16)
    .rotateZ(-Math.PI / 2)
    .translate(hubX + 0.022, 0, 0);
  const discR = rr - 0.052;
  const discShape = new Shape();
  discShape.absarc(0, 0, discR, 0, Math.PI * 2, false);
  const hole = new Path();
  hole.absarc(0, 0, 0.1, 0, Math.PI * 2, true);
  discShape.holes.push(hole);
  const disc = new ExtrudeGeometry(discShape, { depth: 0.032, bevelEnabled: false, curveSegments: 48 }).rotateY(Math.PI / 2).translate(-0.026, 0, 0);
  const hat = new CylinderGeometry(0.1, 0.1, hubX - 0.006 + 0.026, 32, 1, true).rotateZ(-Math.PI / 2).translate((hubX - 0.006 - 0.026) / 2, 0, 0);

  const rim = new Color(style.rimColor);
  const wheel = mergeParts([
    paint(tire, { color: 0x0f1012, roughness: 0.82, metalness: 0, clearcoat: R, pattern: PATTERN.tire }),
    paint(face, { color: rim, roughness: 0.36, metalness: 0.75, clearcoat: 0.6, pattern: PATTERN.spokes }),
    paint(lip, { color: style.lipColor ?? style.rimColor, roughness: 0.16, metalness: 1, clearcoat: 0.6 }),
    paint(barrel, { color: rim.clone().multiplyScalar(0.45), roughness: 0.55, metalness: 0.6 }),
    paint(hubCap, { color: rim.clone().multiplyScalar(0.8), roughness: 0.4, metalness: 0.7 }),
    paint(nut, { color: style.centerLock ? 0xb3141c : 0x9a9ea5, roughness: 0.3, metalness: 0.6, clearcoat: 0.8 }),
    paint(disc, { color: 0x4a4b4e, roughness: 0.42, metalness: 0.85, pattern: PATTERN.disc }),
    paint(hat, { color: 0x1d1e20, roughness: 0.5, metalness: 0.6 }),
    blurDisc(style, faceX),
  ]);

  const cal = new Shape();
  const span = 0.62;
  const ci = discR - 0.07;
  const co = discR + 0.02;
  cal.absarc(0, 0, co, -span / 2, span / 2, false);
  cal.absarc(0, 0, ci, span / 2, -span / 2, true);
  const caliperGeo = new ExtrudeGeometry(cal, { depth: 0.1, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.008, bevelSegments: 2, curveSegments: 16 });
  caliperGeo.translate(0, 0, -0.06);
  caliperGeo.rotateY(Math.PI / 2);
  caliperGeo.rotateX((35 * Math.PI) / 180);
  const caliper = mergeParts([paint(caliperGeo, { color: style.caliperColor, roughness: 0.3, metalness: 0.1, clearcoat: 1 })]);
  return { wheel, caliper };
}
