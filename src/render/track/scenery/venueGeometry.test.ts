import type { BufferGeometry } from 'three';
import { describe, expect, it } from 'vitest';
import { FACE, GeoBuilder, type Paint } from './venueGeometry';

const PAINT: Paint = { layer: 2, color: [0.5, 0.4, 0.3], rough: 0.6, metal: 0.2 };

/** 삼각형마다 감김(앞면) 법선과 정점 법선이 같은 쪽인지, 그리고 기준점에서 바깥을 향하는지. */
function facesOutward(g: BufferGeometry, center: [number, number, number]): boolean {
  const p = g.getAttribute('position');
  const n = g.getAttribute('normal');
  const idx = g.index!;
  for (let t = 0; t < idx.count; t += 3) {
    const [a, b, c] = [idx.getX(t), idx.getX(t + 1), idx.getX(t + 2)];
    const e1 = [p.getX(b) - p.getX(a), p.getY(b) - p.getY(a), p.getZ(b) - p.getZ(a)];
    const e2 = [p.getX(c) - p.getX(a), p.getY(c) - p.getY(a), p.getZ(c) - p.getZ(a)];
    const fn = [e1[1]! * e2[2]! - e1[2]! * e2[1]!, e1[2]! * e2[0]! - e1[0]! * e2[2]!, e1[0]! * e2[1]! - e1[1]! * e2[0]!];
    const vn = [n.getX(a), n.getY(a), n.getZ(a)];
    if (fn[0]! * vn[0]! + fn[1]! * vn[1]! + fn[2]! * vn[2]! <= 0) return false;
    const mid = [(p.getX(a) + p.getX(b) + p.getX(c)) / 3 - center[0], (p.getY(a) + p.getY(b) + p.getY(c)) / 3 - center[1], (p.getZ(a) + p.getZ(b) + p.getZ(c)) / 3 - center[2]];
    if (mid[0]! * vn[0]! + mid[1]! * vn[1]! + mid[2]! * vn[2]! <= 0) return false;
  }
  return true;
}

