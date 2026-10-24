import { describe, expect, it } from 'vitest';
import { AutoExposure, adaptEv, meterGrid, targetEv, type AutoExposureSettings } from './autoExposure';

const S: AutoExposureSettings = { refLog2: -2, strength: 0.75, minEv: -1, maxEv: 1.5, tauUp: 0.55, tauDown: 0.3 };

describe('targetEv: 측광값 → 목표 노출 보정(스톱)', () => {
  it('기준 밝기면 보정 0', () => {
    expect(targetEv(S.refLog2, S)).toBeCloseTo(0, 9);
  });

  it('1스톱 어두우면 strength만큼 올리고, 1스톱 밝으면 내린다', () => {
    expect(targetEv(S.refLog2 - 1, S)).toBeCloseTo(0.75, 9);
    expect(targetEv(S.refLog2 + 1, S)).toBeCloseTo(-0.75, 9);
  });

  it('시간대별 최소·최대로 묶는다', () => {
    expect(targetEv(S.refLog2 - 10, S)).toBe(S.maxEv);
    expect(targetEv(S.refLog2 + 10, S)).toBe(S.minEv);
  });
});

describe('adaptEv: 프레임률과 무관한 지수 적응', () => {
  it('시간 상수만큼 지나면 차이의 63.2%를 따라간다', () => {
    const up = adaptEv(0, 1, S.tauUp, S);
    expect(up).toBeCloseTo(1 - Math.exp(-1), 6);
    const down = adaptEv(1, 0, S.tauDown, S);
    expect(down).toBeCloseTo(Math.exp(-1), 6);
  });

  it('30fps 한 번 = 60fps 두 번 = 240fps 여덟 번', () => {
    const one = adaptEv(0, 1.2, 1 / 30, S);
    let two = 0;
    for (let i = 0; i < 2; i++) two = adaptEv(two, 1.2, 1 / 60, S);
    let eight = 0;
    for (let i = 0; i < 8; i++) eight = adaptEv(eight, 1.2, 1 / 240, S);
    expect(two).toBeCloseTo(one, 9);
    expect(eight).toBeCloseTo(one, 9);
  });

  it('어두운 곳에 들어갈 때(노출 올림)는 천천히, 밝은 곳으로 나올 때(노출 내림)는 빨리', () => {
    const dt = 0.25;
    const opening = adaptEv(0, 1, dt, S); // 0 → 1
    const closing = 1 - adaptEv(1, 0, dt, S); // 1 → 0
    expect(closing).toBeGreaterThan(opening);
  });

  it('0.5~1.5초 안에 90% 이상 적응한다', () => {
    const t90 = (tau: number): number => tau * Math.log(10);
    expect(t90(S.tauUp)).toBeGreaterThanOrEqual(0.5);
    expect(t90(S.tauUp)).toBeLessThanOrEqual(1.5);
    expect(t90(S.tauDown)).toBeGreaterThanOrEqual(0.5);
    expect(t90(S.tauDown)).toBeLessThanOrEqual(1.5);
  });

  it('dt가 0·음수·NaN이면 그대로', () => {
    expect(adaptEv(0.3, 1, 0, S)).toBe(0.3);
    expect(adaptEv(0.3, 1, -1, S)).toBe(0.3);
    expect(adaptEv(0.3, 1, Number.NaN, S)).toBe(0.3);
  });

  it('목표를 넘어서지 않는다(큰 dt에도 진동 없음)', () => {
    expect(adaptEv(0, 1, 100, S)).toBeLessThanOrEqual(1);
    expect(adaptEv(0, 1, 100, S)).toBeCloseTo(1, 6);
  });
});

