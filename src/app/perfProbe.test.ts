import { describe, expect, it } from 'vitest';
import { PROBE, PerfProbe, median } from './perfProbe';

const HZ60 = 1000 / 60;

/** 시계를 함께 돌리는 표본기(시각은 넣은 간격을 더해 센다). */
function clocked(period = HZ60) {
  const p = new PerfProbe(period);
  let now = 10_000;
  return {
    p,
    get now() {
      return now;
    },
    tick(interval: number, quiet = true): boolean {
      now += interval;
      return p.tick(interval, now, quiet);
    },
    /** 같은 간격 n프레임. 표본으로 쓴 프레임 수를 돌려준다. */
    run(n: number, quiet = true, interval = 16.7): number {
      let used = 0;
      for (let i = 0; i < n; i++) if (this.tick(interval, quiet)) used++;
      return used;
    },
  };
}

describe('median', () => {
  it('튀는 값에 흔들리지 않는다', () => {
    expect(median([5, 5, 5, 5, 80])).toBe(5);
    expect(median([])).toBe(0);
  });
});

describe('PerfProbe — 모으기', () => {
  it('조용해진 뒤 warmup(1초)이 지나야 표본을 모은다', () => {
    const c = clocked();
    expect(c.run(60)).toBe(0);
    expect(c.run(30)).toBe(30);
  });

  it('조용하지 않거나 끊긴 프레임(간격 100ms 초과)이 오면 warmup부터 다시', () => {
    const c = clocked();
    c.run(70);
    expect(c.tick(16.7, false)).toBe(false);
    expect(c.run(59)).toBe(0);
    c.run(10);
    expect(c.tick(PROBE.stallMs + 1)).toBe(false);
    expect(c.run(59)).toBe(0);
  });

  it('시간은 rAF 간격으로 센다(100ms × 10 = 1초 warmup, × 20 = 2초), 간격이 없는 프레임은 쓰지 않는다', () => {
    const c = clocked();
    expect(c.tick(0)).toBe(false);
    expect(c.run(10, true, 100)).toBe(0);
    expect(c.tick(0)).toBe(false);
    expect(c.run(20, true, 100)).toBe(20);
    expect(c.p.reading()!.seconds).toBeCloseTo(2, 5);
  });

  it('간격 합이 경계에 딱 맞으면(60Hz) 반올림 오차와 상관없이 1·2·4초에서 끊는다', () => {
    const c = clocked();
    expect(c.run(60, true, HZ60)).toBe(0);
    expect(c.run(119, true, HZ60)).toBe(119);
    expect(c.p.reading()).toBeUndefined();
    expect(c.run(1, true, HZ60)).toBe(1);
    expect(c.p.reading()).toBeDefined();
    expect(c.run(120, true, HZ60)).toBe(120);
    expect(c.p.complete).toBe(true);
  });

  it('늘 느린 PC(간격 150ms, 7fps)도 멈춤으로 보지 않고 잰다', () => {
    const c = clocked();
    expect(c.run(40, true, 150)).toBeGreaterThan(0);
    expect(c.p.reading()).toMatchObject({ missRatio: 1, medianMs: 150 });
  });

  it('멈춤은 이 PC의 평소 간격에 견준다(평소의 3배 또는 100ms 중 큰 값보다 길면)', () => {
    const fast = clocked();
    expect(fast.run(70)).toBeGreaterThan(0);
    expect(fast.tick(200)).toBe(false); // 16.7ms 속에서 한 번 튄 200ms
    expect(fast.run(59)).toBe(0);
    expect(fast.run(10)).toBeGreaterThan(0);

    const slow = clocked();
    expect(slow.run(10, true, 150)).toBeGreaterThan(0);
    expect(slow.tick(400)).toBe(true); // 150ms PC에서 400ms는 멈춤이 아니다
    expect(slow.tick(600)).toBe(false); // 평소의 3배를 넘으면 멈춤
    expect(slow.run(7, true, 150)).toBe(0);
  });

  it('2초 미만이면 판정할 값이 없고, 4초를 모으면 끝나 더 재지 않는다', () => {
    const c = clocked();
    c.run(60 + 90);
    expect(c.p.reading()).toBeUndefined();
    c.run(40);
    expect(c.p.reading()).toBeDefined();
    c.run(200);
    expect(c.p.complete).toBe(true);
    expect(c.tick(16.7)).toBe(false);
  });

  it('warmup 동안의 간격은 표본에 넣지 않는다', () => {
    const c = clocked();
    c.run(30, true, 33.3); // warmup(1초)을 느린 간격으로 채운다
    c.run(240);
    expect(c.p.reading()).toMatchObject({ missRatio: 0, medianMs: 16.7 });
  });
});

