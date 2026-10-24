import { describe, expect, it } from 'vitest';
import facadeMeta from '../../../data/facadeMeta.json';
import { BUILDING_STYLE } from './cityPlan';
import {
  GLASS_TYPES,
  INTERIOR_FAR,
  INTERIOR_NEAR,
  ROOM_KIND,
  interiorWeight,
  roomDepth,
  roomLayer,
  roomSpan,
  windowSpec,
} from './windowRooms';

const SEEDS = Array.from({ length: 400 }, (_, i) => ((i * 0.6180339887) % 1) * 0.999 + 0.0005);

describe('facadeMeta 창 배열', () => {
  // 텍스처 발광 지도에서 잰 실제 창 칸 수·창 중심 위상(창 하나 = 방 하나의 앞면).
  const win = Object.fromEntries((facadeMeta as { key: string; window: { grid: number[]; phase: number[]; open: number[] } }[]).map((f) => [f.key, f.window]));

  it('통유리·사무 외벽은 판 하나가 칸 하나(창 중심 = 칸 중심)', () => {
    expect(win['glass']!.grid).toEqual([16, 10]);
    expect(win['office']!.grid).toEqual([14, 8]);
    expect(win['glass']!.phase).toEqual([0, 0]);
    expect(win['office']!.phase).toEqual([0, 0]);
  });

  it('벽돌·석재·기둥 외벽은 창 중심이 텍스처 칸 경계에 있어 반 칸 민다', () => {
    for (const k of ['brick', 'stone', 'pillar']) {
      expect(win[k]!.grid).toEqual([6, 6]);
      expect(win[k]!.phase).toEqual([0.5, 0.5]);
      // 창 구멍은 칸의 약 60%
      expect(win[k]!.open[0]).toBeGreaterThan(0.5);
      expect(win[k]!.open[0]).toBeLessThan(0.7);
    }
  });
});

describe('windowSpec', () => {
  it('같은 건물은 항상 같은 값', () => {
    expect(windowSpec(BUILDING_STYLE.glass, 0.37, 'glass')).toEqual(windowSpec(BUILDING_STYLE.glass, 0.37, 'glass'));
  });

  it('유리·사무 건물은 사무실, 주거·창고는 집', () => {
    expect(windowSpec(BUILDING_STYLE.glass, 0.2, 'glass').kind).toBe(ROOM_KIND.office);
    expect(windowSpec(BUILDING_STYLE.office, 0.2, 'stone').kind).toBe(ROOM_KIND.office);
    expect(windowSpec(BUILDING_STYLE.residential, 0.2, 'brick').kind).toBe(ROOM_KIND.home);
    expect(windowSpec(BUILDING_STYLE.warehouse, 0.2, 'brick').kind).toBe(ROOM_KIND.home);
  });

  it('통유리 타워는 색 코팅 유리(푸른·초록·청동·은색)가 대부분이고 네 가지가 모두 나온다', () => {
    const counts = new Map<string, number>();
    for (const s of SEEDS) {
      const g = GLASS_TYPES[windowSpec(BUILDING_STYLE.glass, s, 'glass').glass]!;
      counts.set(g.key, (counts.get(g.key) ?? 0) + 1);
    }
    for (const k of ['blue', 'green', 'bronze', 'silver']) expect(counts.get(k) ?? 0).toBeGreaterThan(SEEDS.length * 0.08);
    expect(counts.get('clear') ?? 0).toBeLessThan(SEEDS.length * 0.2);
  });

  it('벽돌·석재 주거동은 투명 유리가 대부분', () => {
    let clear = 0;
    for (const s of SEEDS) if (GLASS_TYPES[windowSpec(BUILDING_STYLE.residential, s, 'brick').glass]!.key === 'clear') clear++;
    expect(clear).toBeGreaterThan(SEEDS.length * 0.6);
  });

  it('밤에 켜진 방 비율(점유율)은 0.1~1, 사무동이 주거동보다 낮다', () => {
    let office = 0;
    let home = 0;
    for (const s of SEEDS) {
      const o = windowSpec(BUILDING_STYLE.office, s, 'office').occupancy;
      const h = windowSpec(BUILDING_STYLE.residential, s, 'brick').occupancy;
      for (const v of [o, h]) {
        expect(v).toBeGreaterThanOrEqual(0.1);
        expect(v).toBeLessThanOrEqual(1);
      }
      office += o;
      home += h;
    }
    expect(office).toBeLessThan(home);
  });

  it('유리 종류 반사율: 투명이 가장 낮고, 정면 반사율은 0.04~0.3', () => {
    const clear = GLASS_TYPES.find((g) => g.key === 'clear')!;
    for (const g of GLASS_TYPES) {
      for (const c of g.f0) {
        expect(c).toBeGreaterThanOrEqual(0.04);
        expect(c).toBeLessThanOrEqual(0.3);
      }
      if (g !== clear) expect(Math.max(...g.f0)).toBeGreaterThan(Math.max(...clear.f0));
      // 반사가 강한 유리일수록 덜 비친다(투과 낮음)
      expect(Math.max(...g.transmit)).toBeLessThanOrEqual(Math.max(...clear.transmit));
    }
  });
});