describe('AutoExposure', () => {
  it('측정 전에는 기본 노출, 첫 측정에서 바로 목표로 맞춘다(시작·조건 변경 때 번쩍임 없음)', () => {
    const ae = new AutoExposure();
    ae.configure(1.3, S);
    expect(ae.update(1 / 60, undefined)).toBeCloseTo(1.3, 9);
    const e = ae.update(1 / 60, S.refLog2 - 1);
    expect(e).toBeCloseTo(1.3 * 2 ** 0.75, 6);
  });

  it('첫 측정 뒤로는 서서히 따라간다', () => {
    const ae = new AutoExposure();
    ae.configure(1, S);
    ae.update(1 / 60, S.refLog2);
    const e = ae.update(1 / 60, S.refLog2 - 2);
    expect(e).toBeGreaterThan(1);
    expect(e).toBeLessThan(2 ** 0.2);
  });

  it('고가도로 밑(2스톱 어두움)에 들어가면 1.5초 안에 거의 다 밝아지고, 나오면 순간 밝았다가 1초 안에 돌아온다', () => {
    const ae = new AutoExposure();
    ae.configure(1, S);
    ae.update(1 / 60, S.refLog2);
    for (let t = 0; t < 1.5; t += 1 / 60) ae.update(1 / 60, S.refLog2 - 2);
    expect(ae.ev).toBeGreaterThan(0.9 * S.maxEv);
    // 나오는 순간: 장면은 기준 밝기인데 노출은 아직 높다(눈부심).
    const glare = ae.exposure;
    expect(glare).toBeGreaterThan(2 ** 1.3);
    for (let t = 0; t < 1; t += 1 / 60) ae.update(1 / 60, S.refLog2);
    expect(Math.abs(ae.ev)).toBeLessThan(0.1 * S.maxEv);
  });

  it('깜빡임 없음: 측광값이 프레임마다 ±0.5스톱씩 흔들려도(격자 앨리어싱) 노출은 프레임당 0.03스톱 미만으로만 움직인다', () => {
    const ae = new AutoExposure();
    ae.configure(1, S);
    ae.update(1 / 60, S.refLog2);
    let maxStep = 0;
    let prev = ae.ev;
    for (let i = 0; i < 240; i++) {
      ae.update(1 / 60, S.refLog2 + (i % 2 === 0 ? 0.5 : -0.5));
      maxStep = Math.max(maxStep, Math.abs(ae.ev - prev));
      prev = ae.ev;
    }
    expect(maxStep).toBeLessThan(0.03);
  });

  it('짧은 번쩍임(2프레임, 측광 +3스톱)은 노출을 잠깐 조금(0.12스톱 미만) 내렸다가 1초 안에 돌아온다', () => {
    const ae = new AutoExposure();
    ae.configure(1, S);
    ae.update(1 / 60, S.refLog2);
    let maxDev = 0;
    for (let i = 0; i < 72; i++) {
      ae.update(1 / 60, i === 10 || i === 11 ? S.refLog2 + 3 : S.refLog2);
      maxDev = Math.max(maxDev, Math.abs(ae.ev));
    }
    expect(maxDev).toBeLessThan(0.12);
    expect(Math.abs(ae.ev)).toBeLessThan(0.02);
  });

  it('붙잡기(번개 등)를 켜면 노출을 바꾸지 않는다', () => {
    const ae = new AutoExposure();
    ae.configure(1, S);
    ae.update(1 / 60, S.refLog2);
    ae.hold = true;
    for (let i = 0; i < 30; i++) ae.update(1 / 60, S.refLog2 + 4);
    expect(ae.ev).toBe(0);
    ae.hold = false;
    ae.update(1 / 60, S.refLog2 + 4);
    expect(ae.ev).toBeLessThan(0);
  });

  it('잘못된 측정값(NaN·무한)은 무시한다', () => {
    const ae = new AutoExposure();
    ae.configure(1, S);
    ae.update(1 / 60, S.refLog2 - 1);
    const before = ae.ev;
    ae.update(1 / 60, Number.NaN);
    ae.update(1 / 60, Number.NEGATIVE_INFINITY);
    expect(ae.ev).toBe(before);
  });

  it('다시 configure하면 다음 측정에서 새 목표로 바로 맞춘다', () => {
    const ae = new AutoExposure();
    ae.configure(1, S);
    ae.update(1 / 60, S.refLog2 - 2);
    ae.configure(2, { ...S, refLog2: 0 });
    expect(ae.exposure).toBeCloseTo(2, 9);
    ae.update(1 / 60, 0);
    expect(ae.exposure).toBeCloseTo(2, 9);
  });

  it('보정은 시간대 한계를 넘지 않는다', () => {
    const ae = new AutoExposure();
    ae.configure(1, S);
    for (let i = 0; i < 600; i++) ae.update(1 / 60, S.refLog2 - 20);
    expect(ae.ev).toBeLessThanOrEqual(S.maxEv + 1e-9);
    for (let i = 0; i < 600; i++) ae.update(1 / 60, S.refLog2 + 20);
    expect(ae.ev).toBeGreaterThanOrEqual(S.minEv - 1e-9);
  });
});

