import { describe, expect, it } from 'vitest';
import { CITY_CIRCUIT, CITY_OVERPASS } from '../../../data/tracks/city';
import { buildTrack } from '../../../sim/track/track';
import { gridSlots } from '../../../sim/race/session';
import { SPONSORS } from '../signage';
import { planCity } from './cityPlan';
import { TrackField } from './placement';
import {
  DECK,
  GANTRY,
  MENU_BACKDROP,
  STAND,
  STAND_BOARD,
  deckFrame,
  deckLampHeads,
  deckLamps,
  gantryFrame,
  inMenuBackdrop,
  deckMembers,
  occupiedSeats,
  pitBays,
  railPosts,
  seatBlocks,
  seatSlots,
  sideStrip,
  standAisles,
  standBoardSponsor,
  standBoards,
  standDepth,
  standRows,
  toWorld,
  wallBackdropCell,
  wallBackdropCells,
  wallBoardFromStart,
} from './venueLayout';

const track = buildTrack(CITY_CIRCUIT.layout);
const field = new TrackField(track);
const plan = planCity(track, CITY_CIRCUIT, 7, 1);
const DEG = 180 / Math.PI;

describe('sideStrip(트랙 옆 직선 부지 좌표계)', () => {
  const st = plan.grandstands[0]!;
  const f = sideStrip(track, st.index0, st.index1, st.side);

  it('U·V는 서로 수직인 수평 단위벡터이고, V는 트랙 바깥쪽을 향한다', () => {
    expect(Math.hypot(f.ux, f.uz)).toBeCloseTo(1, 6);
    expect(Math.hypot(f.vx, f.vz)).toBeCloseTo(1, 6);
    expect(f.ux * f.vx + f.uz * f.vz).toBeCloseTo(0, 6);
    const i = st.index0;
    const out = (f.vx * track.tz[i]! - f.vz * track.tx[i]!) * st.side;
    expect(out).toBeGreaterThan(0.99);
    expect(f.length).toBeGreaterThan(200);
  });

  it('z ≥ 0.4(벽 바깥)인 부지는 구간 어디서도 도로·런오프·벽에 걸리지 않는다', () => {
    for (let x = 0; x <= f.length; x += 2) {
      for (const z of [0.4, STAND.walkway, 8, standDepth()]) {
        const [wx, , wz] = toWorld(f, x, 0, z);
        expect(field.clear(wx, wz, 0.3), `x ${x} z ${z}`).toBe(true);
      }
    }
  });

  it('양 끝 지면 높이는 트랙 높이를 따른다', () => {
    expect(f.y0).toBeCloseTo(track.py[st.index0]!, 6);
    expect(f.y1).toBeCloseTo(track.py[st.index1]!, 6);
  });
});

describe('관중석 줄·통로·좌석', () => {
  const rows = standRows();

  it('관중석 깊이는 예약된 부지(벽 + 26m) 안에 든다', () => {
    expect(standDepth()).toBeLessThan(26);
    expect(rows[rows.length - 1]!.z1).toBeLessThan(standDepth());
  });

  it('줄은 앞에서 뒤로 빈틈없이 이어지고 뒤로 갈수록 높아진다(경사 25~35°)', () => {
    expect(rows[0]!.z0).toBeCloseTo(STAND.walkway, 6);
    expect(rows[0]!.y).toBeCloseTo(STAND.podium, 6);
    for (let k = 1; k < rows.length; k++) {
      expect(rows[k]!.z0).toBeCloseTo(rows[k - 1]!.z1, 6);
      expect(rows[k]!.y).toBeGreaterThan(rows[k - 1]!.y);
    }
    const last = rows[rows.length - 1]!;
    const rake = Math.atan2(last.y - rows[0]!.y, last.z0 - rows[0]!.z0) * DEG;
    expect(rake).toBeGreaterThan(25);
    expect(rake).toBeLessThan(35);
  });

  it('통로는 양 끝 벽에서 떨어져 고른 간격으로 놓인다', () => {
    const len = 220;
    const a = standAisles(len);
    expect(a.length).toBeGreaterThanOrEqual(6);
    for (let k = 1; k < a.length; k++) expect(a[k]! - a[k - 1]!).toBeCloseTo(a[1]! - a[0]!, 6);
    expect(a[0]!).toBeGreaterThan(STAND.endMargin + STAND.aisleEvery * 0.8);
    expect(a[a.length - 1]!).toBeLessThan(len - STAND.endMargin - STAND.aisleEvery * 0.8);
  });

  it('좌석 블록은 통로와 양 끝 벽 사이를 채우고 서로 겹치지 않는다', () => {
    const len = 220;
    const blocks = seatBlocks(len);
    expect(blocks.length).toBe(standAisles(len).length + 1);
    expect(blocks[0]![0]).toBeCloseTo(STAND.endMargin, 6);
    expect(blocks[blocks.length - 1]![1]).toBeCloseTo(len - STAND.endMargin, 6);
    for (let k = 1; k < blocks.length; k++) expect(blocks[k]![0] - blocks[k - 1]![1]).toBeCloseTo(STAND.aisleWidth, 6);
  });

  it('좌석은 통로·양 끝 벽과 겹치지 않고 같은 블록 안에서 seatPitch 간격으로 놓인다', () => {
    const len = 220;
    const seats = seatSlots(len);
    const aisles = standAisles(len);
    for (const s of seats) {
      for (const a of aisles) expect(Math.abs(s.x - a)).toBeGreaterThanOrEqual(STAND.aisleWidth / 2 + STAND.seatPitch / 2 - 1e-9);
      expect(s.x - STAND.seatPitch / 2).toBeGreaterThanOrEqual(STAND.endMargin - 1e-9);
      expect(s.x + STAND.seatPitch / 2).toBeLessThanOrEqual(len - STAND.endMargin + 1e-9);
      expect(s.row).toBeGreaterThanOrEqual(0);
      expect(s.row).toBeLessThan(STAND.rows);
    }
    const row0 = seats.filter((s) => s.row === 0).map((s) => s.x);
    const gaps = row0.slice(1).map((x, k) => x - row0[k]!);
    expect(gaps.filter((g) => Math.abs(g - STAND.seatPitch) < 1e-6).length).toBe(gaps.length - aisles.length);
    expect(seats.length).toBe(row0.length * STAND.rows);
  });
});

