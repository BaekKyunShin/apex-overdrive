import { describe, expect, it } from 'vitest';
import { SIM_STEP } from '../sim/step';
import { CHALLENGE_SHOW, FIRST_RUN_NOTE, STOCK_PAINT, challengeCountdown, challengeSetupOf, ghostTimeMs, nearPlayerFade, sameChallengeSetup } from './challengeMode';

const STEP_MS = SIM_STEP * 1000;

describe('기록 도전 한 판의 조건', () => {
  const base = { carId: 'mazda-rx7', paint: 0x2366c4, trackId: 'coast', timeOfDay: 'day', weather: 'clear', assists: 1 } as const;

  it('고른 값 그대로(기본 색이면 paint는 STOCK_PAINT — 기록에는 숫자만 남는다)', () => {
    expect(challengeSetupOf(base)).toEqual(base);
    expect(challengeSetupOf({ ...base, paint: undefined })).toEqual({ ...base, paint: STOCK_PAINT });
    expect(Number.isFinite(STOCK_PAINT)).toBe(true);
    // 진짜 색(0x000000~0xffffff)과 겹치지 않는다.
    expect(STOCK_PAINT < 0 || STOCK_PAINT > 0xffffff).toBe(true);
  });

  it('같은 조건인지(세션을 다시 쓸지): 칸 하나라도 다르면 다르다', () => {
    const a = challengeSetupOf(base);
    expect(sameChallengeSetup(a, { ...a })).toBe(true);
    for (const k of Object.keys(a) as (keyof typeof a)[]) {
      const b = { ...a, [k]: k === 'assists' ? 2 : k === 'paint' ? 1 : 'other' };
      expect(sameChallengeSetup(a, b), k).toBe(false);
    }
  });
});

describe('기록 도전 신호등', () => {
  it('처음 판은 4초, 다시 시작은 2초(무작위 대기는 세션이 따로 더한다)', () => {
    expect(challengeCountdown(false)).toBe(4);
    expect(challengeCountdown(true)).toBe(2);
  });

  it('연출: 시네마틱·결승 연출 없음', () => {
    expect(CHALLENGE_SHOW).toEqual({ intro: false, finish: false });
  });

  it('첫 판 타워 메모는 설계 2-3 문구', () => {
    expect(FIRST_RUN_NOTE).toBe('첫 기록 — 비교할 기록 없음');
  });
});

describe('반투명한 차를 놓을 시각', () => {
  // 화면의 내 차는 마지막 두 틱 사이(prev → 지금)를 alpha로 보간해 그린다: (ticks − 1 + alpha) 틱 시각.
  // 움직임 기록 motion[k]는 4k틱이 끝난 자세라, 같은 시각을 읽어야 같은 주행이 정확히 겹친다.
  it('보간된 내 차와 같은 시각: (ticks − 1 + alpha) × 틱', () => {
    expect(ghostTimeMs(120, 0)).toBeCloseTo(119 * STEP_MS, 9);
    expect(ghostTimeMs(120, 0.5)).toBeCloseTo(119.5 * STEP_MS, 9);
    expect(ghostTimeMs(1, 1)).toBeCloseTo(STEP_MS, 9);
  });

  it('출발 전(0틱)·첫 틱 앞은 0초 자세', () => {
    expect(ghostTimeMs(0, 0)).toBe(0);
    expect(ghostTimeMs(0, 0.7)).toBe(0);
    expect(ghostTimeMs(1, 0)).toBe(0);
  });
});

describe('내 차와 겹치면 흐려진다', () => {
  // 출발 그리드에서는 반투명한 차가 내 차와 똑같은 자리에 서고, 같은 줄을 달리면 겹친다: 그대로 그리면 흰 껍데기가 내 차를 덮고 면이 지글거린다.
  it('1.5m 안은 0, 4.5m(차 한 대 길이) 밖은 1, 그 사이는 고르게 는다', () => {
    expect(nearPlayerFade(0)).toBe(0);
    expect(nearPlayerFade(1.5)).toBe(0);
    expect(nearPlayerFade(4.5)).toBe(1);
    expect(nearPlayerFade(40)).toBe(1);
    let prev = 0;
    for (let d = 1.5; d <= 4.5; d += 0.25) {
      const f = nearPlayerFade(d);
      expect(f).toBeGreaterThanOrEqual(prev);
      prev = f;
    }
    expect(nearPlayerFade(3)).toBeCloseTo(0.5, 5);
  });

  it('거리를 모르면(NaN) 숨긴다', () => {
    expect(nearPlayerFade(Number.NaN)).toBe(0);
  });
});
