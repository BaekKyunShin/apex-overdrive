import { describe, expect, it } from 'vitest';
import { SlipstreamScore } from './slipstreamScore';

const DT = 1 / 60;

function hold(s: SlipstreamScore, seconds: number, factor: number): number {
  let banked = 0;
  for (let t = 0; t < seconds - 1e-9; t += DT) banked += s.update(DT, factor);
  return banked;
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
    const banked = hold(s, 1, 0);
    expect(banked).toBeGreaterThan(200);
    expect(banked % 10).toBe(0);
    expect(s.active).toBe(false);
    expect(hold(s, 2, 0)).toBe(0);
  });

  it('더 세게, 더 오래 탈수록 점수가 크다', () => {
    const bank = (seconds: number, factor: number): number => {
      const s = new SlipstreamScore();
      hold(s, seconds, factor);
      return hold(s, 1, 0);
    };
    expect(bank(3, 0.8)).toBeGreaterThan(bank(3, 0.3));
    expect(bank(5, 0.8)).toBeGreaterThan(bank(3, 0.8));
  });

  it('1초도 안 되게 스쳐 지나면 점수가 없다', () => {
    const s = new SlipstreamScore();
    hold(s, 0.6, 0.9);
    expect(hold(s, 1, 0)).toBe(0);
  });

  it('원뿔 가장자리에서 잠깐(0.4초 안) 빠졌다 들어오면 같은 슬립스트림으로 이어진다', () => {
    const s = new SlipstreamScore();
    hold(s, 1, 0.5);
    hold(s, 0.25, 0);
    expect(s.active).toBe(true);
    hold(s, 1, 0.5);
    const banked = hold(s, 1, 0);
    expect(banked).toBeGreaterThan(250);
  });

  it('reset()은 진행 중인 점수를 버린다', () => {
    const s = new SlipstreamScore();
    hold(s, 2, 0.5);
    s.reset();
    expect(s.active).toBe(false);
    expect(hold(s, 1, 0)).toBe(0);
  });
});
