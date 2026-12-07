import { describe, expect, it } from 'vitest';
import { CARS } from './cars';

/**
 * 짧은 이름 글자 수 한도: 기록 화면 기록 도전 칸(1280×650 창에서 가장 좁을 때 약 71px, 12px 글자)에 말줄임 없이 든다.
 * 「Shelby GT500」(12자)은 82px로 넘쳤다. 실제 폭은 records.browser.test가 잰다.
 */
const SHORT_NAME_MAX = 11;

describe('차 짧은 이름(shortName — 좁은 칸에서 알아볼 수 있게 흔히 부르는 이름)', () => {
  it('12종 모두 있고, 글자 수 한도 안이며, 서로 다르다', () => {
    expect(CARS).toHaveLength(12);
    for (const c of CARS) {
      expect(c.shortName.trim(), c.id).toBe(c.shortName);
      expect(c.shortName.length, c.id).toBeGreaterThan(0);
      expect(c.shortName.length, `${c.id}: ${c.shortName}`).toBeLessThanOrEqual(SHORT_NAME_MAX);
    }
    expect(new Set(CARS.map((c) => c.shortName)).size).toBe(CARS.length);
  });

  it('브랜드 + 모델 이름보다 짧다(줄이는 이름)', () => {
    for (const c of CARS) expect(c.shortName.length, c.id).toBeLessThan(`${c.brand} ${c.model}`.length);
  });

  it('흔히 부르는 이름', () => {
    const byId = Object.fromEntries(CARS.map((c) => [c.id, c.shortName]));
    expect(byId).toEqual({
      'mazda-rx7': 'RX-7',
      'ford-mustang-gt500': 'Mustang',
      'bmw-m4-csl': 'M4 CSL',
      'porsche-taycan-turbo-gt': 'Taycan',
      'nissan-gtr-nismo': 'GT-R',
      'audi-r8-v10': 'R8',
      'porsche-911-gt3-rs': '911 GT3 RS',
      'mercedes-amg-gt-black-series': 'AMG GT',
      'ferrari-812-competizione': 'Ferrari 812',
      'mclaren-720s': '720S',
      'lamborghini-aventador-svj': 'Aventador',
      'bugatti-chiron-super-sport': 'Chiron',
    });
  });
});
