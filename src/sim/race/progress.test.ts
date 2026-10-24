import { describe, expect, it } from 'vitest';
import { RaceProgress } from './progress';

const LEN = 1200;
const START = 100;

/** s를 일정 속도로 움직이며 진행 상태를 갱신한다. 마지막 s를 돌려준다. */
function drive(p: RaceProgress, from: number, distance: number, speed: number, dt = 1 / 60): number {
  let s = from;
  const steps = Math.round(Math.abs(distance) / (Math.abs(speed) * dt));
  for (let i = 0; i < steps; i++) {
    s = (((s + speed * dt) % LEN) + LEN) % LEN;
    p.update(s, dt);
  }
  return s;
}

describe('RaceProgress', () => {
  it('관문을 순서대로 지나 출발선을 넘으면 랩 하나', () => {
    const p = new RaceProgress(LEN, START);
    p.reset(START);
    drive(p, START, LEN + 5, 40);
    expect(p.lapsDone).toBe(1);
    expect(p.lastLapMs).toBeGreaterThan(29_000);
    expect(p.lastLapMs).toBeLessThan(31_000);
  });

  it('출발선 앞뒤로 왔다 갔다 하면 랩이 아니다', () => {
    const p = new RaceProgress(LEN, START);
    p.reset(START + 10);
    let s = drive(p, START + 10, 40, -20);
    s = drive(p, s, 40, 20);
    s = drive(p, s, 40, -20);
    drive(p, s, 60, 20);
    expect(p.lapsDone).toBe(0);
  });

  it('출발선 뒤 그리드에서 출발해도 첫 통과는 랩이 아니고, 한 바퀴 뒤에 랩', () => {
    const p = new RaceProgress(LEN, START);
    p.reset(START - 16);
    expect(p.distance).toBeCloseTo(-16, 6);
    drive(p, START - 16, 30, 30);
    expect(p.lapsDone).toBe(0);
    drive(p, (START + 14) % LEN, LEN, 30);
    expect(p.lapsDone).toBe(1);
  });

  it('섹터 3개의 시간 합이 랩 시간과 같다', () => {
    const p = new RaceProgress(LEN, START);
    p.reset(START);
    drive(p, START, LEN + 2, 40);
    expect(p.lastSectorsMs).toHaveLength(3);
    const sum = p.lastSectorsMs!.reduce((a, b) => a + b, 0);
    expect(Math.abs(sum - p.lastLapMs!)).toBeLessThan(2);
    expect(p.lastSectorsMs![0]).toBeGreaterThan(9_000);
  });

  it('섹터를 마친 프레임에만 sectorDone이 그 번호다', () => {
    const p = new RaceProgress(LEN, START);
    p.reset(START);
    const seen: number[] = [];
    let s = START;
    for (let i = 0; i < 3000; i++) {
      s = (s + 0.5) % LEN;
      p.update(s, 1 / 60);
      if (p.sectorDone >= 0) seen.push(p.sectorDone);
    }
    expect(seen.slice(0, 3)).toEqual([0, 1, 2]);
  });

  it('달린 거리는 랩과 진행을 합친 값(순위용)', () => {
    const p = new RaceProgress(LEN, START);
    p.reset(START);
    drive(p, START, LEN + 300, 40);
    expect(p.distance).toBeGreaterThan(LEN + 290);
    expect(p.distance).toBeLessThan(LEN + 310);
  });

  it('반대로 1.5초 넘게 달리면 역주행, 다시 앞으로 가면 해제', () => {
    const p = new RaceProgress(LEN, START);
    p.reset(START + 200);
    let s = drive(p, START + 200, 10, -15);
    expect(p.wrongWay).toBe(false);
    s = drive(p, s, 30, -15);
    expect(p.wrongWay).toBe(true);
    drive(p, s, 20, 15);
    expect(p.wrongWay).toBe(false);
  });

  it('최고 기록은 더 빠른 랩만', () => {
    const p = new RaceProgress(LEN, START);
    p.reset(START);
    let s = drive(p, START, LEN, 40);
    const first = p.bestLapMs!;
    s = drive(p, s, LEN, 30);
    expect(p.bestLapMs).toBe(first);
    drive(p, s, LEN, 50);
    expect(p.bestLapMs).toBeLessThan(first);
  });
});

describe('방금 끝난 섹터 시간', () => {
  it('sectorDone인 프레임에 lastSectorMs가 그 섹터 시간', () => {
    const p = new RaceProgress(LEN, START);
    p.reset(START);
    let s = START;
    const got: number[] = [];
    for (let i = 0; i < 3000 && got.length < 3; i++) {
      s = (s + 0.5) % LEN;
      p.update(s, 1 / 60);
      if (p.sectorDone >= 0) got.push(p.lastSectorMs);
    }
    // 섹터 하나 = 400m / 30m/s ≈ 13.3초
    for (const t of got) expect(Math.abs(t - 13_333)).toBeLessThan(60);
  });
});
