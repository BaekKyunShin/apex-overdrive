import { describe, expect, it } from 'vitest';
import { LOGO_COLORS, LOGO_INK, apexLayout, horizontalLayout } from '../../core/brand/logo';
import { CAP, HOUSE, HOUSE_MARK, HOUSE_SPONSOR, SPONSORS, boardTiles, labelLayout, logoFit, squeezeFor, tileU, tileZoom } from './signage';

describe('squeezeFor', () => {
  it('판과 칸의 비율이 같으면 누르지 않는다', () => {
    expect(squeezeFor(512, 128, 4)).toBe(1);
  });

  it('판이 칸보다 길쭉하면 그만큼 가로를 눌러 그린다(판에 붙어 늘어나면 제 비율)', () => {
    expect(squeezeFor(1024, 128, 16)).toBeCloseTo(0.5, 6);
    // 출발 게이트 전광판: 18 × 1.75m에 1024 × 128 칸.
    expect(squeezeFor(1024, 128, 18 / 1.75)).toBeCloseTo(0.7778, 3);
  });
});

describe('자사 상표(직접 그린 로고)', () => {
  it('색은 로고의 어두운 바탕용 값 그대로: 먹색 판 + 밝은 글자 + 빨간 삼각형', () => {
    expect(HOUSE).toEqual({ ink: LOGO_INK, paper: LOGO_COLORS.dark.fg, redline: LOGO_COLORS.dark.red });
  });

  it('두 가지 형태: "APEX" 낱말(삼각형 포함)과 가로 로고 — 공용 로고 모듈의 좌표 그대로', () => {
    expect(HOUSE_MARK.apex).toEqual(apexLayout());
    expect(HOUSE_MARK.horizontal).toEqual(horizontalLayout());
    expect(HOUSE_MARK.apex.rows[0]!.tri).toBe(true);
    expect(HOUSE_MARK.horizontal.rows[0]!.tri).toBe(true);
  });

  it('자사 후원사 칸은 하나뿐이다', () => {
    expect(SPONSORS.filter((s) => s.house)).toHaveLength(1);
    expect(SPONSORS[HOUSE_SPONSOR]!.text).toBe('APEX');
  });
});

describe('logoFit', () => {
  const APEX = { w: 485, h: 100 };
  const WIDE = { w: 1547, h: 100 };

  it('넓은 판: 글자 높이가 판 높이의 cap 배가 된다', () => {
    const f = logoFit({ w: 2000, h: 100 }, APEX, { cap: 0.5 });
    expect(f.height).toBeCloseTo(50, 6);
    expect(f.scale).toBeCloseTo(0.5, 6);
    expect(f.width).toBeCloseTo(242.5, 6);
  });

  it('좁은 판: 로고 폭이 판 폭의 fill 배를 넘지 않게 줄인다(비율은 그대로)', () => {
    const f = logoFit({ w: 1000, h: 128 }, WIDE, { cap: 0.5, fill: 0.9 });
    expect(f.width).toBeCloseTo(900, 6);
    expect(f.height).toBeLessThan(64);
    expect(f.width / f.height).toBeCloseTo(15.47, 6);
  });

  it('판 한가운데에 놓는다(로고는 대문자 높이가 곧 전체 높이라 위아래 여백이 같다)', () => {
    const box = { w: 900, h: 120 };
    const f = logoFit(box, APEX, { cap: 0.6 });
    expect(f.x).toBeCloseTo(box.w - (f.x + f.width), 6);
    expect(f.y).toBeCloseTo(box.h - (f.y + f.height), 6);
  });

  it('판 밖으로 나가지 않는다', () => {
    for (const cap of [0.3, 0.5, 0.8, 1.4]) {
      for (const logo of [APEX, WIDE]) {
        const box = { w: 700, h: 100 };
        const f = logoFit(box, logo, { cap });
        expect(f.x).toBeGreaterThanOrEqual(0);
        expect(f.y).toBeGreaterThanOrEqual(0);
        expect(f.x + f.width).toBeLessThanOrEqual(box.w);
        expect(f.y + f.height).toBeLessThanOrEqual(box.h);
      }
    }
  });

  it('출발 게이트 전광판(18 × 1.75m)의 가로 로고: 옆 여백이 위아래 여백보다 넓다', () => {
    const f = logoFit({ w: 18, h: 1.75 }, WIDE, { cap: 0.5 });
    expect(f.height).toBeCloseTo(0.875, 6);
    expect(f.x).toBeGreaterThan(f.y);
    expect(f.width / 18).toBeGreaterThan(0.6);
  });
});

describe('labelLayout', () => {
  it('넓은 판: 대문자 높이가 판 높이의 cap 배, 글자는 가로 가운데', () => {
    const l = labelLayout({ w: 1000, h: 100 }, 8, { cap: 0.4 });
    expect(l.fontSize * CAP).toBeCloseTo(40, 6);
    expect(l.textX).toBeCloseTo((1000 - 8 * l.fontSize) / 2, 6);
  });

  it('좁은 판: 글자 폭이 판 폭의 fill 배를 넘지 않게 줄인다', () => {
    const l = labelLayout({ w: 300, h: 100 }, 8, { cap: 0.4, fill: 0.8 });
    expect(8 * l.fontSize).toBeCloseTo(240, 6);
  });

  it('대문자 상자가 세로 가운데에 온다', () => {
    const l = labelLayout({ w: 1000, h: 100 }, 8, { cap: 0.4 });
    const capTop = l.baseline - CAP * l.fontSize;
    expect(capTop).toBeCloseTo(100 - l.baseline, 6);
  });
});