describe('관중 자리(occupiedSeats)', () => {
  const len = 220;
  const slots = seatSlots(len);
  const xStart = 150;
  const taken = occupiedSeats(slots, len, xStart, 7);

  it('같은 시드면 같은 자리, 다른 시드면 다른 자리', () => {
    expect(occupiedSeats(slots, len, xStart, 7)).toEqual(taken);
    expect(occupiedSeats(slots, len, xStart, 8)).not.toEqual(taken);
  });

  it('좌석 중 일부(45~75%)만 차고, 모두 실제 좌석 자리다', () => {
    const ratio = taken.length / slots.length;
    expect(ratio).toBeGreaterThan(0.45);
    expect(ratio).toBeLessThan(0.75);
    const keys = new Set(slots.map((s) => `${s.x.toFixed(4)}:${s.row}`));
    for (const s of taken) expect(keys.has(`${s.x.toFixed(4)}:${s.row}`)).toBe(true);
  });

  it('출발선 가까운 블록이 먼 끝보다 더 붐빈다', () => {
    const near = (xs: typeof slots) => xs.filter((s) => Math.abs(s.x - xStart) < 25).length;
    const far = (xs: typeof slots) => xs.filter((s) => s.x < 25).length;
    expect(near(taken) / near(slots)).toBeGreaterThan(far(taken) / far(slots) + 0.1);
  });
});

