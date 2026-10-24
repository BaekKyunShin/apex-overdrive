import type { BufferGeometry } from 'three';
import { describe, expect, it } from 'vitest';
import { CARS, carById } from '../../data/cars';
import { bodySpecFor } from './specs';
import { BELT_INDEX, bodyFrame, buildBodyGeometry, sectionAt, wheelPlacements } from './bodyGeometry';
import { PORSCHE_911_GT3_RS } from './specs/porsche911';

const car = carById('porsche-911-gt3-rs')!;

/** 바깥 법선 비율: 지붕 중앙선은 위(+y), 최대 폭 근처 옆면은 바깥(±x)을 향해야 한다. */
function outwardRatio(g: BufferGeometry): number {
  const p = g.getAttribute('position');
  const n = g.getAttribute('normal');
  g.computeBoundingBox();
  const half = g.boundingBox!.max.x;
  const zMin = g.boundingBox!.min.z + 0.15;
  const zMax = g.boundingBox!.max.z - 0.15;
  let total = 0;
  let ok = 0;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const z = p.getZ(i);
    if (z < zMin || z > zMax) continue;
    if (Math.abs(x) < 0.01) {
      total++;
      if (n.getY(i) > 0) ok++;
    } else if (Math.abs(x) > half * 0.92) {
      total++;
      if (n.getX(i) * Math.sign(x) > 0) ok++;
    }
  }
  return ok / total;
}
const spec = PORSCHE_911_GT3_RS;

describe('bodyFrame', () => {
  it('축 위치가 무게 배분과 맞다', () => {
    const f = bodyFrame(car, spec);
    expect(f.axleFront).toBeCloseTo(car.dims.wheelbase * (1 - car.weightFront), 6);
    expect(f.axleRear).toBeCloseTo(-car.dims.wheelbase * car.weightFront, 6);
  });

  it('앞끝 = 앞축 + 앞 오버행, 전체 길이 = 스펙 길이', () => {
    const f = bodyFrame(car, spec);
    expect(f.zFront).toBeCloseTo(f.axleFront + spec.frontOverhang, 6);
    expect(f.zFront - f.zRear).toBeCloseTo(car.dims.length, 6);
  });
});

describe('buildBodyGeometry (911 GT3 RS)', () => {
  const geo = buildBodyGeometry(car, spec);
  const pos = geo.getAttribute('position');
  const nor = geo.getAttribute('normal');
  const surf = geo.getAttribute('aSurf');

  it('정점·법선에 NaN이 없다', () => {
    for (let i = 0; i < pos.count * 3; i++) {
      expect(Number.isFinite(pos.array[i])).toBe(true);
      expect(Number.isFinite(nor.array[i])).toBe(true);
    }
  });

  it('치수가 스펙과 ±3% 안에서 맞다', () => {
    geo.computeBoundingBox();
    const b = geo.boundingBox!;
    const tol = (want: number, got: number) => expect(Math.abs(got - want) / want).toBeLessThan(0.03);
    tol(car.dims.length, b.max.z - b.min.z);
    tol(car.dims.width, b.max.x - b.min.x);
    tol(car.dims.height, b.max.y);
  });

  it('좌우 대칭이다', () => {
    const key = (x: number, y: number, z: number) => `${x.toFixed(4)},${y.toFixed(4)},${z.toFixed(4)}`;
    const set = new Set<string>();
    for (let i = 0; i < pos.count; i++) set.add(key(pos.getX(i), pos.getY(i), pos.getZ(i)));
    let missing = 0;
    for (let i = 0; i < pos.count; i++) if (!set.has(key(-pos.getX(i), pos.getY(i), pos.getZ(i)))) missing++;
    expect(missing).toBe(0);
  });

  it('바퀴 자리(타이어 원통) 안으로 차체가 들어오지 않는다', () => {
    for (const w of wheelPlacements(car, spec)) {
      let inside = 0;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        if (Math.abs(x - w.x) > w.width / 2) continue;
        if (Math.hypot(pos.getY(i) - w.y, pos.getZ(i) - w.z) < w.radius + 0.01) inside++;
      }
      expect(inside, `wheel ${w.x.toFixed(2)},${w.z.toFixed(2)}`).toBe(0);
    }
  });

  it('(검사 확인) 아치를 바퀴보다 작게 만들면 침범을 잡아낸다', () => {
    const bad = { ...spec, archGap: -0.06 };
    const g = buildBodyGeometry(car, bad);
    const p = g.getAttribute('position');
    let inside = 0;
    for (const w of wheelPlacements(car, bad)) {
      for (let i = 0; i < p.count; i++) {
        if (Math.abs(p.getX(i) - w.x) > w.width / 2) continue;
        if (Math.hypot(p.getY(i) - w.y, p.getZ(i) - w.z) < w.radius + 0.01) inside++;
      }
    }
    expect(inside).toBeGreaterThan(0);
  });

  it('바퀴가 차체 밖으로 튀어나오지 않는다(타이어 바깥면 ≤ 차체 반폭)', () => {
    geo.computeBoundingBox();
    const half = geo.boundingBox!.max.x;
    for (const w of wheelPlacements(car, spec)) expect(Math.abs(w.x) + w.width / 2).toBeLessThanOrEqual(half + 1e-6);
  });

  it('법선이 바깥을 향한다', () => {
    expect(outwardRatio(geo)).toBeGreaterThan(0.97);
  });

  it('표면 좌표 aSurf: v는 0~7, 길이 비율은 양수', () => {
    for (let i = 0; i < surf.count; i++) {
      expect(surf.getY(i)).toBeGreaterThanOrEqual(0);
      expect(surf.getY(i)).toBeLessThanOrEqual(7 + 1e-6);
      expect(surf.getZ(i)).toBeGreaterThanOrEqual(0);
    }
  });

  it('바닥에서 떠 있다(최저 0.1m 이상)', () => {
    let minY = Infinity;
    for (let i = 0; i < pos.count; i++) minY = Math.min(minY, pos.getY(i));
    expect(minY).toBeGreaterThan(0.1);
  });
});