describe('boardTiles', () => {
  const C = 4;

  it('판이 칸보다 길쭉하면 가운데 조각이 칸 비율을 지키고 양옆은 민판으로 채운다', () => {
    const t = boardTiles(8, C, 0);
    expect(t).toHaveLength(3);
    expect(t[1]!.x1 - t[1]!.x0).toBeCloseTo(0.5, 6);
    expect([t[1]!.u0, t[1]!.u1, t[1]!.v0, t[1]!.v1]).toEqual([0, 1, 0, 1]);
    // 민판: 칸의 세로 한 줄(가로 폭 0)만 늘여 쓴다.
    expect(t[0]!.u0).toBe(t[0]!.u1);
    expect(t[2]!.u0).toBe(t[2]!.u1);
    for (const p of t) expect([p.y0, p.y1]).toEqual([0, 1]);
  });

  it('판이 칸보다 뭉툭하면 가운데 띠가 칸 비율을 지키고 위아래를 민판으로 채운다', () => {
    const t = boardTiles(2, C, 0);
    expect(t).toHaveLength(3);
    expect(t[1]!.y1 - t[1]!.y0).toBeCloseTo(0.5, 6);
    expect([t[1]!.u0, t[1]!.u1, t[1]!.v0, t[1]!.v1]).toEqual([0, 1, 0, 1]);
    expect(t[0]!.v0).toBe(t[0]!.v1);
    expect(t[2]!.v0).toBe(t[2]!.v1);
    for (const p of t) expect([p.x0, p.x1]).toEqual([0, 1]);
  });

  it('조각들이 판을 빈틈없이, 대칭으로 덮는다', () => {
    for (const a of [2, 3.2, 4.5, 5.4, 7.14, 12]) {
      const t = boardTiles(a, C);
      const area = t.reduce((sum, p) => sum + (p.x1 - p.x0) * (p.y1 - p.y0), 0);
      expect(area).toBeCloseTo(1, 9);
      t.forEach((p, k) => {
        const q = t[t.length - 1 - k]!;
        expect(p.x0).toBeCloseTo(1 - q.x1, 9);
        expect(p.y0).toBeCloseTo(1 - q.y1, 9);
        expect(p.u0).toBeCloseTo(1 - q.u1, 9);
        expect(p.v0).toBeCloseTo(1 - q.v1, 9);
      });
    }
  });

  it('가운데 조각은 판 위에서 칸의 쓰는 부분과 같은 가로세로 비다', () => {
    for (const a of [2, 3.2, 5.4, 7.14, 12]) {
      const m = boardTiles(a, C, 0.05)[1]!;
      expect(((m.x1 - m.x0) * a) / (m.y1 - m.y0)).toBeCloseTo((C * (m.u1 - m.u0)) / (m.v1 - m.v0), 6);
    }
  });

  it('칸 가장자리(margin)는 쓰지 않는다: 밉맵이 옆 칸과 섞이는 자리', () => {
    const t = boardTiles(8, C, 0.05);
    expect([t[1]!.u0, t[1]!.u1]).toEqual([0.05, 0.95]);
    expect(t[0]!.u0).toBe(0.05);
    expect(t[2]!.u0).toBe(0.95);
    const n = boardTiles(2, C, 0.05);
    expect([n[1]!.u0, n[1]!.u1]).toEqual([0.05, 0.95]);
    expect(n[0]!.v0).toBe(0.05);
    expect(n[2]!.v0).toBe(0.95);
  });

  it('칸과 비율이 같은 판은 한 조각이다', () => {
    const t = boardTiles(C, C, 0);
    expect(t).toEqual([{ x0: 0, x1: 1, y0: 0, y1: 1, u0: 0, u1: 1, v0: 0, v1: 1 }]);
  });
});

describe('tileZoom · tileU (방호벽 자사 판)', () => {
  // 벽 광고판 한 장 12 × 0.741m, 아틀라스 칸 4 : 1.
  const pitch = 12 / 0.741;

  it('구획 안에서 칸이 제 비율이 되는 확대율', () => {
    expect(tileZoom(pitch, 4, 1)).toBeCloseTo(pitch / 4, 6);
    expect(tileZoom(pitch, 4, 2)).toBeCloseTo(pitch / 8, 6);
  });

  it('구획 가운데가 칸 가운데다', () => {
    const z = tileZoom(pitch, 4, 2);
    expect(tileU(0.25, 2, z)).toBeCloseTo(0.5, 6);
    expect(tileU(0.75, 2, z)).toBeCloseTo(0.5, 6);
  });

  it('칸은 구획 폭의 1/zoom만 차지하고 그 바깥은 칸 가장자리(먹색)로 고정된다', () => {
    const z = tileZoom(pitch, 4, 2);
    const half = 0.5 / 2 / z;
    expect(tileU(0.25 - half * 0.5, 2, z, 0.02)).toBeCloseTo(0.25, 6);
    expect(tileU(0.25 + half * 0.5, 2, z, 0.02)).toBeCloseTo(0.75, 6);
    expect(tileU(0.25 - half * 1.5, 2, z, 0.02)).toBe(0.02);
    expect(tileU(0.25 + half * 1.5, 2, z, 0.02)).toBe(0.98);
    expect(tileU(0.5, 2, z, 0.02)).toBe(0.02);
    expect(tileU(0.0, 2, z, 0.02)).toBe(0.02);
  });
});