describe('관중석 앞벽 광고판', () => {
  const st = plan.grandstands[0]!;
  const f = sideStrip(track, st.index0, st.index1, st.side);
  const boards = standBoards(f.length);
  const HOUSE = SPONSORS.findIndex((s) => s.house);
  const i0 = Math.round(CITY_CIRCUIT.startS / track.spacing) % track.count;
  /** 출발선의 관중석 길이 방향 위치. */
  const xStart = (track.px[i0]! - f.ox) * f.ux + (track.pz[i0]! - f.oz) * f.uz;
  const sponsorOf = (k: number): number => standBoardSponsor(k, (boards[k]!.x0 + boards[k]!.x1) / 2 - xStart, SPONSORS.length, HOUSE);

  it('판은 같은 간격으로 놓이고 서로 겹치지 않으며 양 끝 벽 안쪽에 든다', () => {
    expect(boards.length).toBeGreaterThan(10);
    boards.forEach((b, k) => {
      expect(b.x1 - b.x0).toBeCloseTo(STAND_BOARD.width, 6);
      expect(b.x0).toBeCloseTo(STAND_BOARD.first + k * STAND_BOARD.pitch, 6);
      expect(b.x0).toBeGreaterThan(STAND.endMargin);
      expect(b.x1).toBeLessThan(f.length - STAND.endMargin);
      if (k > 0) expect(b.x0).toBeGreaterThan(boards[k - 1]!.x1);
    });
  });

  it('후원사는 차례대로 돈다: 메뉴 배경 구간 밖에서는 자사 판도 제 차례에 나온다', () => {
    for (let k = 0; k < 24; k++) {
      expect(standBoardSponsor(k, MENU_BACKDROP.from - 1, SPONSORS.length, HOUSE)).toBe(k % SPONSORS.length);
      expect(standBoardSponsor(k, MENU_BACKDROP.to + 1, SPONSORS.length, HOUSE)).toBe(k % SPONSORS.length);
    }
  });

  it('메뉴 배경 구간에서는 자사 판을 쓰지 않는다: 양옆 판과 다른 남의 상표로 바꾼다(메뉴 글자 뒤에서 같은 로고가 겹쳐 읽힌다)', () => {
    for (let k = 0; k < 24; k++)
      for (const d of [MENU_BACKDROP.from + 1, -38, 0, MENU_BACKDROP.to - 1]) {
        const i = standBoardSponsor(k, d, SPONSORS.length, HOUSE);
        expect(i, `${k} ${d}`).not.toBe(HOUSE);
        expect(SPONSORS[i]!.house, `${k} ${d}`).toBeFalsy();
        // 자사 차례가 아니면 그대로, 자사 차례면 양옆 판과 다른 상표.
        if (k % SPONSORS.length !== HOUSE) expect(i).toBe(k % SPONSORS.length);
        else for (const n of [k - 1, k + 1]) expect(i, `${k} ${d}`).not.toBe(((n % SPONSORS.length) + SPONSORS.length) % SPONSORS.length);
      }
  });

  it('메뉴 배경 구간은 출발 그리드 여덟 칸과 그 앞뒤(옆에서 보는 숏의 화면 폭)를 덮는다', () => {
    const slots = gridSlots(8, CITY_CIRCUIT.startS, track.length).map((g) => g.s - CITY_CIRCUIT.startS);
    expect(MENU_BACKDROP.from).toBeLessThan(Math.min(...slots) - 40);
    expect(MENU_BACKDROP.to).toBeGreaterThan(Math.max(...slots) + 20);
  });

  it('도심 서킷: 메뉴 차가 서는 그리드 칸(출발선 뒤 38m) 옆 판은 자사 판이 아니고, 관중석의 다른 곳에는 자사 판이 남는다', () => {
    const mine = gridSlots(8, CITY_CIRCUIT.startS, track.length)[4]!.s - CITY_CIRCUIT.startS;
    expect(mine).toBeCloseTo(-38, 6);
    const near = boards.map((b, k) => ({ k, d: (b.x0 + b.x1) / 2 - xStart })).filter((b) => Math.abs(b.d - mine) < 45);
    expect(near.length).toBeGreaterThanOrEqual(6);
    for (const b of near) expect(sponsorOf(b.k), `판 ${b.k}`).not.toBe(HOUSE);
    // 원래 차례로는 이 구간에 자사 판이 하나 있었다.
    expect(near.some((b) => b.k % SPONSORS.length === HOUSE)).toBe(true);
    expect(boards.some((_, k) => sponsorOf(k) === HOUSE)).toBe(true);
    // 이웃한 두 판이 같은 상표인 곳은 없다.
    for (let k = 1; k < boards.length; k++) expect(sponsorOf(k), `판 ${k}`).not.toBe(sponsorOf(k - 1));
  });
});