describe('12종 기본 차체', () => {
  for (const c of CARS) {
    it(`${c.brand} ${c.model}: 치수 ±3%, 바퀴 간섭 없음, 바닥에서 뜸, 법선 바깥`, () => {
      const s = bodySpecFor(c);
      const g = buildBodyGeometry(c, s);
      const p = g.getAttribute('position');
      g.computeBoundingBox();
      const b = g.boundingBox!;
      const tol = (want: number, got: number, what: string) => expect(Math.abs(got - want) / want, what).toBeLessThan(0.03);
      tol(c.dims.length, b.max.z - b.min.z, 'length');
      tol(c.dims.width, b.max.x - b.min.x, 'width');
      tol(c.dims.height, b.max.y, 'height');
      expect(b.min.y, 'ground clearance').toBeGreaterThan(0.1);
      for (const w of wheelPlacements(c, s)) {
        let inside = 0;
        for (let i = 0; i < p.count; i++) {
          if (Math.abs(p.getX(i) - w.x) > w.width / 2) continue;
          if (Math.hypot(p.getY(i) - w.y, p.getZ(i) - w.z) < w.radius + 0.01) inside++;
        }
        expect(inside, 'wheel intrusion').toBe(0);
      }
      expect(outwardRatio(g), 'normals').toBeGreaterThan(0.97);
      for (let i = 0; i < p.count * 3; i++) expect(Number.isFinite(p.array[i])).toBe(true);
    });
  }
});

describe('어깨 주름(shoulderCrease)', () => {
  /** 단면 K4(벨트) 점에서 꺾이는 각(rad). */
  function turnAtBelt(crease: number): number {
    const s = { ...spec, shoulderCrease: [[0, crease], [1, crease]] as [number, number][] };
    const f = bodyFrame(car, s);
    const pts = sectionAt(car, s, f.axleRear - 0.6);
    const k = BELT_INDEX;
    const a = Math.atan2(pts[k]![1] - pts[k - 1]![1], pts[k]![0] - pts[k - 1]![0]);
    const b = Math.atan2(pts[k + 1]![1] - pts[k]![1], pts[k + 1]![0] - pts[k]![0]);
    return Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a)));
  }

  it('주름을 주면 벨트 점에서 단면이 더 날카롭게 꺾인다', () => {
    expect(turnAtBelt(1)).toBeGreaterThan(turnAtBelt(0) * 1.8);
  });

  it('주름이 없으면 기존 단면과 같다', () => {
    const f = bodyFrame(car, spec);
    const a = sectionAt(car, { ...spec, shoulderCrease: undefined }, f.axleRear - 0.6);
    const b = sectionAt(car, { ...spec, shoulderCrease: [[0, 0], [1, 0]] }, f.axleRear - 0.6);
    expect(b).toEqual(a);
  });
});
