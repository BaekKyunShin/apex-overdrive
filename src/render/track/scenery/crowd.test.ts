import { describe, expect, it } from 'vitest';
import {
  CROWD_ATLAS,
  CROWD_LOD,
  CROWD_POSE,
  buildCrowd,
  crowdFar,
  crowdHypeTarget,
  crowdInstances,
  crowdFlagBearers,
  crowdPose,
  crowdView,
  stepCrowdHype,
  type CrowdInstance,
} from './crowd';

/** 줄 10개 × 40석(관중석 한 블록처럼 줄 → 자리 순서). */
const spots = Array.from({ length: 400 }, (_, i) => ({ x: (i % 40) * 0.55, y: 2 + Math.floor(i / 40) * 0.44, z: 3 + Math.floor(i / 40) * 0.85, yaw: Math.PI }));

describe('crowdInstances(자리마다 사람·좌우 뒤집기·윗옷 색·키·행동 난수)', () => {
  const list = crowdInstances(spots, CROWD_ATLAS, 7);

  it('자리마다 하나, 같은 시드면 같은 결과, 다른 시드면 다른 배정', () => {
    expect(list).toHaveLength(spots.length);
    expect(crowdInstances(spots, CROWD_ATLAS, 7)).toEqual(list);
    const other = crowdInstances(spots, CROWD_ATLAS, 8);
    expect(other.filter((c, i) => c.person !== list[i]!.person).length).toBeGreaterThan(spots.length / 2);
  });

  it('사람 번호는 아틀라스 안이고, 모든 사람이 골고루(각 6% 이상) 나온다', () => {
    const n = CROWD_ATLAS.people.length;
    const count = new Array<number>(n).fill(0);
    for (const c of list) {
      expect(Number.isInteger(c.person)).toBe(true);
      expect(c.person).toBeGreaterThanOrEqual(0);
      expect(c.person).toBeLessThan(n);
      count[c.person]!++;
    }
    for (const k of count) expect(k / list.length).toBeGreaterThan(0.06);
  });

  it('목록에서 바로 이웃한(옆자리) 두 사람은 같은 스캔이 아니다(두 칸 앞까지)', () => {
    for (let i = 1; i < list.length; i++) {
      expect(list[i]!.person, `자리 ${i}`).not.toBe(list[i - 1]!.person);
      if (i > 1) expect(list[i]!.person, `자리 ${i}`).not.toBe(list[i - 2]!.person);
    }
  });

  it('절반쯤은 좌우를 뒤집어 같은 스캔도 다른 사람처럼 보인다', () => {
    const m = list.filter((c) => c.mirror).length / list.length;
    expect(m).toBeGreaterThan(0.35);
    expect(m).toBeLessThan(0.65);
  });

  it('윗옷 색: 40% 안팎은 원래 옷, 나머지는 팔레트 색(선형 0~1, 여러 가지)', () => {
    const tinted = list.filter((c) => c.tint !== null);
    expect(tinted.length / list.length).toBeGreaterThan(0.45);
    expect(tinted.length / list.length).toBeLessThan(0.75);
    const kinds = new Set(tinted.map((c) => c.tint!.join(',')));
    expect(kinds.size).toBeGreaterThanOrEqual(8);
    for (const c of tinted) for (const v of c.tint!) expect(v >= 0 && v <= 1).toBe(true);
  });

  it('위치·방향은 자리 그대로, 키 배율은 0.94~1.06', () => {
    list.forEach((c, i) => {
      expect([c.x, c.y, c.z, c.yaw]).toEqual([spots[i]!.x, spots[i]!.y, spots[i]!.z, spots[i]!.yaw]);
      expect(c.scale).toBeGreaterThanOrEqual(0.94);
      expect(c.scale).toBeLessThanOrEqual(1.06);
    });
  });

  it('행동 난수 넷(일어설 문턱·박수 문턱·위상·박자)은 0~1', () => {
    for (const c of list) {
      expect(c.r).toHaveLength(4);
      for (const v of c.r) expect(v >= 0 && v < 1).toBe(true);
    }
  });
});

describe('crowdView(사람 정면 기준 카메라 방위 → 구운 시점 둘과 섞는 비율)', () => {
  const views = CROWD_ATLAS.views;

  it('구운 시점과 같으면 그 시점(섞기 0)', () => {
    const k = views.indexOf(0);
    expect(crowdView(0, views)).toEqual({ k0: k, k1: k + 1, t: 0 });
  });

  it('두 시점 사이는 거리 비율로 섞는다', () => {
    const v = crowdView((views[2]! + views[3]!) / 2, views);
    expect(v.k0).toBe(2);
    expect(v.k1).toBe(3);
    expect(v.t).toBeCloseTo(0.5, 6);
  });

  it('구운 범위 밖(옆·뒤)은 끝 시점으로 고정', () => {
    expect(crowdView(150, views)).toEqual({ k0: views.length - 1, k1: views.length - 1, t: 0 });
    expect(crowdView(-120, views)).toEqual({ k0: 0, k1: 1, t: 0 });
  });
});

