import { createRng } from '../../../core/rng';
import { BUILDING_STYLE, type BuildingSpot } from './cityPlan';

/** 이 높이(m) 이상인 사무·유리 타워만 덩어리를 나눈다. */
export const TOWER_MIN_H = 60;
/** 셋백 뒤에도 남겨야 하는 최소 폭(m). */
const MIN_SIDE = 10;

/**
 * 건물 덩어리: 원래 부지 안에 들어가는 상자 하나(포디움·몸통·셋백·왕관).
 * 좌표·방향·크기 규칙은 BuildingSpot과 같다(로컬 x = 폭 w, 로컬 z = 깊이 d).
 */
export interface MassBlock extends BuildingSpot {
  /** 원래 건물(목록 index). */
  parent: number;
  /** 원래 건물 바닥에서 이 덩어리 바닥까지(m). 0인 덩어리만 1층 상가가 있다. */
  base: number;
  /** 지붕 테두리(파라펫) 높이·두께(m). 지붕 바닥 = 꼭대기 − parapetH. */
  parapetH: number;
  parapetT: number;
  /** 맨 위 덩어리(아니면 위층이 올라앉은 테라스). */
  top: boolean;
  /** 외벽 사진 강제(포디움을 석재로 등). 없으면 양식·시드로 고른다. */
  facade?: string;
}

const PARAPET: Record<number, [number, number]> = {
  [BUILDING_STYLE.glass]: [1.1, 0.3],
  [BUILDING_STYLE.office]: [1.0, 0.35],
  [BUILDING_STYLE.residential]: [1.1, 0.35],
  [BUILDING_STYLE.warehouse]: [0.8, 0.25],
  [BUILDING_STYLE.pit]: [0.9, 0.3],
};

interface Rect {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}

/** 부지 로컬 사각형(원래 건물 축 기준) → 덩어리. */
function blockFrom(p: BuildingSpot, parent: number, r: Rect, base: number, h: number, top: boolean, facade?: string): MassBlock {
  const [ph, pt] = PARAPET[p.style] ?? [1, 0.3];
  const cu = (r.x0 + r.x1) / 2;
  const cv = (r.z0 + r.z1) / 2;
  const s = Math.sin(p.yaw);
  const c = Math.cos(p.yaw);
  const b: MassBlock = {
    ...p,
    x: p.x + c * cu + s * cv,
    z: p.z - s * cu + c * cv,
    y: p.y + base,
    w: r.x1 - r.x0,
    d: r.z1 - r.z0,
    h,
    parent,
    base,
    parapetH: Math.min(ph, h * 0.3),
    parapetT: pt,
    top,
  };
  if (facade) b.facade = facade;
  return b;
}

/** 사각형을 네 변에서 안쪽으로 줄인다(최소 폭을 지키도록 깎는 양을 줄임). */
function shrink(r: Rect, left: number, right: number, back: number, front: number): Rect {
  const fit = (lo: number, hi: number, a: number, b: number): [number, number] => {
    const room = Math.max(0, hi - lo - MIN_SIDE);
    const k = a + b > room ? room / (a + b) : 1;
    return [lo + a * k, hi - b * k];
  };
  const [x0, x1] = fit(r.x0, r.x1, left, right);
  const [z0, z1] = fit(r.z0, r.z1, back, front);
  return { x0, x1, z0, z1 };
}

/** inner가 outer의 네 변 모두에서 min 이상 안쪽인지. */
function insetAll(outer: Rect, inner: Rect, min: number): boolean {
  return inner.x0 - outer.x0 >= min && outer.x1 - inner.x1 >= min && inner.z0 - outer.z0 >= min && outer.z1 - inner.z1 >= min;
}

/**
 * 건물 목록 → 덩어리 목록(시드 고정). 높은 사무·유리 타워는 포디움+타워, 셋백, 왕관으로 나누고,
 * 나머지는 원래 상자 그대로 둔다. 모든 덩어리는 원래 부지·높이 안에 있다.
 */
