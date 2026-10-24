import { describe, expect, it } from 'vitest';
import { chimeNotes, driftSquealLevel, driftSquealPitch } from './driftVoice';

const DEG = Math.PI / 180;

describe('드리프트 타이어 비명', () => {
  it('미끄럼각 8° 아래에서는 조용하고, 각이 클수록 커져 35°쯤 가득 찬다', () => {
    expect(driftSquealLevel(6 * DEG, 30)).toBe(0);
    const mid = driftSquealLevel(20 * DEG, 30);
    expect(mid).toBeGreaterThan(0.2);
    expect(mid).toBeLessThan(0.8);
    expect(driftSquealLevel(-35 * DEG, 30)).toBeCloseTo(1, 5);
    expect(driftSquealLevel(50 * DEG, 30)).toBe(1);
  });

  it('거의 멈춘 차는 미끄러져도 비명이 없다', () => {
    expect(driftSquealLevel(30 * DEG, 2)).toBe(0);
  });

  it('각이 클수록 높은 소리를 내되 끝없이 올라가지는 않는다', () => {
    expect(driftSquealPitch(30 * DEG)).toBeGreaterThan(driftSquealPitch(12 * DEG));
    expect(driftSquealPitch(-30 * DEG)).toBe(driftSquealPitch(30 * DEG));
    expect(driftSquealPitch(170 * DEG)).toBe(driftSquealPitch(60 * DEG));
  });
});

describe('드리프트 확정 차임', () => {
  it('점수가 클수록 한 음씩 더 올라가는 오름 화음', () => {
    expect(chimeNotes(80)).toHaveLength(2);
    expect(chimeNotes(300)).toHaveLength(3);
    expect(chimeNotes(2000)).toHaveLength(4);
    const notes = chimeNotes(5000);
    for (let i = 1; i < notes.length; i++) expect(notes[i]!).toBeGreaterThan(notes[i - 1]!);
  });
});
