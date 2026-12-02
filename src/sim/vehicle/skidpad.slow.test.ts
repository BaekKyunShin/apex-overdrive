import { describe, expect, it } from 'vitest';
import { CARS } from '../../data/cars';
import { calibrate, gameTargets } from './calibrate';
import { skidpadLimitG } from './skidpad';

describe('dynamic skidpad', () => {
  for (const spec of CARS) {
    it(`${spec.id} holds about its target lateral g`, () => {
      const g = skidpadLimitG(calibrate(spec));
      // 목표보다 약하면 안 된다(스탯 바보다 못 돌면 안 됨). 넘치는 쪽은 넉넉히: 여기서는 살짝 미끄러지며
      // 선을 지키는 것도 '버팀'으로 치므로, 뒤가 먼저 한계에 닿는 차(911 RR·고다운포스)는 정상 상태 계산보다 더 버틴다.
      // 게임 접지력을 1.75배로 올린 뒤(2026-12-02) 그 차이가 조금 커졌다(911 1.14 → 1.20).
      // 꾹 누름 접지 배수(×1.17)로 옆 마찰을 전 차종 같은 비율로 올린 뒤(2026-12-02) 늘어난 마찰을 정상 선회에서 얼마나 쓰는지가
      // 차마다 달라(+9~32%) 범위가 1.02~1.20 → 1.05~1.32로 넓어졌다(맥라렌 720S 1.17 → 1.32, R8 1.13 → 1.28, 911은 1.20 → 1.12).
      // 정상 선회 계산으로 차마다 목표 횡G를 다시 맞추는 방식도 911 +5%·R8 +31%로 비슷해서 계산 방식이 아니라 차의 성질이다.
      const ratio = g / gameTargets(spec).lateralG;
      expect(ratio).toBeGreaterThan(0.92);
      expect(ratio).toBeLessThan(1.36);
    });
  }
});
