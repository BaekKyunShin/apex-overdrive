import { describe, expect, it } from 'vitest';
import { SlipstreamScore } from './slipstreamScore';

const DT = 1 / 60;

function hold(s: SlipstreamScore, seconds: number, factor: number): number {
  let banked = 0;
  for (let t = 0; t < seconds - 1e-9; t += DT) banked += s.update(DT, factor);
  return banked;
}

/** seconds 동안 factor로 탄 뒤 빠져나와 확정된 점수. */
function bank(seconds: number, factor: number): number {
  const s = new SlipstreamScore();
  hold(s, seconds, factor);
  return hold(s, 1.5, 0);
}

describe('SlipstreamScore: 슬립스트림을 탄 시간 점수', () => {
  it('세기가 약하면(0.15 미만) 타는 것으로 치지 않는다', () => {
    const s = new SlipstreamScore();
    expect(hold(s, 3, 0.1)).toBe(0);
    expect(s.active).toBe(false);
    expect(s.points).toBe(0);
  });

  it('타는 동안 세기에 비례해 점수가 쌓이고, 빠져나오면 한 번 확정한다(10점 단위)', () => {
    const s = new SlipstreamScore();
    expect(hold(s, 2, 0.5)).toBe(0);
    expect(s.active).toBe(true);
    expect(s.points).toBeGreaterThan(0);
    const banked = hold(s, 1.5, 0);
    expect(banked).toBeGreaterThan(200);
    expect(banked % 10).toBe(0);
    expect(s.active).toBe(false);
    expect(hold(s, 2, 0)).toBe(0);
  });

  it('더 세게, 더 오래 탈수록 점수가 크다', () => {
    expect(bank(2, 0.8)).toBeGreaterThan(bank(2, 0.3));
    expect(bank(2.5, 0.5)).toBeGreaterThan(bank(1.6, 0.5));
  });

  it('1.5초도 안 되게 스쳐 지나면 점수가 없다', () => {
    expect(bank(1.2, 0.9)).toBe(0);
  });

  it('따라가기만 해서는 크게 못 번다: 한 번 탈 때 점수에 상한이 있다', () => {
    const banked = bank(30, 0.9);
    expect(banked).toBeGreaterThan(0);
    expect(banked).toBeLessThanOrEqual(600);
  });

  it('원뿔 가장자리에서 1초 안으로 들락날락해도 한 번으로 친다', () => {
    const s = new SlipstreamScore();
    let total = 0;
    let count = 0;
    for (let k = 0; k < 6; k++) {
      const b = hold(s, 1.2, 0.6) + hold(s, 0.8, 0);
      if (b > 0) count++;
      total += b;
    }
    total += hold(s, 2, 0);
    expect(count).toBe(0);
    expect(total).toBeGreaterThan(0);
  });

  it('확정한 뒤 3초 동안은 다시 쌓지 않는다(들락날락으로 체인 배수 불리기 방지)', () => {
    const s = new SlipstreamScore();
    hold(s, 2, 0.6);
    expect(hold(s, 1.2, 0)).toBeGreaterThan(0);
    // 곧바로 다시 붙어 1.6초 타도 쉬는 동안이라 점수가 없다.
    hold(s, 1.6, 0.6);
    expect(hold(s, 1.2, 0)).toBe(0);
    // 쉬는 시간이 지나면 다시 센다.
    hold(s, 2, 0);
    hold(s, 2, 0.6);
    expect(hold(s, 1.2, 0)).toBeGreaterThan(0);
  });

  it('end()는 지금 바로 확정한다(빠져나와 앞지른 순간)', () => {
    const s = new SlipstreamScore();
    hold(s, 2, 0.6);
    const banked = s.end();
    expect(banked).toBeGreaterThan(0);
    expect(s.active).toBe(false);
    expect(hold(s, 2, 0)).toBe(0);
    expect(new SlipstreamScore().end()).toBe(0);
  });

  it('reset()은 진행 중인 점수를 버린다', () => {
    const s = new SlipstreamScore();
    hold(s, 2, 0.5);
    s.reset();
    expect(s.active).toBe(false);
    expect(hold(s, 1.5, 0)).toBe(0);
  });
});