describe('crowdPose(흥분도 → 이번 프레임 자세)', () => {
  const crowd: CrowdInstance[] = crowdInstances(spots, CROWD_ATLAS, 3);
  const seated = (p: number) => p === CROWD_POSE.sit || p === CROWD_POSE.clapA || p === CROWD_POSE.clapB;
  /** 여러 시각에 걸친 비율(사람 × 시각). */
  const share = (hype: number, test: (s: ReturnType<typeof crowdPose>) => boolean) => {
    let n = 0;
    let k = 0;
    for (let t = 0; t < 60; t += 7.3) {
      for (const c of crowd) {
        if (test(crowdPose(hype, t, c.r))) k++;
        n++;
      }
    }
    return k / n;
  };

  it('경기 중(조용함)에는 거의 모두 앉아 있다(선 사람 6% 이하)', () => {
    expect(share(crowdHypeTarget('race', 0), (s) => !seated(s.to))).toBeLessThan(0.06);
  });

  it('결승 때는 대부분(80% 이상) 일어서고, 선 사람 대부분이 환호한다', () => {
    expect(share(1, (s) => !seated(s.to))).toBeGreaterThan(0.8);
    const cheer = share(1, (s) => s.to === CROWD_POSE.cheerA || s.to === CROWD_POSE.cheerB);
    expect(cheer / share(1, (s) => !seated(s.to))).toBeGreaterThan(0.7);
  });

  it('흥분도가 오를수록 박수 치는 사람이 늘어난다', () => {
    const clap = (h: number) => share(h, (s) => s.to === CROWD_POSE.clapA || s.to === CROWD_POSE.clapB);
    expect(clap(0.45)).toBeGreaterThan(clap(0.15) + 0.1);
  });

  it('박수·환호는 시간이 가면 두 프레임을 번갈아 보인다', () => {
    const c = crowd.find((x) => {
      const s = crowdPose(1, 0, x.r);
      return s.t === 0 && (s.to === CROWD_POSE.cheerA || s.to === CROWD_POSE.cheerB);
    })!;
    const seen = new Set<number>();
    for (let t = 0; t < 2; t += 0.05) seen.add(crowdPose(1, t, c.r).to);
    expect(seen.has(CROWD_POSE.cheerA) && seen.has(CROWD_POSE.cheerB)).toBe(true);
  });

  it('두 자세를 섞는 건 앉음 → 일어섬 사이뿐(from 앉음, to 섬, 0 < t < 1)', () => {
    let mixing = 0;
    for (let h = 0; h <= 1; h += 0.01) {
      for (const c of crowd.slice(0, 80)) {
        const s = crowdPose(h, 3.3, c.r);
        expect(s.t).toBeGreaterThanOrEqual(0);
        expect(s.t).toBeLessThanOrEqual(1);
        if (s.t > 0 && s.t < 1) {
          mixing++;
          expect(seated(s.from)).toBe(true);
          expect(seated(s.to)).toBe(false);
        } else {
          expect(s.from).toBe(s.to);
        }
      }
    }
    expect(mixing).toBeGreaterThan(0);
  });

  it('제자리 뛰기(bob)는 환호하는 사람만, 0~6cm', () => {
    for (let t = 0; t < 3; t += 0.11) {
      for (const c of crowd.slice(0, 60)) {
        const s = crowdPose(1, t, c.r);
        expect(s.bob).toBeGreaterThanOrEqual(0);
        expect(s.bob).toBeLessThanOrEqual(0.06);
        if (s.to !== CROWD_POSE.cheerA && s.to !== CROWD_POSE.cheerB) expect(s.bob).toBe(0);
        if (!seated(s.to) || s.t > 0) continue;
        expect(crowdPose(0.1, t, c.r).bob).toBe(0);
      }
    }
  });
});

