import { describe, expect, it } from 'vitest';
import { DriftScore } from './drift';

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
