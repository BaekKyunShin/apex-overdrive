import { describe, expect, it } from 'vitest';
import { SkillChain, chainNitro } from './skillChain';

const DT = 1 / 60;

function run(c: SkillChain, seconds: number, holding = false): void {
  for (let t = 0; t < seconds - 1e-9; t += DT) c.update(DT, holding);
}

describe('SkillChain: 기술을 이어 배수를 올리는 체인', () => {
  it('처음에는 비어 있고, 첫 기술이 ×1 체인을 시작하며 여유가 가득 찬다', () => {
    const c = new SkillChain();
    expect(c.active).toBe(false);
    expect(c.grace).toBe(0);
    expect(c.total).toBe(0);
    const link = c.add('nearMiss', 620);
    expect(link).toEqual({ kind: 'nearMiss', points: 620 });
    expect(c.active).toBe(true);
    expect(c.links).toBe(1);
    expect(c.multiplier).toBe(1);
    expect(c.total).toBe(620);
    expect(c.grace).toBe(1);
  });

  it('기술을 이을 때마다 배수가 오르고(최대 ×5) 모인 점수 전체에 곱한다', () => {
    const c = new SkillChain();
    c.add('nearMiss', 500);
    c.add('overtake', 800);
    expect(c.multiplier).toBe(2);
    expect(c.total).toBe(2600);
    for (let i = 0; i < 6; i++) c.add('drift', 100);
    expect(c.links).toBe(8);
    expect(c.multiplier).toBe(5);
    expect(c.total).toBe((500 + 800 + 600) * 5);
  });

  it('4초 안에 다음 기술이 없으면 확정하고, 그 순간을 한 번만 알린다', () => {
    const c = new SkillChain();
    c.add('nearMiss', 400);
    c.add('overtake', 800);
    run(c, 2);
    expect(c.grace).toBeCloseTo(0.5, 1);
    expect(c.lastEvent).toBeNull();
    run(c, 1.9);
    expect(c.active).toBe(true);
    let event = c.lastEvent;
    for (let i = 0; i < 60 && !event; i++) {
      c.update(DT, false);
      event = c.lastEvent;
    }
    expect(event).toEqual({ kind: 'banked', points: 2400, multiplier: 2, links: 2 });
    expect(c.active).toBe(false);
    c.update(DT, false);
    expect(c.lastEvent).toBeNull();
    expect(c.total).toBe(0);
  });

  it('여유 안에 기술을 이으면 여유가 다시 가득 찬다', () => {
    const c = new SkillChain();
    c.add('nearMiss', 400);
    run(c, 3);
    c.add('nearMiss', 400);
    expect(c.grace).toBe(1);
    run(c, 3);
    expect(c.active).toBe(true);
  });

  it('드리프트·슬립스트림처럼 이어지는 기술 중에는 여유가 줄지 않는다', () => {
    const c = new SkillChain();
    c.add('overtake', 800);
    run(c, 1);
    const g = c.grace;
    run(c, 10, true);
    expect(c.active).toBe(true);
    expect(c.grace).toBeCloseTo(g, 5);
    expect(c.holding).toBe(true);
    run(c, 1);
    expect(c.holding).toBe(false);
    expect(c.grace).toBeLessThan(g);
  });

  it('크게 부딪히면 체인이 끊겨 점수를 잃는다(알림 한 번, 확정 없음)', () => {
    const c = new SkillChain();
    c.add('nearMiss', 400);
    c.add('drift', 1200);
    c.break();
    expect(c.lastEvent).toEqual({ kind: 'broken', points: 3200, multiplier: 2, links: 2 });
    expect(c.active).toBe(false);
    run(c, 6);
    expect(c.lastEvent).toBeNull();
  });

  it('체인이 없을 때 부딪혀도 아무 일도 없다', () => {
    const c = new SkillChain();
    c.break();
    expect(c.lastEvent).toBeNull();
  });

  it('reset()은 알림 없이 비운다(레이스 다시 시작)', () => {
    const c = new SkillChain();
    c.add('nearMiss', 400);
    c.reset();
    expect(c.active).toBe(false);
    run(c, 5);
    expect(c.lastEvent).toBeNull();
  });
});

describe('체인 확정 니트로 보너스', () => {
  it('×1은 보너스 없음, 배수가 클수록 크고 탱크의 15%를 넘지 않는다', () => {
    expect(chainNitro(1)).toBe(0);
    expect(chainNitro(3)).toBeGreaterThan(chainNitro(2));
    expect(chainNitro(5)).toBeLessThanOrEqual(0.15);
  });
});