describe('고가도로 상세', () => {
  const o = CITY_OVERPASS;
  const d = deckFrame(o);

  it('상판 좌표계: 원점·끝점·폭·높이가 고가 상수와 맞다', () => {
    expect(d.length).toBeCloseTo(Math.hypot(o.x1 - o.x0, o.z1 - o.z0), 6);
    const [x0, y0, z0] = toWorld(d, 0, o.deckY, 0);
    const [x1, , z1] = toWorld(d, d.length, o.deckY, 0);
    expect([x0, y0, z0]).toEqual([o.x0, o.deckY, o.z0]);
    expect(x1).toBeCloseTo(o.x1, 6);
    expect(z1).toBeCloseTo(o.z1, 6);
    expect(d.width).toBe(o.width);
  });

  it('난간 기둥은 상판 양쪽 가장자리를 따라 같은 간격으로 선다', () => {
    const posts = railPosts(d, 2.5);
    const left = posts.filter((p) => p.z > 0).map((p) => p.x);
    const right = posts.filter((p) => p.z < 0).map((p) => p.x);
    expect(left.length).toBe(right.length);
    expect(left.length).toBeGreaterThan(d.length / 2.5 - 2);
    for (const p of posts) {
      expect(Math.abs(p.z)).toBeCloseTo(d.width / 2 - DECK.postInset, 6);
      expect(p.x).toBeGreaterThanOrEqual(0);
      expect(p.x).toBeLessThanOrEqual(d.length);
    }
    for (let k = 1; k < left.length; k++) expect(left[k]! - left[k - 1]!).toBeCloseTo(2.5, 6);
  });

  it('상판 가로등 갓(발광면) 세계 위치: 조명 수만큼, 상판 위 7.7m 남짓, 좌우 가장자리 안쪽', () => {
    const heads = deckLampHeads(o);
    const lamps = deckLamps(d, 36);
    expect(heads.length).toBe(lamps.length);
    heads.forEach(([x, y, z], k) => {
      expect(y).toBeCloseTo(o.deckY + DECK.parapetH + 7.7, 6);
      const [wx, , wz] = toWorld(d, lamps[k]!.x, 0, lamps[k]!.side * (d.width / 2 - 2.3));
      expect(x).toBeCloseTo(wx, 6);
      expect(z).toBeCloseTo(wz, 6);
    });
  });

  it('상판 조명은 좌우를 번갈아 간격대로 놓인다', () => {
    const lamps = deckLamps(d, 36);
    expect(lamps.length).toBeGreaterThan(d.length / 36 - 2);
    lamps.forEach((l, k) => {
      expect(l.side).toBe(k % 2 === 0 ? 1 : -1);
      if (k) expect(l.x - lamps[k - 1]!.x).toBeCloseTo(36, 6);
      expect(l.x).toBeGreaterThan(0);
      expect(l.x).toBeLessThan(d.length);
    });
  });

  it('상판 단면 부재는 기존 상판 밑면(deckY − 1.6) 아래로 내려오지 않고 폭 안에 든다(트랙 위 높이 유지)', () => {
    const parts = deckMembers(d);
    for (const m of parts) {
      expect(m.y0).toBeGreaterThanOrEqual(-DECK.depth - 1e-9);
      expect(m.y1).toBeLessThanOrEqual(1e-9);
      expect(m.y1).toBeGreaterThan(m.y0);
      expect(m.z1).toBeGreaterThan(m.z0);
      expect(Math.max(Math.abs(m.z0), Math.abs(m.z1))).toBeLessThanOrEqual(d.width / 2 + 1e-9);
    }
    expect(DECK.depth).toBe(1.6);
    expect(Math.min(...parts.map((m) => m.y0))).toBeCloseTo(-DECK.depth, 6);
  });

  it('강판 거더는 좌우 대칭으로 같은 간격, 슬래브 바로 밑에 붙고 가장자리 보 안쪽에 있다', () => {
    const parts = deckMembers(d);
    const webs = parts.filter((m) => m.kind === 'web').map((m) => (m.z0 + m.z1) / 2).sort((a, b) => a - b);
    expect(webs.length).toBeGreaterThanOrEqual(4);
    for (let k = 1; k < webs.length; k++) expect(webs[k]! - webs[k - 1]!).toBeCloseTo(webs[1]! - webs[0]!, 6);
    expect(webs[0]! + webs[webs.length - 1]!).toBeCloseTo(0, 6);
    const slab = parts.find((m) => m.kind === 'slab')!;
    for (const w of parts.filter((m) => m.kind === 'web')) expect(w.y1).toBeCloseTo(slab.y0, 6);
    const edge = parts.filter((m) => m.kind === 'edge');
    expect(edge.length).toBe(2);
    for (const e of edge) expect(Math.min(Math.abs(e.z0), Math.abs(e.z1))).toBeGreaterThan(webs[webs.length - 1]! + 1);
  });
});

describe('출발 게이트', () => {
  const g = gantryFrame(track, CITY_CIRCUIT.startS);
  const i = Math.round(CITY_CIRCUIT.startS / track.spacing) % track.count;

  it('두 기둥은 양쪽 벽(두께 0.35m)과 펜스 바깥에 선다', () => {
    for (const sx of [-1, 1]) {
      const [x, , z] = toWorld(g, (sx * g.span) / 2, 0, 0);
      const lh = Math.hypot(track.tx[i]!, track.tz[i]!);
      const lat = ((x - track.px[i]!) * track.tz[i]! - (z - track.pz[i]!) * track.tx[i]!) / lh;
      const wall = lat > 0 ? track.wallLeft[i]! : track.wallRight[i]!;
      expect(Math.abs(lat) - GANTRY.pillar / 2).toBeGreaterThan(wall + 0.35);
    }
  });

  it('빔 아래는 노면에서 6m 이상 높다', () => {
    expect(GANTRY.clearance).toBeGreaterThanOrEqual(6);
    expect(g.oy).toBeCloseTo(track.py[i]!, 6);
  });
});

