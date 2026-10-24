import { describe, expect, it } from 'vitest';
import { ExhaustEvents, type ExhaustInput } from './exhaustVoice';

const DT = 1 / 60;
const REDLINE = 9000;

function input(over: Partial<ExhaustInput> = {}): ExhaustInput {
  return { rpm: 8500, throttle: 1, gear: 4, redline: REDLINE, electric: false, limiter: false, ...over };
}

/** seconds 동안 같은 입력을 넣으며 팝 세기를 모은다(시각과 함께). */
function run(e: ExhaustEvents, seconds: number, s: ExhaustInput, t0 = 0): { t: number; v: number }[] {
  const out: { t: number; v: number }[] = [];
  let t = t0;
  for (let k = 0; k < Math.round(seconds / DT); k++) {
    t += DT;
    for (const v of e.update(DT, s).pops) out.push({ t, v });
  }
  return out;
}

describe('ExhaustEvents: 오버런 팡팡·크래클', () => {
  it('가속 중에는 터지지 않는다', () => {
    const e = new ExhaustEvents(1);
    expect(run(e, 3, input())).toEqual([]);
  });

  it('높은 rpm에서 가속을 떼면 잠깐 동안 팡팡 터지고, 처음이 더 촘촘하고 세며 곧 멈춘다', () => {
    const e = new ExhaustEvents(3);
    run(e, 1, input());
    const pops = run(e, 3, input({ throttle: 0, rpm: 8200 }));
    expect(pops.length).toBeGreaterThan(6);
    for (const p of pops) {
      expect(p.v).toBeGreaterThan(0);
      expect(p.v).toBeLessThanOrEqual(1);
    }
    const early = pops.filter((p) => p.t < 0.6);
    const late = pops.filter((p) => p.t >= 0.6);
    expect(early.length).toBeGreaterThan(late.length);
    const mean = (a: { v: number }[]): number => a.reduce((s, p) => s + p.v, 0) / Math.max(1, a.length);
    expect(mean(early)).toBeGreaterThan(mean(late));
    expect(pops.every((p) => p.t < 1.6)).toBe(true);
  });

  it('낮은 rpm에서 떼면 터지지 않는다', () => {
    const e = new ExhaustEvents(1);
    run(e, 1, input({ rpm: 4000 }));
    expect(run(e, 2, input({ throttle: 0, rpm: 4000 }))).toEqual([]);
  });

  it('가속을 뗀 순간을 한 번 알린다(터보 블로오프용, rpm이 높을수록 세게)', () => {
    const e = new ExhaustEvents(1);
    run(e, 1, input({ rpm: 7000 }));
    const lifts: number[] = [];
    for (let k = 0; k < 60; k++) lifts.push(e.update(DT, input({ throttle: 0, rpm: 7000 })).liftOff);
    expect(lifts.filter((v) => v > 0)).toHaveLength(1);
    const low = new ExhaustEvents(1);
    run(low, 1, input({ rpm: 3000 }));
    expect(low.update(DT, input({ throttle: 0, rpm: 3000 })).liftOff).toBe(0);
  });

  it('다시 가속하면 바로 멈춘다', () => {
    const e = new ExhaustEvents(5);
    run(e, 1, input());
    run(e, 0.15, input({ throttle: 0 }));
    expect(run(e, 2, input({ throttle: 1 }))).toEqual([]);
  });

  it('전기차는 팡팡도 변속 소리도 없다', () => {
    const e = new ExhaustEvents(1);
    run(e, 1, input({ electric: true }));
    expect(run(e, 2, input({ electric: true, throttle: 0 }))).toEqual([]);
    expect(e.update(DT, input({ electric: true, gear: 5 })).upshift).toBe(0);
  });

  it('같은 시드면 같은 순서로 터진다(되풀이 가능)', () => {
    const a = new ExhaustEvents(9);
    const b = new ExhaustEvents(9);
    run(a, 1, input());
    run(b, 1, input());
    expect(run(a, 2, input({ throttle: 0 }))).toEqual(run(b, 2, input({ throttle: 0 })));
  });
});

describe('ExhaustEvents: 변속·리미터', () => {
  it('올려 변속한 순간 한 번, 그때 rpm 비율을 알린다', () => {
    const e = new ExhaustEvents(1);
    e.update(DT, input({ gear: 3, rpm: 8800 }));
    expect(e.update(DT, input({ gear: 4, rpm: 8800 })).upshift).toBeCloseTo(8800 / REDLINE, 5);
    expect(e.update(DT, input({ gear: 4, rpm: 6500 })).upshift).toBe(0);
  });

  it('가속을 뗀 채 높은 rpm에서 내려 변속하면 부릉 블립과 짧은 크래클', () => {
    const e = new ExhaustEvents(2);
    run(e, 0.5, input({ gear: 5, throttle: 0, rpm: 5000 }));
    const f = e.update(DT, input({ gear: 4, throttle: 0, rpm: 6800 }));
    expect(f.downshift).toBeGreaterThan(0);
    const pops = run(e, 1, input({ gear: 4, throttle: 0, rpm: 6600 }));
    expect(pops.length).toBeGreaterThan(0);
    expect(pops.every((p) => p.t < 0.6)).toBe(true);
    // 가속 중 내려 변속(킥다운)은 블립이 없다.
    const k = new ExhaustEvents(2);
    k.update(DT, input({ gear: 5 }));
    expect(k.update(DT, input({ gear: 4 })).downshift).toBe(0);
  });

  it('리미터 신호가 프레임마다 깜박여도 이어진 것으로 붙잡고, 끊기면 잠깐 뒤 놓는다', () => {
    const e = new ExhaustEvents(1);
    const held: boolean[] = [];
    for (let k = 0; k < 30; k++) held.push(e.update(DT, input({ limiter: k % 3 === 0 })).limiter);
    expect(held.slice(1).every(Boolean)).toBe(true);
    let off = 0;
    for (let k = 0; k < 30 && e.update(DT, input()).limiter; k++) off++;
    expect(off).toBeGreaterThan(3);
    expect(off).toBeLessThan(15);
  });
});