describe('crowdHypeTarget·stepCrowdHype(연출 단계 → 관중 흥분도)', () => {
  it('경기 중 < 시네마틱·출발 대기 < 결과표 < 결승', () => {
    const race = crowdHypeTarget('race', 0);
    expect(race).toBeLessThan(crowdHypeTarget('intro', 0));
    expect(crowdHypeTarget('intro', 0)).toBeLessThan(crowdHypeTarget('results', 0));
    expect(crowdHypeTarget('results', 0)).toBeLessThan(crowdHypeTarget('finish', 0));
    expect(crowdHypeTarget('finish', 0)).toBeLessThanOrEqual(1);
  });

  it('출발 신호등이 켜질수록 대기 중 흥분도가 오른다', () => {
    expect(crowdHypeTarget('grid', 5)).toBeGreaterThan(crowdHypeTarget('grid', 0));
  });

  it('목표로 부드럽게 따라간다: 오를 때는 1초 남짓, 내릴 때는 더 천천히', () => {
    let h = 0.2;
    for (let i = 0; i < 6; i++) h = stepCrowdHype(h, 1, 1 / 60);
    expect(h).toBeGreaterThan(0.2);
    expect(h).toBeLessThan(0.3);
    for (let i = 0; i < 120; i++) h = stepCrowdHype(h, 1, 1 / 60);
    expect(h).toBeGreaterThan(0.95);
    const down = stepCrowdHype(1, 0.2, 1);
    expect(down).toBeGreaterThan(0.6);
    expect(stepCrowdHype(0.5, 0.5, 1)).toBe(0.5);
  });
});

describe('crowdFar(거리별 비용)', () => {
  it('가까우면 시점·자세를 섞어 그리고, 멀면 가장 가까운 프레임 하나만 읽는다', () => {
    expect(crowdFar(10)).toBe(false);
    expect(crowdFar(CROWD_LOD.far - 1)).toBe(false);
    expect(crowdFar(CROWD_LOD.far + 1)).toBe(true);
  });
});

describe('crowdFlagBearers(깃발 든 관중)', () => {
  const big = Array.from({ length: 3000 }, (_, i) => ({ x: (i % 60) * 0.55, y: 2 + Math.floor(i / 60) * 0.44, z: 3, yaw: 0 }));
  const list = crowdInstances(big, CROWD_ATLAS, 7);
  const flags = crowdFlagBearers(list, 7);

  it('관중의 1.5~4%, 같은 시드면 같은 결과', () => {
    expect(flags.length / list.length).toBeGreaterThan(0.015);
    expect(flags.length / list.length).toBeLessThan(0.04);
    expect(crowdFlagBearers(list, 7)).toEqual(flags);
  });

  it('일찍 일어나는(흥분하면 먼저 서는) 사람만 깃발을 든다', () => {
    for (const f of flags) expect(list[f.index]!.r[0]).toBeLessThan(0.3);
  });

  it('깃발끼리 붙어 있지 않다(목록에서 4칸 이상 떨어짐)', () => {
    for (let k = 1; k < flags.length; k++) expect(flags[k]!.index - flags[k - 1]!.index).toBeGreaterThanOrEqual(4);
  });

  it('무늬: 세 줄(가로·세로) 색 셋(선형 0~1), 드는 손은 왼쪽·오른쪽', () => {
    const kinds = new Set<string>();
    for (const f of flags) {
      expect(f.colors).toHaveLength(3);
      for (const c of f.colors) for (const v of c) expect(v >= 0 && v <= 1).toBe(true);
      expect([0, 1]).toContain(f.pattern);
      expect([-1, 1]).toContain(f.side);
      kinds.add(f.colors.flat().join(','));
    }
    expect(kinds.size).toBeGreaterThanOrEqual(6);
  });
});

describe('buildCrowd(인스턴싱 판)', () => {
  const crowd = buildCrowd(spots, 7);

  it('사람마다 판 하나(삼각형 2개), 자리 수만큼 인스턴스, 같은 시드면 같은 속성', () => {
    expect(crowd.mesh.geometry.index!.count / 3).toBe(2);
    expect(crowd.mesh.count).toBe(spots.length);
    const again = buildCrowd(spots, 7);
    for (const name of ['aCrowd', 'aCrowdR', 'aTint']) {
      expect(Array.from(again.mesh.geometry.getAttribute(name).array)).toEqual(Array.from(crowd.mesh.geometry.getAttribute(name).array));
    }
  });

  it('그림자는 받기만, 아틀라스가 오기 전에는 숨긴다', () => {
    expect(crowd.mesh.castShadow).toBe(false);
    expect(crowd.mesh.receiveShadow).toBe(true);
    expect(crowd.mesh.visible).toBe(false);
    expect(crowd.mesh.name).toBe('venue:crowd');
  });

  it('깃발: 인스턴싱 한 번(그림자 없음), 깃발 하나에 삼각형 100개 이하', () => {
    const many = buildCrowd(Array.from({ length: 2000 }, (_, i) => ({ x: (i % 50) * 0.55, y: 2, z: 3 + Math.floor(i / 50) * 0.85, yaw: 0 })), 7);
    const f = many.flags!;
    expect(f.name).toBe('venue:flags');
    expect(f.castShadow).toBe(false);
    expect(f.count).toBeGreaterThan(20);
    expect(f.geometry.index!.count / 3).toBeLessThanOrEqual(100);
  });
});
