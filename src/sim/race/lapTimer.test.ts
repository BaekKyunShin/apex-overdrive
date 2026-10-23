import { describe, expect, it } from 'vitest';
import { LapTimer } from './lapTimer';

const LEN = 1000;
const START = 100;

/** s를 일정 속도로 앞으로(또는 뒤로) 움직이며 타이머를 돌린다. */
function drive(t: LapTimer, from: number, distance: number, speed: number, dt = 0.05): number {
  let s = from;
  const steps = Math.round(Math.abs(distance) / (Math.abs(speed) * dt));
  for (let i = 0; i < steps; i++) {
    s = (((s + speed * dt) % LEN) + LEN) % LEN;
    t.update(s, dt);
  }
  return s;
}

describe('LapTimer', () => {
  it('출발선에서 시작해 한 바퀴 돌면 랩이 하나 늘고 랩 시간이 기록된다', () => {
    const t = new LapTimer(LEN, START);
    t.reset(START);
    drive(t, START, LEN + 1, 50);
    expect(t.lap).toBe(2);
    expect(t.lastLapMs).toBeGreaterThan(19_000);
    expect(t.lastLapMs).toBeLessThan(21_000);
    expect(t.bestLapMs).toBe(t.lastLapMs);
  });

  it('더 빠른 랩만 최고 기록이 된다', () => {
    const t = new LapTimer(LEN, START);
    t.reset(START);
    let s = drive(t, START, LEN, 50);
    const first = t.bestLapMs!;
    s = drive(t, s, LEN, 40);
    expect(t.lastLapMs).toBeGreaterThan(first);
    expect(t.bestLapMs).toBe(first);
    drive(t, s, LEN, 80);
    expect(t.bestLapMs).toBeLessThan(first);
  });

  it('출발선을 뒤로 넘었다가 다시 넘어도 랩으로 치지 않는다(코스 절반을 안 돌았으므로)', () => {
    const t = new LapTimer(LEN, START);
    t.reset(START + 20);
    let s = drive(t, START + 20, 40, -20);
    s = drive(t, s, 40, 20);
    expect(t.lap).toBe(1);
  });

  it('랩 진행 시간은 계속 흐르고, 새 랩에서 0부터 다시 잰다', () => {
    const t = new LapTimer(LEN, START);
    t.reset(START);
    drive(t, START, 200, 50);
    expect(t.lapTimeMs).toBeGreaterThan(3_500);
    drive(t, (START + 200) % LEN, LEN - 200 + 10, 50);
    expect(t.lapTimeMs).toBeLessThan(500);
  });

  it('새 최고 기록이 나온 프레임에만 newBest가 참이다(같은 속도면 첫 랩만)', () => {
    const t = new LapTimer(LEN, START);
    t.reset(START);
    let flagged = 0;
    let s = START;
    for (let i = 0; i < 1200; i++) {
      s = (s + 50 * 0.05) % LEN;
      t.update(s, 0.05);
      if (t.newBest) flagged++;
    }
    expect(flagged).toBe(1);
  });
});