describe('PerfProbe — 놓친 프레임 비율(화면 주기 기준)', () => {
  it('목표 주기 = max(화면 주기, 60fps 한 프레임): 그 missFactor배보다 긴 간격이 놓친 프레임', () => {
    expect(PROBE.missFactor).toBe(1.4);
    const c = clocked(HZ60);
    for (let i = 0; i < 300; i++) c.tick(i % 4 === 0 ? 33.3 : 16.7);
    expect(c.p.reading()!.missRatio).toBeCloseTo(0.25, 1);
  });

  it('120Hz 화면(8.3ms)이라도 60fps(16.7ms)는 놓친 것이 아니다', () => {
    const c = clocked(8.33);
    c.run(300, true, 16.7);
    expect(c.p.reading()!.missRatio).toBe(0);
  });

  it('30fps 상한 화면(33.3ms)에서 33.3ms 간격은 놓친 것이 아니다', () => {
    const c = clocked(33.3);
    c.run(150, true, 33.3);
    expect(c.p.reading()!.missRatio).toBe(0);
  });

  it('화면 주기를 모르면(Infinity·NaN) 놓친 프레임이 없다고 본다', () => {
    for (const period of [Infinity, NaN, 0]) {
      const c = clocked(period);
      c.run(60, true, 80);
      expect(c.p.reading()!.missRatio).toBe(0);
    }
  });

  it('다 모으면 한 번만 계산해 같은 값을 돌려준다', () => {
    const c = clocked();
    c.run(60 + 240);
    expect(c.p.complete).toBe(true);
    expect(c.p.reading()).toBe(c.p.reading());
  });
});

describe('PerfProbe — 해상도 자동 조절·끊김', () => {
  it('해상도 단계가 바뀌면 덜 모은 표본을 버리고, settleMs가 지나야 다시 모은다', () => {
    expect(PROBE.settleMs).toBe(1000);
    const c = clocked();
    c.run(60 + 130);
    expect(c.p.reading()).toBeDefined();
    c.p.levelChanged(c.now);
    expect(c.p.reading()).toBeUndefined();
    expect(c.run(59)).toBe(0);
    expect(c.run(30)).toBeGreaterThan(0);
  });

  it('바뀐 직후 느린 간격은 표본에 남지 않는다(바뀌기 전 단계의 느린 간격도 버린다)', () => {
    const c = clocked();
    c.run(30 + 60, true, 33.3); // 느린 단계에서 2초
    c.p.levelChanged(c.now);
    c.run(30, true, 33.3); // 자리 잡는 동안
    c.run(300);
    expect(c.p.reading()).toMatchObject({ missRatio: 0 });
  });

  it('다 모은 뒤의 단계 변경은 무시한다', () => {
    const c = clocked();
    c.run(60 + 240);
    const done = c.p.reading();
    c.p.levelChanged(c.now);
    expect(c.p.reading()).toBe(done);
  });

  it('interrupt(메뉴로 돌아옴): 모은 표본은 두고 warmup부터 다시', () => {
    const c = clocked();
    expect(c.run(60 + 100)).toBe(100);
    c.p.interrupt();
    expect(c.run(59)).toBe(0);
    expect(c.run(30)).toBe(29);
    expect(c.p.reading()!.seconds).toBeCloseTo(129 * 0.0167, 5);
  });
});
