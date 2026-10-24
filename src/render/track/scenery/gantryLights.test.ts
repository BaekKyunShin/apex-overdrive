import { Mesh, type BufferAttribute } from 'three';
import { describe, expect, it } from 'vitest';
import { GANTRY_LIGHTS, LIGHT_PANEL, buildGantryLights, haloAlpha, lampSpots, panelOnScreen } from './gantryLights';
import { GANTRY, type GantryFrame } from './venueLayout';

const FRAME: GantryFrame = { ox: 0, oy: 0, oz: 0, ux: 1, uz: 0, vx: 0, vz: 1, span: 30 };

const lum = (r: number, g: number, b: number) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

describe('출발 신호등 등 배치(간판 그림과 같은 자리)', () => {
  const lamps = lampSpots();

  it('5열 × 2줄 = 등 10개', () => {
    expect(lamps).toHaveLength(10);
    for (let c = 0; c < 5; c++) expect(lamps.filter((l) => l.column === c)).toHaveLength(2);
  });

  it('1열은 운전자 기준 왼쪽(+x)이고 오른쪽으로 고르게 늘어선다', () => {
    const xs = [0, 1, 2, 3, 4].map((c) => lamps.find((l) => l.column === c && l.row === 0)!.x);
    for (let c = 1; c < 5; c++) {
      expect(xs[c]!).toBeLessThan(xs[c - 1]!);
      expect(xs[c - 1]! - xs[c]!).toBeCloseTo(xs[0]! - xs[1]!, 6);
    }
    expect(xs[2]!).toBeCloseTo((LIGHT_PANEL.x0 + LIGHT_PANEL.x1) / 2, 6);
  });

  it('모두 판 안에 들어가고 윗줄이 아랫줄보다 높다', () => {
    for (const l of lamps) {
      expect(l.x - l.radius).toBeGreaterThan(LIGHT_PANEL.x0);
      expect(l.x + l.radius).toBeLessThan(LIGHT_PANEL.x1);
      expect(l.y - l.radius).toBeGreaterThan(LIGHT_PANEL.y0);
      expect(l.y + l.radius).toBeLessThan(LIGHT_PANEL.y1);
    }
    const top = lamps.find((l) => l.row === 0)!;
    const bottom = lamps.find((l) => l.row === 1 && l.column === top.column)!;
    expect(top.y).toBeGreaterThan(bottom.y);
  });
});