export function massBlocks(spots: readonly BuildingSpot[]): MassBlock[] {
  const out: MassBlock[] = [];
  spots.forEach((p, i) => {
    const full: Rect = { x0: -p.w / 2, x1: p.w / 2, z0: -p.d / 2, z1: p.d / 2 };
    const tower = p.h >= TOWER_MIN_H && (p.style === BUILDING_STYLE.glass || p.style === BUILDING_STYLE.office);
    if (!tower) {
      out.push(blockFrom(p, i, full, 0, p.h, true));
      return;
    }
    const rng = createRng(Math.floor(p.seed * 4294967296) ^ 0x5bd1e995);
    const fh = p.floorH;
    const floors = Math.max(4, Math.round((p.h - 0.6) / fh));
    const [ph] = PARAPET[p.style] ?? [1, 0.3];
    const kind = rng.next();
    // 덩어리 층수 목록과 각 덩어리 사각형을 정한다(아래 → 위).
    const tiers: { floors: number; rect: Rect; facade?: string }[] = [];
    const inset = () => rng.range(2, 4.5);
    if (kind < 0.3) {
      // 포디움(3~5층, 석재 외벽일 때가 많음) + 안쪽으로 물러난 타워(+ 위쪽 왕관)
      const kp = rng.int(3, 5);
      const podiumFacade = rng.chance(0.6) ? (rng.chance(0.5) ? 'stone' : 'pillar') : undefined;
      tiers.push({ floors: kp, rect: full, facade: podiumFacade });
      const t = shrink(full, rng.range(3, 6), rng.range(3, 6), rng.range(3, 6), rng.range(3, 6));
      if (rng.chance(0.45) && floors - kp > 12) {
        const kc = rng.int(2, 4);
        tiers.push({ floors: floors - kp - kc, rect: t });
        tiers.push({ floors: kc, rect: shrink(t, inset(), inset(), inset(), inset()) });
      } else {
        tiers.push({ floors: floors - kp, rect: t });
      }
    } else if (kind < 0.68) {
      // 셋백: 중간 높이에서 변마다 다르게 물러나고(좁은 변은 난간 폭만), 높으면 한 번 더.
      const k1 = Math.max(3, Math.round(floors * rng.range(0.5, 0.72)));
      tiers.push({ floors: k1, rect: full });
      const sides = [0, 1, 2, 3].map(() => (rng.chance(0.7) ? inset() : rng.range(1.2, 1.8)));
      const r1 = shrink(full, sides[0]!, sides[1]!, sides[2]!, sides[3]!);
      const rest = floors - k1;
      if (rest > 10 && rng.chance(0.5)) {
        const k2 = Math.max(3, Math.round(rest * rng.range(0.55, 0.75)));
        tiers.push({ floors: k2, rect: r1 });
        tiers.push({ floors: rest - k2, rect: shrink(r1, inset(), inset(), inset(), inset()) });
      } else {
        tiers.push({ floors: rest, rect: r1 });
      }
    } else if (kind < 0.88) {
      // 몸통 + 왕관(꼭대기 2~3층이 안쪽으로 물러남)
      const kc = rng.int(2, 3);
      tiers.push({ floors: floors - kc, rect: full });
      tiers.push({ floors: kc, rect: shrink(full, inset(), inset(), inset(), inset()) });
    } else {
      tiers.push({ floors, rect: full });
    }
    // 네 변 모두 충분히 물러나지 않은 위 덩어리는 아래와 합친다(벽이 겹쳐 깜빡이지 않게).
    const merged: typeof tiers = [];
    for (const t of tiers) {
      const last = merged[merged.length - 1];
      if (last && !insetAll(last.rect, t.rect, 0.9)) {
        last.floors += t.floors;
        if (last.facade !== t.facade) delete last.facade;
      } else merged.push({ ...t });
    }
    // 위 덩어리는 아래 덩어리 지붕 바닥(꼭대기 − 파라펫)에서 시작한다.
    let base = 0;
    merged.forEach((t, k) => {
      const last = k === merged.length - 1;
      const h = last ? p.h - base : t.floors * fh + Math.min(ph, (t.floors * fh) * 0.3);
      const b = blockFrom(p, i, t.rect, base, h, last, t.facade);
      out.push(b);
      base += h - b.parapetH;
    });
  });
  return out;
}