describe('피트 차고', () => {
  it('차고 칸은 건물 길이를 같은 폭으로 나누고 양 끝 여유를 둔다', () => {
    const bays = pitBays(180, 9, 2);
    expect(bays.length).toBe(19);
    const w = bays[0]![1] - bays[0]![0];
    for (const [a, b] of bays) expect(b - a).toBeCloseTo(w, 6);
    for (let k = 1; k < bays.length; k++) expect(bays[k]![0]).toBeCloseTo(bays[k - 1]![1], 6);
    expect(bays[0]![0]).toBeGreaterThanOrEqual(2 - 1e-9);
    expect(bays[bays.length - 1]![1]).toBeLessThanOrEqual(178 + 1e-9);
    expect(w).toBeGreaterThan(8.5);
  });
});

describe('방호벽 광고판의 메뉴 배경 구간(셰이더와 같은 식, trackMaterials.createWallMaterial)', () => {
  const L = 3500;
  const START = 330;
  const PITCH = 12;

  it('판 번호 → 판 가운데의 출발선 기준 위치(m): 왼쪽 벽 판 k와 오른쪽 벽 판 -(k+1)은 같은 자리다', () => {
    for (const k of [0, 5, 27, 28, 120]) {
      const at = (k + 0.5) * PITCH - START;
      expect(wallBoardFromStart(k, START, L, PITCH)).toBeCloseTo(at, 6);
      expect(wallBoardFromStart(-(k + 1), START, L, PITCH)).toBeCloseTo(at, 6);
    }
  });

  it('한 바퀴를 넘어 이어진다: 결승선 바로 앞 판은 출발선 뒤(음수), 반 바퀴 너머는 ±L/2 안', () => {
    const last = Math.floor((L - 1) / PITCH);
    expect(wallBoardFromStart(last, 0, L, PITCH)).toBeLessThan(0);
    expect(wallBoardFromStart(last, 0, L, PITCH)).toBeGreaterThan(-PITCH);
    for (let k = 0; k * PITCH < L; k += 7) {
      const d = wallBoardFromStart(k, START, L, PITCH);
      expect(d).toBeGreaterThanOrEqual(-L / 2);
      expect(d).toBeLessThan(L / 2);
    }
  });

  it('메뉴 배경 구간 안팎: 관중석 판과 같은 경계(MENU_BACKDROP)', () => {
    expect(inMenuBackdrop(0)).toBe(true);
    expect(inMenuBackdrop(-38)).toBe(true);
    expect(inMenuBackdrop(MENU_BACKDROP.from)).toBe(false);
    expect(inMenuBackdrop(MENU_BACKDROP.to)).toBe(false);
    expect(inMenuBackdrop(500)).toBe(false);
    // 출발선 둘레 판들은 구간 안, 멀리 있는 판은 밖.
    const k0 = Math.floor(START / PITCH);
    expect(inMenuBackdrop(wallBoardFromStart(k0, START, L, PITCH))).toBe(true);
    expect(inMenuBackdrop(wallBoardFromStart(k0 - 5, START, L, PITCH))).toBe(true);
    expect(inMenuBackdrop(wallBoardFromStart(k0 + 40, START, L, PITCH))).toBe(false);
  });
});

describe('메뉴 배경 구간 방호벽 판의 대체 칸', () => {
  const HOUSE_I = SPONSORS.findIndex((s) => s.house);
  const cells = wallBackdropCells(SPONSORS.length, HOUSE_I);
  const standSwap = standBoardSponsor(HOUSE_I, 0, SPONSORS.length, HOUSE_I);

  it('자사 칸과 관중석 대체 칸(바로 위 판과 같은 상표가 겹쳐 읽힌다)은 쓰지 않는다', () => {
    expect(cells).not.toContain(HOUSE_I);
    expect(cells).not.toContain(standSwap);
    expect(cells).toHaveLength(SPONSORS.length - 2);
  });

  it('판마다 돌아가며 고르고(왼쪽·오른쪽 벽 판 번호 모두), 이웃한 두 판은 다른 상표다', () => {
    for (let b = -40; b < 40; b++) {
      expect(cells).toContain(wallBackdropCell(b, cells));
      expect(wallBackdropCell(b, cells)).not.toBe(wallBackdropCell(b + 1, cells));
    }
  });
});