describe('meterGrid: 측광 격자(칸 평균 log2 휘도, 아래 행부터) → 가운데 가중·블록 σ 클리핑 평균(GPU와 같은 계산)', () => {
  const W = 64;
  const H = 32;
  function grid(f: (u: number, v: number) => number): Float32Array {
    const d = new Float32Array(W * H * 4);
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) d[(y * W + x) * 4] = f((x + 0.5) / W, (y + 0.5) / H);
    return d;
  }

  it('고른 밝기면 그 값', () => {
    expect(meterGrid(grid(() => -3.25), W, H)).toBeCloseTo(-3.25, 6);
  });

  it('가운데를 더 무겁게 본다', () => {
    const centerBright = grid((u, v) => (Math.abs(u - 0.5) < 0.25 && Math.abs(v - 0.45) < 0.25 ? 2 : 0));
    const plain = 0.5 * 0.5 * 2; // 넓이 비율 평균
    expect(meterGrid(centerBright, W, H)!).toBeGreaterThan(plain + 0.2);
  });

  it('위(하늘 쪽) 띠보다 아래(노면 쪽) 띠를 더 무겁게 본다', () => {
    const skyBright = grid((_, v) => (v > 0.75 ? 3 : 0));
    const roadBright = grid((_, v) => (v < 0.25 ? 3 : 0));
    expect(meterGrid(roadBright, W, H)!).toBeGreaterThan(meterGrid(skyBright, W, H)!);
  });

  it('작은 극단값(화면 가운데 해 반사 18칸, +14스톱)도 측광값을 0.2스톱 넘게 흔들지 않는다', () => {
    const base = grid(() => -2);
    const spikes = grid((u, v) => (Math.abs(u - 0.5) < 0.04 && Math.abs(v - 0.45) < 0.04 ? 12 : -2));
    expect(Math.abs(meterGrid(spikes, W, H)! - meterGrid(base, W, H)!)).toBeLessThan(0.2);
  });

  it('구석의 극단값(가장자리 블록)은 거의 빠진다', () => {
    const base = grid(() => -2);
    const corner = grid((u, v) => (u > 0.875 && v > 0.75 ? 10 : -2));
    expect(Math.abs(meterGrid(corner, W, H)! - meterGrid(base, W, H)!)).toBeLessThan(0.05);
  });

  it('NaN·무한 칸은 빼고, 쓸 칸이 없으면 undefined', () => {
    const mixed = grid((u) => (u < 0.5 ? Number.NaN : -1));
    expect(meterGrid(mixed, W, H)).toBeCloseTo(-1, 6);
    expect(meterGrid(grid(() => Number.NaN), W, H)).toBeUndefined();
    expect(meterGrid(new Float32Array(0), 0, 0)).toBeUndefined();
  });

  it('격자 크기가 블록(8×4)으로 나누어떨어져야 한다', () => {
    expect(() => meterGrid(new Float32Array(10 * 6 * 4), 10, 6)).toThrow();
  });
});
