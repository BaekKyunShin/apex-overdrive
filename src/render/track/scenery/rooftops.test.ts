import { describe, expect, it } from 'vitest';
import { CITY_CIRCUIT, CITY_OVERPASS } from '../../../data/tracks/city';
import { buildTrack } from '../../../sim/track/track';
import { BUILDING_STYLE, planCity } from './cityPlan';
import { massBlocks, type MassBlock } from './massing';
import { PROP_KIND, PROP_SHAPE, SHAPE_TRIANGLES, planRooftops, type RoofProp } from './rooftops';

const track = buildTrack(CITY_CIRCUIT.layout);
const plan = planCity(track, CITY_CIRCUIT, CITY_OVERPASS, 7, 1);
const blocks = massBlocks(plan.buildings);
const skyBlocks = massBlocks(plan.skyline);
const props = planRooftops(blocks, 'full');
const skyProps = planRooftops(skyBlocks, 'silhouette');

/** 소품 바닥 사각형(기울기 무시, 보수적) 네 모서리를 덩어리 로컬 좌표(u = 폭 방향, v = 깊이 방향)로. */
function cornersIn(p: RoofProp, b: MassBlock): [number, number][] {
  const out: [number, number][] = [];
  const s = Math.sin(p.yaw);
  const c = Math.cos(p.yaw);
  for (const [a, e] of [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ] as const) {
    const lx = (a * p.sx) / 2;
    const lz = (e * p.sz) / 2;
    const wx = p.x + c * lx + s * lz - b.x;
    const wz = p.z - s * lx + c * lz - b.z;
    out.push([wx * Math.cos(b.yaw) - wz * Math.sin(b.yaw), wx * Math.sin(b.yaw) + wz * Math.cos(b.yaw)]);
  }
  return out;
}

const roofY = (b: MassBlock) => b.y + b.h - b.parapetH;

