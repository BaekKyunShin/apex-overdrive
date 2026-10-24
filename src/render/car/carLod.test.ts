import { describe, expect, it } from 'vitest';
import { lodPolicy, selectNear, type LodPolicy } from './carLod';

const P: LodPolicy = { enter: 30, exit: 38, max: 2, margin: 4 };

describe('selectNear(가까운 AI 차만 원본 텍스처 모델로)', () => {
  it('들어오는 거리 안이면 가까운 버전', () => {
    expect(selectNear([12, 80], [false, false], P)).toEqual([true, false]);
  });

  it('들어오는 거리와 나가는 거리 사이에서는 지금 상태를 유지한다(경계에서 깜빡이지 않게)', () => {
    expect(selectNear([34], [false], P)).toEqual([false]);
    expect(selectNear([34], [true], P)).toEqual([true]);
  });

  it('나가는 거리를 넘으면 가벼운 버전으로', () => {
    expect(selectNear([39], [true], P)).toEqual([false]);
  });

  it('최대 대수까지만, 가까운 차부터', () => {
    expect(selectNear([20, 5, 25, 10], [false, false, false, false], P)).toEqual([false, true, false, true]);
  });

  it('이미 가까운 차는 조금 더 가까운 새 차에 자리를 뺏기지 않는다(여유 거리)', () => {
    // 0번·1번이 자리를 차지, 2번이 1번보다 2m 가깝다 → 그대로
    expect(selectNear([10, 20, 18], [true, true, false], P)).toEqual([true, true, false]);
  });

  it('하지만 훨씬 가까운 새 차에는 자리를 내준다', () => {
    expect(selectNear([10, 20, 6], [true, true, false], P)).toEqual([true, false, true]);
  });

  it('최대 0대면 모두 가벼운 버전', () => {
    expect(selectNear([1, 2], [true, true], { ...P, max: 0 })).toEqual([false, false]);
  });

  it('거리가 같으면 앞 번호가 먼저(결과가 흔들리지 않게)', () => {
    expect(selectNear([10, 10, 10], [false, false, false], P)).toEqual([true, true, false]);
  });

  it('지금 상태 배열을 그대로 out으로 넘겨도(제자리 갱신) 히스테리시스가 유지된다', () => {
    const state = [true, false];
    selectNear([34, 34], state, P, state);
    expect(state).toEqual([true, false]);
  });

  it('out 배열을 주면 그 배열에 채워 돌려준다(프레임마다 할당하지 않게)', () => {
    const out: boolean[] = [];
    const r = selectNear([5], [false], P, out);
    expect(r).toBe(out);
    expect(out).toEqual([true]);
  });
});

describe('lodPolicy(품질별)', () => {
  it('높음 3대·중간 2대, 낮음은 원본 모델을 쓰지 않는다', () => {
    expect(lodPolicy('high').max).toBe(3);
    expect(lodPolicy('medium').max).toBe(2);
    expect(lodPolicy('low').max).toBe(0);
  });

  it('나가는 거리가 들어오는 거리보다 멀다(히스테리시스)', () => {
    for (const q of ['high', 'medium'] as const) {
      const p = lodPolicy(q);
      expect(p.exit).toBeGreaterThan(p.enter);
      expect(p.enter).toBeGreaterThanOrEqual(25);
    }
  });
});