describe('갠트리 신호등 메시', () => {
  function colors(lights: ReturnType<typeof buildGantryLights>): number[][] {
    const mesh = lights.group.children[0] as Mesh;
    const c = mesh.geometry.getAttribute('color') as BufferAttribute;
    const perLamp = c.count / 10;
    return lampSpots().map((_, k) => [c.getX(k * perLamp), c.getY(k * perLamp), c.getZ(k * perLamp)]);
  }

  it('그리기 2회(등 + 빛 번짐), 삼각형 1천 개 이하, 그림자 없음', () => {
    const lights = buildGantryLights(FRAME);
    const meshes = lights.group.children.filter((o): o is Mesh => o instanceof Mesh);
    expect(meshes).toHaveLength(2);
    let tris = 0;
    for (const m of meshes) {
      const g = m.geometry;
      tris += (g.index ? g.index.count : g.getAttribute('position').count) / 3;
      expect(m.castShadow).toBe(false);
    }
    expect(tris).toBeLessThan(1000);
    lights.dispose();
  });

  it('켜진 열만 밝게: 렌즈 가운데는 블룸 문턱(1.2)을 넘고, 가장자리는 톤매핑 뒤에도 붉게 남는 진한 빨강', () => {
    const lights = buildGantryLights(FRAME);
    lights.set(3);
    const lamps = lampSpots();
    colors(lights).forEach(([r, g, b], k) => {
      if (lamps[k]!.column < 3) expect(lum(r!, g!, b!)).toBeGreaterThan(1.3);
      else expect(lum(r!, g!, b!)).toBeLessThan(0.1);
    });
    const [rr, rg, rb] = GANTRY_LIGHTS.rim;
    // 가장자리: 빨강이 초록·파랑보다 훨씬 크고(ACES가 노랗게 바래지 않게) 너무 밝지 않다.
    expect(rr / rg).toBeGreaterThan(50);
    expect(rr / rb).toBeGreaterThan(50);
    expect(rr).toBeLessThan(4);
    lights.set(0);
    for (const [r, g, b] of colors(lights)) expect(lum(r!, g!, b!)).toBeLessThan(0.1);
    lights.dispose();
  });

  it('갠트리 좌표계 그대로 세워진다(1열 = 왼쪽, 빔 아래, 판 바로 앞)', () => {
    const lights = buildGantryLights(FRAME);
    const mesh = lights.group.children[0] as Mesh;
    mesh.geometry.computeBoundingBox();
    const box = mesh.geometry.boundingBox!;
    expect(box.max.x).toBeLessThan(LIGHT_PANEL.x1);
    expect(box.min.x).toBeGreaterThan(LIGHT_PANEL.x0);
    expect(box.max.y).toBeLessThan(GANTRY.clearance);
    expect(box.min.y).toBeGreaterThan(GANTRY.clearance + LIGHT_PANEL.y0);
    expect(box.max.z).toBeLessThan(LIGHT_PANEL.z);
    expect(lights.center.y).toBeCloseTo(GANTRY.clearance + (LIGHT_PANEL.y0 + LIGHT_PANEL.y1) / 2, 6);
    lights.dispose();
  });

  it('돌아간 갠트리에서도 판 가운데가 갠트리 원점 위에 있다', () => {
    const f: GantryFrame = { ox: 100, oy: 3, oz: -50, ux: 0, uz: -1, vx: 1, vz: 0, span: 30 };
    const lights = buildGantryLights(f);
    expect(lights.center.x).toBeCloseTo(100 + LIGHT_PANEL.z * f.vx, 6);
    expect(lights.center.z).toBeCloseTo(-50 + LIGHT_PANEL.z * f.vz, 6);
    expect(lights.center.y).toBeCloseTo(3 + GANTRY.clearance + (LIGHT_PANEL.y0 + LIGHT_PANEL.y1) / 2, 6);
    lights.dispose();
  });
});

describe('빛 번짐 무늬', () => {
  it('렌즈 안쪽은 비워 두고(렌즈 색을 바래게 하지 않음) 렌즈 둘레에서 가장 밝다가 바깥으로 사라진다', () => {
    const lensEdge = lampSpots()[0]!.radius / GANTRY_LIGHTS.haloRadius;
    expect(haloAlpha(0)).toBeLessThan(0.05);
    expect(haloAlpha(lensEdge * 0.5)).toBeLessThan(0.15);
    expect(haloAlpha(lensEdge * 1.4)).toBeGreaterThan(0.25);
    expect(haloAlpha(1)).toBe(0);
    let prev = Infinity;
    for (let r = 0.5; r <= 1; r += 0.05) {
      expect(haloAlpha(r)).toBeLessThanOrEqual(prev + 1e-9);
      prev = haloAlpha(r);
    }
  });

  it('켜진 렌즈 가운데는 노랗게 바래지 않도록 파랑을 초록보다 많이 섞는다(분홍빛 흰색)', () => {
    const [, g, b] = GANTRY_LIGHTS.core;
    expect(b).toBeGreaterThan(g * 4);
  });
});

describe('화면에 신호등이 보이는지(HUD 신호등을 숨길지)', () => {
  it('화면 안쪽이고 충분히 크면 보인다', () => {
    expect(panelOnScreen({ x: 0, y: 0.4, z: 0.98 }, 60)).toBe(true);
  });

  it('카메라 뒤·화면 밖·너무 작으면 안 보인다', () => {
    expect(panelOnScreen({ x: 0, y: 0.4, z: 1.2 }, 60)).toBe(false);
    expect(panelOnScreen({ x: 1.2, y: 0, z: 0.9 }, 60)).toBe(false);
    expect(panelOnScreen({ x: 0, y: 0.95, z: 0.9 }, 60)).toBe(false);
    expect(panelOnScreen({ x: 0, y: 0.3, z: 0.99 }, GANTRY_LIGHTS.minPixels - 1)).toBe(false);
  });
});