describe('roomSpan', () => {
  // 칸 가로/세로 비: 통유리 1.625/2.6, 사무 1.79/3.125, 벽돌·석재 1
  const ASPECTS = [0.625, 0.573, 1];

  it('한 층의 칸을 빈틈없이 방으로 나누고, 같은 방의 칸은 같은 시작 칸을 가진다', () => {
    for (const aspect of ASPECTS) {
      for (const kind of [ROOM_KIND.office, ROOM_KIND.home]) {
        for (const seed of [0.11, 0.52, 0.93]) {
          for (let floor = 0; floor < 12; floor++) {
            for (let x = -20; x < 20; x++) {
              const r = roomSpan(x, floor, seed, kind, aspect);
              expect(r.width).toBeGreaterThanOrEqual(1);
              expect(r.start).toBeLessThanOrEqual(x);
              expect(x).toBeLessThan(r.start + r.width);
              for (let k = r.start; k < r.start + r.width; k++) expect(roomSpan(k, floor, seed, kind, aspect)).toEqual(r);
            }
          }
        }
      }
    }
  });

  it('방 가로/층고 비가 사무실 1.6~2.6(트인 사무 공간), 집 1~1.6에 가깝게 칸 수를 고른다', () => {
    for (const aspect of ASPECTS) {
      for (const seed of SEEDS.slice(0, 60)) {
        for (let floor = 0; floor < 10; floor++) {
          const o = roomSpan(0, floor, seed, ROOM_KIND.office, aspect).width * aspect;
          const h = roomSpan(0, floor, seed, ROOM_KIND.home, aspect).width * aspect;
          expect(o).toBeGreaterThanOrEqual(1.6 - aspect / 2 - 1e-9);
          expect(o).toBeLessThanOrEqual(2.6 + aspect / 2 + 1e-9);
          expect(h).toBeGreaterThanOrEqual(Math.min(1 - aspect / 2, aspect) - 1e-9);
          expect(h).toBeLessThanOrEqual(1.6 + aspect / 2 + 1e-9);
        }
      }
    }
  });

  it('층마다 방 폭이 달라진다', () => {
    const widths = new Set<number>();
    for (let floor = 0; floor < 20; floor++) widths.add(roomSpan(0, floor, 0.37, ROOM_KIND.office, 0.625).width);
    expect(widths.size).toBeGreaterThan(1);
  });
});

describe('roomDepth / roomLayer', () => {
  it('사무실은 깊고(층고의 2~3.2배), 집은 얕다(1.3~2배)', () => {
    for (let i = 0; i < 200; i++) {
      const h = i / 200;
      const o = roomDepth(h, ROOM_KIND.office, 3);
      const m = roomDepth(h, ROOM_KIND.home, 3);
      expect(o).toBeGreaterThanOrEqual(6);
      expect(o).toBeLessThanOrEqual(9.6);
      expect(m).toBeGreaterThanOrEqual(3.9);
      expect(m).toBeLessThanOrEqual(6);
    }
  });

  it('방 그림 층: 사무실은 앞쪽 6장, 집은 뒤쪽 6장을 고르게 쓴다', () => {
    const office = new Set<number>();
    const home = new Set<number>();
    for (let i = 0; i < 500; i++) {
      office.add(roomLayer(i / 500, ROOM_KIND.office));
      home.add(roomLayer(i / 500, ROOM_KIND.home));
    }
    expect([...office].sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4, 5]);
    expect([...home].sort((a, b) => a - b)).toEqual([6, 7, 8, 9, 10, 11]);
  });
});

describe('interiorWeight (거리별 비용)', () => {
  it('가까운 건물은 실내 매핑 전부, 먼 건물은 평균색만', () => {
    expect(interiorWeight(40, 80)).toBe(1);
    expect(interiorWeight(INTERIOR_NEAR - 1, 40)).toBe(1);
    expect(interiorWeight(INTERIOR_FAR + 1, 40)).toBe(0);
    expect(interiorWeight(2000, 40)).toBe(0);
    expect(INTERIOR_FAR).toBeLessThanOrEqual(260);
  });

  it('창 칸이 화면에서 너무 작으면(몇 픽셀) 가까워도 끈다', () => {
    expect(interiorWeight(60, 2)).toBe(0);
    expect(interiorWeight(60, 3.5)).toBeGreaterThan(0);
    expect(interiorWeight(60, 3.5)).toBeLessThan(1);
  });

  it('거리·크기에 대해 단조', () => {
    let prev = 1;
    for (let d = 0; d < 400; d += 5) {
      const w = interiorWeight(d, 30);
      expect(w).toBeLessThanOrEqual(prev + 1e-12);
      prev = w;
    }
    prev = 0;
    for (let px = 0; px < 40; px += 0.5) {
      const w = interiorWeight(50, px);
      expect(w).toBeGreaterThanOrEqual(prev - 1e-12);
      prev = w;
    }
  });
});
