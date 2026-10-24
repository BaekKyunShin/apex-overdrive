import { describe, expect, it } from 'vitest';
import { Box3, type BufferGeometry } from 'three';
import { GLOW, binGeometry, bollardGeometry, signGeometry, soilGeometry, trafficLightGeometry, type PropLayers } from './propGeometry';

const L: PropLayers = { powder: 10, paint: 11, galv: 12, soil: 13, sign: 14 };

const all: [string, BufferGeometry][] = [
  ['trafficLight0', trafficLightGeometry(false, L)],
  ['trafficLight1', trafficLightGeometry(true, L)],
  ['bollard', bollardGeometry(L)],
  ['bin', binGeometry(L)],
  ['sign', signGeometry(L)],
  ['soil', soilGeometry(0.8, 0.3, 0.36, L)],
];

const tris = (g: BufferGeometry) => (g.index ? g.index.count : g.getAttribute('position').count) / 3;

/** aProp.y(빛 채널)가 c인 정점들의 평균 위치·법선. */
function glowCentroid(g: BufferGeometry, c: number) {
  const pos = g.getAttribute('position');
  const nor = g.getAttribute('normal');
  const prop = g.getAttribute('aProp');
  const sum = [0, 0, 0, 0, 0, 0];
  let n = 0;
  for (let i = 0; i < pos.count; i++) {
    if (Math.round(prop.getY(i)) !== c) continue;
    sum[0] += pos.getX(i);
    sum[1] += pos.getY(i);
    sum[2] += pos.getZ(i);
    sum[3] += nor.getX(i);
    sum[4] += nor.getY(i);
    sum[5] += nor.getZ(i);
    n++;
  }
  return { n, x: sum[0]! / n, y: sum[1]! / n, z: sum[2]! / n, nz: sum[5]! / n };
}

/** 감김 순서로 구한 면 법선이 정점 법선과 같은 쪽을 보는 삼각형 비율. */
function outwardRatio(g: BufferGeometry): number {
  const pos = g.getAttribute('position');
  const nor = g.getAttribute('normal');
  const idx = g.index!;
  let ok = 0;
  let total = 0;
  for (let t = 0; t < idx.count; t += 3) {
    const [a, b, c] = [idx.getX(t), idx.getX(t + 1), idx.getX(t + 2)];
    const ux = pos.getX(b) - pos.getX(a);
    const uy = pos.getY(b) - pos.getY(a);
    const uz = pos.getZ(b) - pos.getZ(a);
    const vx = pos.getX(c) - pos.getX(a);
    const vy = pos.getY(c) - pos.getY(a);
    const vz = pos.getZ(c) - pos.getZ(a);
    const fx = uy * vz - uz * vy;
    const fy = uz * vx - ux * vz;
    const fz = ux * vy - uy * vx;
    if (Math.hypot(fx, fy, fz) < 1e-9) continue;
    const nx = nor.getX(a) + nor.getX(b) + nor.getX(c);
    const ny = nor.getY(a) + nor.getY(b) + nor.getY(c);
    const nz = nor.getZ(a) + nor.getZ(b) + nor.getZ(c);
    total++;
    if (fx * nx + fy * ny + fz * nz > 0) ok++;
  }
  return ok / total;
}

