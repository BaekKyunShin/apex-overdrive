import { describe, expect, it } from 'vitest';
import { scrapeLevel, scrapePitch } from './scrapeVoice';

describe('벽 긁힘 소리', () => {
  it('천천히 닿기만 하면 조용하고, 빠르게 긁을수록 커져 시속 90km쯤 가득 찬다', () => {
    expect(scrapeLevel(1)).toBe(0);
    expect(scrapeLevel(8)).toBeGreaterThan(0.1);
    expect(scrapeLevel(8)).toBeLessThan(scrapeLevel(18));
    expect(scrapeLevel(25)).toBeCloseTo(1, 5);
    expect(scrapeLevel(60)).toBe(1);
  });

  it('빠를수록 쇳소리가 높아지되 끝없이 올라가지는 않는다', () => {
    expect(scrapePitch(20)).toBeGreaterThan(scrapePitch(5));
    expect(scrapePitch(200)).toBe(scrapePitch(80));
  });
});
