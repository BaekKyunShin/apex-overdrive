import { describe, expect, it } from 'vitest';
import { DriftScore, driftNitro } from './drift';

const DEG = Math.PI / 180;

function hold(d: DriftScore, seconds: number, angleDeg: number, speed: number, wallHit = false): number {
  let banked = 0;
  for (let t = 0; t < seconds; t += 1 / 60) banked += d.update(1 / 60, angleDeg * DEG, speed, wallHit);
  return banked;
}

describe('DriftScore', () => {
  it('각도·속도가 작으면 점수가 없다', () => {
    const d = new DriftScore();
    hold(d, 2, 8, 30);
    hold(d, 2, 30, 8);
    expect(d.points).toBe(0);
  });

  it('미끄러지는 동안 각도 × 속도로 쌓이고, 오래 이어지면 배수가 오른다', () => {
    const d = new DriftScore();
    hold(d, 1, 30, 25);
    const first = d.points;
    expect(first).toBeGreaterThan(0);
    expect(d.combo).toBe(1);
    hold(d, 3, 30, 25);
    expect(d.combo).toBeGreaterThan(1);
    expect(d.points).toBeGreaterThan(first * 4);
  });

  it('드리프트가 끝나면 점수를 확정해 돌려주고, 벽에 부딪히면 잃는다', () => {
    const d = new DriftScore();
    hold(d, 2, 30, 25);
    const banked = hold(d, 1, 0, 25);
    expect(banked).toBeGreaterThan(0);
    expect(d.total).toBe(banked);
    expect(d.points).toBe(0);
    hold(d, 2, 30, 25);
    const lost = hold(d, 0.1, 30, 25, true) + hold(d, 1, 0, 25);
    expect(lost).toBe(0);
    expect(d.total).toBe(banked);
  });
});

describe('DriftScore 계기용 상태', () => {
  it('이어진 시간과 다음 배수까지의 진행도를 알려 준다(최대 배수면 1)', () => {
    const d = new DriftScore();
    expect(d.duration).toBe(0);
    expect(d.comboProgress).toBe(0);
    hold(d, 1, 30, 25);
    expect(d.duration).toBeCloseTo(1, 1);
    expect(d.combo).toBe(1);
    expect(d.comboProgress).toBeCloseTo(0.5, 1);
    hold(d, 1.5, 30, 25);
    expect(d.combo).toBe(2);
    expect(d.comboProgress).toBeCloseTo(0.25, 1);
    hold(d, 7, 30, 25);
    expect(d.combo).toBe(5);
    expect(d.comboProgress).toBe(1);
  });

  it('미끄러지는 동안 확정 여유는 가득이고, 멈추면 0.6초에 걸쳐 줄어든다', () => {
    const d = new DriftScore();
    expect(d.grace).toBe(0);
    expect(d.sliding).toBe(false);
    hold(d, 1, 30, 25);
    expect(d.sliding).toBe(true);
    expect(d.grace).toBe(1);
    const points = d.points;
    hold(d, 0.3, 0, 25);
    expect(d.sliding).toBe(false);
    expect(d.grace).toBeCloseTo(0.5, 1);
    expect(d.points).toBe(points);
    // 여유 안에 다시 미끄러지면 같은 드리프트로 이어진다.
    hold(d, 0.2, 30, 25);
    expect(d.grace).toBe(1);
    expect(d.points).toBeGreaterThan(points);
  });

  it('확정·실패한 순간을 점수·배수와 함께 이벤트로 한 번만 남긴다', () => {
    const d = new DriftScore();
    expect(d.lastEvent).toBeNull();
    hold(d, 2.5, 30, 25);
    let banked = 0;
    let event = d.lastEvent;
    for (let i = 0; i < 60 && banked === 0; i++) {
      banked = d.update(1 / 60, 0, 25, false);
      event = d.lastEvent;
    }
    expect(event).toEqual({ kind: 'banked', points: banked, combo: 2 });
    d.update(1 / 60, 0, 25, false);
    expect(d.lastEvent).toBeNull();

    hold(d, 1, 30, 25);
    const lost = Math.round(d.points);
    d.update(1 / 60, 30 * DEG, 25, true);
    expect(d.lastEvent).toEqual({ kind: 'failed', points: lost, combo: 1 });
    expect(d.points).toBe(0);
    expect(d.grace).toBe(0);
    // 드리프트가 없을 때 벽에 닿으면 아무 일도 없다.
    d.update(1 / 60, 0, 25, true);
    expect(d.lastEvent).toBeNull();
  });
});

describe('driftNitro', () => {
  it('확정 점수에 비례해 부스트를 채운다: 5000점이 탱크 하나', () => {
    expect(driftNitro(0)).toBe(0);
    expect(driftNitro(1000)).toBeCloseTo(0.2, 12);
    expect(driftNitro(5000)).toBe(1);
  });
});