describe('planRooftops', () => {
  it('모든 소품은 자기 덩어리 지붕 안(파라펫 안쪽)에 있다', () => {
    for (const [list, bs] of [
      [props, blocks],
      [skyProps, skyBlocks],
    ] as const) {
      for (const p of list) {
        const b = bs[p.block]!;
        for (const [u, v] of cornersIn(p, b)) {
          expect(Math.abs(u), `kind ${p.kind}`).toBeLessThanOrEqual(b.w / 2 - b.parapetT + 1e-6);
          expect(Math.abs(v), `kind ${p.kind}`).toBeLessThanOrEqual(b.d / 2 - b.parapetT + 1e-6);
        }
      }
    }
  });

  it('소품은 지붕 바닥 위에 서고(공중에 뜬 것은 받침 위), 위 덩어리 속에 묻히지 않는다', () => {
    for (const p of props) {
      const b = blocks[p.block]!;
      expect(p.y).toBeGreaterThanOrEqual(roofY(b) - 1e-6);
      const raised = p.kind === PROP_KIND.tank || p.kind === PROP_KIND.helipad || p.kind === PROP_KIND.beacon || (p.kind === PROP_KIND.steel && p.y > roofY(b) + 1e-6);
      if (!raised && p.kind !== PROP_KIND.solar) expect(p.y).toBeCloseTo(roofY(b), 6);
      // 위층 덩어리와 겹치지 않음(테라스 소품)
      for (const up of blocks) {
        if (up.parent !== b.parent || up.base <= b.base) continue;
        for (const [u, v] of cornersIn(p, up)) expect(Math.abs(u) > up.w / 2 || Math.abs(v) > up.d / 2 || p.y + p.sy < up.y).toBe(true);
      }
    }
  });

  it('같은 지붕 바닥 소품끼리 겹치지 않는다', () => {
    const byBlock = new Map<number, RoofProp[]>();
    for (const p of props) {
      const b = blocks[p.block]!;
      if (Math.abs(p.y - roofY(b)) > 1e-6 || p.kind === PROP_KIND.steel || p.kind === PROP_KIND.solar) continue;
      byBlock.set(p.block, [...(byBlock.get(p.block) ?? []), p]);
    }
    for (const [bi, list] of byBlock) {
      const b = blocks[bi]!;
      const rects = list.map((p) => {
        const cs = cornersIn(p, b);
        return [Math.min(...cs.map((q) => q[0])), Math.max(...cs.map((q) => q[0])), Math.min(...cs.map((q) => q[1])), Math.max(...cs.map((q) => q[1]))] as const;
      });
      for (let i = 0; i < rects.length; i++) {
        for (let j = i + 1; j < rects.length; j++) {
          const a = rects[i]!;
          const c = rects[j]!;
          const sep = a[1] <= c[0] + 1e-6 || c[1] <= a[0] + 1e-6 || a[3] <= c[2] + 1e-6 || c[3] <= a[2] + 1e-6;
          expect(sep, `kinds ${list[i]!.kind} / ${list[j]!.kind}`).toBe(true);
        }
      }
    }
  });

  it('지붕이 넓은 맨 위 덩어리에는 소품이 있고, 종류가 다양하다', () => {
    const tops = blocks.map((b, i) => [b, i] as const).filter(([b]) => b.top && b.w * b.d > 200);
    const withProps = tops.filter(([, i]) => props.some((p) => p.block === i)).length;
    expect(withProps / tops.length).toBeGreaterThan(0.95);
    const kinds = new Set(props.map((p) => p.kind));
    for (const k of [PROP_KIND.hvac, PROP_KIND.housing, PROP_KIND.tank, PROP_KIND.vent, PROP_KIND.mast, PROP_KIND.helipad, PROP_KIND.solar, PROP_KIND.planter, PROP_KIND.duct]) expect(kinds.has(k), `kind ${k}`).toBe(true);
  });

  it('넓은 사무·유리 지붕은 설비가 빽빽하다(평균 9개 이상)', () => {
    const big = blocks.map((b, i) => [b, i] as const).filter(([b]) => b.top && b.w * b.d > 600 && (b.style === BUILDING_STYLE.glass || b.style === BUILDING_STYLE.office));
    const avg = big.reduce((n, [, i]) => n + props.filter((p) => p.block === i).length, 0) / big.length;
    expect(avg).toBeGreaterThanOrEqual(9);
  });

  it('헬기장은 높은 타워 몇 곳에만', () => {
    const pads = props.filter((p) => p.kind === PROP_KIND.helipad);
    expect(pads.length).toBeGreaterThan(0);
    expect(pads.length).toBeLessThanOrEqual(8);
    for (const p of pads) {
      const b = blocks[p.block]!;
      expect(b.top).toBe(true);
      expect(b.base + b.h).toBeGreaterThanOrEqual(100);
      expect(b.style === BUILDING_STYLE.glass || b.style === BUILDING_STYLE.office).toBe(true);
    }
  });

  it('물탱크는 받침 위에 있다', () => {
    const tanks = props.filter((p) => p.kind === PROP_KIND.tank);
    expect(tanks.length).toBeGreaterThan(10);
    for (const t of tanks) {
      const b = blocks[t.block]!;
      expect(t.y).toBeGreaterThan(roofY(b) + 1.5);
      const deck = props.find((p) => p.block === t.block && p.kind === PROP_KIND.steel && Math.abs(p.y + p.sy - t.y) < 1e-6 && Math.hypot(p.x - t.x, p.z - t.z) < 0.5);
      expect(deck).toBeDefined();
    }
  });

  it('삼각형 예산: 소품 전체(그림자 포함 2배)가 15만 개 아래', () => {
    const tris = [...props, ...skyProps].reduce((sum, p) => sum + SHAPE_TRIANGLES[p.shape]!, 0);
    const shadowTris = props.filter((p) => p.shape !== PROP_SHAPE.thin).reduce((sum, p) => sum + SHAPE_TRIANGLES[p.shape]!, 0);
    expect(tris + shadowTris).toBeLessThan(150_000);
  });

  it('같은 입력이면 같은 결과', () => {
    expect(planRooftops(blocks, 'full')).toEqual(props);
  });
});
