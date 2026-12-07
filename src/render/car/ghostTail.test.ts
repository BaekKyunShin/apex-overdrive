import { describe, expect, it } from 'vitest';
import { tailCoverMask } from './ghostTail';

const NEAR = 0.03;
const FAR = 0.06;

describe('tailCoverMask(미등 덮개 무늬: 덮개 유리 정점이 뒤 램프 속에 얼마나 붙어 있나)', () => {
  it('가장 가까운 램프 점까지 NEAR 안이면 1, FAR 밖이면 0, 사이는 부드럽게 줄어든다', () => {
    const lamps = [0, 0, 0];
    const mid = (NEAR + FAR) / 2;
    const pos = [0, 0, 0, NEAR, 0, 0, 0, mid, 0, 0, 0, FAR, 0, 0, 2 * FAR, 0.5, 0.5, 0.5];
    const m = tailCoverMask(pos, lamps, NEAR, FAR);
    expect(m).toHaveLength(6);
    expect(m[0]).toBe(1);
    expect(m[1]).toBe(1);
    expect(m[2]).toBeCloseTo(0.5, 6);
    expect(m[3]).toBe(0);
    expect(m[4]).toBe(0);
    expect(m[5]).toBe(0);
  });

  it('램프 점이 여럿이면 가장 가까운 것으로 — 격자 칸 경계를 넘어도', () => {
    // 칸 크기(FAR) 경계 양쪽: 0.0599와 0.0601은 다른 칸이지만 거리는 0.0002.
    const lamps = [5, 5, 5, -1, 0.0599, 0];
    const pos = [-1, 0.0601, 0, 5, 5, 5 + FAR * 0.75, -1, -FAR * 3, 0];
    const m = tailCoverMask(pos, lamps, NEAR, FAR);
    expect(m[0]).toBe(1);
    expect(m[1]).toBeCloseTo(0.5, 6);
    expect(m[2]).toBe(0);
  });

  it('램프 점이 없으면 모두 0(덮개 없음)', () => {
    expect([...tailCoverMask([0, 0, 0, 1, 1, 1], [], NEAR, FAR)]).toEqual([0, 0]);
  });

  it('음수 좌표·먼 좌표도 같은 규칙(격자 칸 번호가 음수여도)', () => {
    const lamps = [-3.21, -0.4, -2.2];
    const m = tailCoverMask([-3.2, -0.41, -2.21, 3.21, 0.4, 2.2], lamps, NEAR, FAR);
    expect(m[0]).toBe(1);
    expect(m[1]).toBe(0);
  });

  it('미등이 아닌 램프 점(방향지시등·후진등 자리)이 더 가까운 유리 정점은 덮개가 아니다 — 옆 미등이 FAR 안이어도', () => {
    // RX-7 바깥 둥근 램프: 주황 렌즈(유리)는 제 램프 속(미등 아님) 바로 위, 옆 미등 램프 속은 4cm 옆.
    const lit = [0, 0, 0];
    const off = [0.06, 0, 0];
    const pos = [0.055, 0, 0.005, 0.04, 0, 0.005, 0.01, 0, 0.005];
    const m = tailCoverMask(pos, lit, NEAR, FAR, off);
    expect(m[0], '제 램프 속 위').toBe(0);
    expect(m[1], '미등이 아닌 점이 조금 더 가깝다').toBe(0);
    expect(m[2], '미등 바로 위').toBe(1);
  });

  it('미등이 아닌 램프 점을 빈 목록으로 주면 주지 않은 것과 같다(다른 11종)', () => {
    const lit = [0, 0, 0, 1, 1, 1];
    const pos = [0.01, 0, 0, 0.045, 0, 0, 1, 1, 1.04, 3, 3, 3];
    expect([...tailCoverMask(pos, lit, NEAR, FAR, [])]).toEqual([...tailCoverMask(pos, lit, NEAR, FAR)]);
  });
});