describe('propGeometry', () => {
  it('모두 같은 속성(위치·법선·uv·색·aProp)과 인덱스를 가져 한 배치로 합칠 수 있다', () => {
    for (const [name, g] of all) {
      expect(Object.keys(g.attributes).sort(), name).toEqual(['aProp', 'color', 'normal', 'position', 'uv']);
      expect(g.index, name).not.toBeNull();
      expect(g.getAttribute('aProp').itemSize, name).toBe(2);
      expect(g.getAttribute('color').itemSize, name).toBe(3);
    }
  });

  it('NaN이 없고 바닥이 y=0 근처에 놓인다', () => {
    for (const [name, g] of all) {
      for (const a of Object.values(g.attributes)) expect(Array.from(a.array as ArrayLike<number>).every(Number.isFinite), name).toBe(true);
      const box = new Box3().setFromBufferAttribute(g.getAttribute('position') as never);
      expect(box.min.y, name).toBeGreaterThan(-0.01);
      if (name !== 'soil') expect(box.min.y, name).toBeLessThan(0.02);
    }
  });

  it('높이가 실제 크기에 맞다(신호등 약 6m, 표지판 약 3m, 볼라드·휴지통 약 1m)', () => {
    const h = (g: BufferGeometry) => new Box3().setFromBufferAttribute(g.getAttribute('position') as never).max.y;
    expect(h(trafficLightGeometry(false, L))).toBeGreaterThan(5.5);
    expect(h(trafficLightGeometry(false, L))).toBeLessThan(6.8);
    expect(h(signGeometry(L))).toBeGreaterThan(2.7);
    expect(h(signGeometry(L))).toBeLessThan(3.4);
    expect(h(bollardGeometry(L))).toBeGreaterThan(0.85);
    expect(h(bollardGeometry(L))).toBeLessThan(1.2);
    expect(h(binGeometry(L))).toBeGreaterThan(0.8);
    expect(h(binGeometry(L))).toBeLessThan(1.15);
  });

  it('신호등 렌즈는 위에서 빨강·노랑·초록 순이고 +Z(다가오는 차)를 향한다', () => {
    for (const mirror of [false, true]) {
      const g = trafficLightGeometry(mirror, L);
      const red = glowCentroid(g, GLOW.red);
      const amber = glowCentroid(g, GLOW.amber);
      const green = glowCentroid(g, GLOW.green);
      for (const c of [red, amber, green]) {
        expect(c.n).toBeGreaterThan(0);
        expect(c.nz).toBeGreaterThan(0.5);
      }
      // 팔 끝 신호기와 기둥 신호기 두 개의 평균이므로 높이 순서만 본다.
      expect(red.y).toBeGreaterThan(amber.y);
      expect(amber.y).toBeGreaterThan(green.y);
    }
  });

  it('신호등 팔은 변형 0이면 +X, 거울상이면 −X로 뻗는다', () => {
    const a = new Box3().setFromBufferAttribute(trafficLightGeometry(false, L).getAttribute('position') as never);
    const b = new Box3().setFromBufferAttribute(trafficLightGeometry(true, L).getAttribute('position') as never);
    expect(a.max.x).toBeGreaterThan(3.5);
    expect(a.min.x).toBeGreaterThan(-0.6);
    expect(b.min.x).toBeLessThan(-3.5);
    expect(b.max.x).toBeLessThan(0.6);
  });

  it('거울상 변형도 바깥면이 앞면이다(감김 순서와 법선이 맞는다)', () => {
    for (const [name, g] of all) expect(outwardRatio(g), name).toBeGreaterThan(0.97);
  });

  it('밤에 빛나는 보행 신호와 표지판 층이 들어 있다', () => {
    const g = trafficLightGeometry(false, L);
    expect(glowCentroid(g, GLOW.walk).n).toBeGreaterThan(0);
    const layers = new Set<number>();
    const prop = signGeometry(L).getAttribute('aProp');
    for (let i = 0; i < prop.count; i++) layers.add(Math.round(prop.getX(i)));
    expect(layers).toContain(L.sign);
    expect(layers).toContain(L.galv);
  });

  it('삼각형 수가 예산 안이다', () => {
    expect(tris(trafficLightGeometry(false, L))).toBeLessThan(1800);
    expect(tris(bollardGeometry(L))).toBeLessThan(400);
    expect(tris(binGeometry(L))).toBeLessThan(700);
    expect(tris(signGeometry(L))).toBeLessThan(200);
    expect(tris(soilGeometry(0.8, 0.3, 0.36, L))).toBeLessThan(10);
  });
});