describe('GeoBuilder', () => {
  it('상자 6면: 정점 24·삼각형 12, 모든 면이 바깥을 향한다', () => {
    const g = new GeoBuilder().paint(PAINT).box(0, 2, 0, 1, 0, 3).build();
    expect(g.getAttribute('position').count).toBe(24);
    expect(g.index!.count).toBe(36);
    expect(facesOutward(g, [1, 0.5, 1.5])).toBe(true);
  });

  it('면 마스크로 필요 없는 면(바닥·맞닿은 면)을 뺀다', () => {
    const b = new GeoBuilder().paint(PAINT).box(0, 1, 0, 1, 0, 1, FACE.all & ~FACE.ny & ~FACE.nz);
    expect(b.triangles).toBe(8);
    const g = b.build();
    const ny = g.getAttribute('normal');
    for (let i = 0; i < ny.count; i++) expect(ny.getY(i)).toBeGreaterThan(-0.5);
  });

  it('uv는 미터 단위 평면 투영(옆면 = 가로·높이, 윗면 = 가로·깊이)', () => {
    const g = new GeoBuilder().paint(PAINT).box(0, 4, 0, 2, 0, 3, FACE.pz | FACE.py).build();
    const uv = g.getAttribute('uv');
    const us = Array.from({ length: uv.count }, (_, i) => uv.getX(i));
    const vs = Array.from({ length: uv.count }, (_, i) => uv.getY(i));
    expect(Math.max(...us) - Math.min(...us)).toBeCloseTo(4, 6);
    // 앞면(+z): v = 높이 0~2, 윗면(+y): v = 깊이 0~3
    expect(Math.max(...vs.slice(0, 4)) - Math.min(...vs.slice(0, 4))).toBeCloseTo(2, 6);
    expect(Math.max(...vs.slice(4, 8)) - Math.min(...vs.slice(4, 8))).toBeCloseTo(3, 6);
  });

  it('좌표계(회전·거울)로 옮겨도 앞면이 바깥을 향한다', () => {
    const right = { ox: 10, oy: 1, oz: -4, ux: 0, uz: 1, vx: -1, vz: 0 };
    const mirror = { ox: 10, oy: 1, oz: -4, ux: 0, uz: 1, vx: 1, vz: 0 };
    for (const f of [right, mirror]) {
      const g = new GeoBuilder().setFrame(f).paint(PAINT).box(0, 2, 0, 1, 0, 3).build();
      const cx = f.ox + f.ux * 1 + f.vx * 1.5;
      const cz = f.oz + f.uz * 1 + f.vz * 1.5;
      expect(facesOutward(g, [cx, f.oy + 0.5, cz])).toBe(true);
    }
  });

  it('각재(beam)는 두 점을 잇고 단면 폭·높이를 지킨다', () => {
    const g = new GeoBuilder().paint(PAINT).beam([0, 0, 0], [3, 4, 0], 0.2, 0.4).build();
    g.computeBoundingBox();
    const bb = g.boundingBox!;
    expect(bb.max.z - bb.min.z).toBeCloseTo(0.2, 6);
    const p = g.getAttribute('position');
    let maxLen = 0;
    for (let i = 0; i < p.count; i++) maxLen = Math.max(maxLen, Math.hypot(p.getX(i), p.getY(i)));
    expect(maxLen).toBeGreaterThan(4.9);
    expect(maxLen).toBeLessThan(5.3);
    expect(facesOutward(g, [1.5, 2, 0])).toBe(true);
  });

  it('원기둥은 반지름을 지키고 옆면 법선이 바깥을 향한다', () => {
    const g = new GeoBuilder().paint(PAINT).cylinder([0, 0, 0], [0, 5, 0], 0.5, 8, true).build();
    const p = g.getAttribute('position');
    for (let i = 0; i < p.count; i++) expect(Math.hypot(p.getX(i), p.getZ(i))).toBeLessThanOrEqual(0.5 + 1e-6);
    expect(facesOutward(g, [0, 2.5, 0])).toBe(true);
  });

  it('단면 밀어내기(extrudeX): 닫힌 다각형 둘레 + 양 끝 마개', () => {
    const square: [number, number][] = [
      [1, 1],
      [-1, 1],
      [-1, -1],
      [1, -1],
    ];
    const b = new GeoBuilder().paint(PAINT).extrudeX(square, 0, 10, true);
    expect(b.triangles).toBe(8 + 4);
    expect(facesOutward(b.build(), [5, 0, 0])).toBe(true);
    // 시계 방향으로 줘도 바깥을 향한다.
    const cw = new GeoBuilder().paint(PAINT).extrudeX([...square].reverse(), 0, 10, true).build();
    expect(facesOutward(cw, [5, 0, 0])).toBe(true);
  });

  it('칠(층·색·거칠기·금속성·발광)이 정점마다 들어간다', () => {
    const lit: Paint = { layer: -1, color: [0.1, 0.1, 0.1], rough: 0.3, metal: 0, emit: [2, 1.5, 1], emitMode: 2 };
    const g = new GeoBuilder().paint(PAINT).box(0, 1, 0, 1, 0, 1, FACE.py).paint(lit).box(0, 1, 2, 3, 0, 1, FACE.py).build();
    const col = g.getAttribute('color');
    const mat = g.getAttribute('aVMat');
    const emit = g.getAttribute('aVEmit');
    expect([col.getX(0), col.getY(0), col.getZ(0)]).toEqual([0.5, 0.4, 0.3].map((x) => Math.fround(x)));
    expect([mat.getX(0), mat.getY(0), mat.getZ(0)]).toEqual([2, 0.6, 0.2].map((x) => Math.fround(x)));
    expect(emit.getW(0)).toBe(0);
    expect([mat.getX(4), emit.getX(4), emit.getW(4)]).toEqual([-1, 2, 2]);
  });

  it('직접 준 uv(간판 아틀라스 좌표)를 그대로 쓴다', () => {
    const g = new GeoBuilder()
      .paint(PAINT)
      .quad([0, 0, 0], [2, 0, 0], [2, 1, 0], [0, 1, 0], [
        [0.25, 0.5],
        [0.75, 0.5],
        [0.75, 0.625],
        [0.25, 0.625],
      ])
      .build();
    const uv = g.getAttribute('uv');
    expect([uv.getX(2), uv.getY(2)]).toEqual([0.75, 0.625]);
    expect(g.getAttribute('normal').getZ(0)).toBeCloseTo(1, 6);
  });
});
