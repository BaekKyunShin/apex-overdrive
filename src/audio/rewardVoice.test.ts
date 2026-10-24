import { describe, expect, it } from 'vitest';
import { whooshShape } from './passBy';
import { bankNotes, linkPitch, nearMissWhoosh } from './rewardVoice';

describe('니어미스 휙(강조)', () => {
  it('가까울수록 크고 길게, 빠를수록 높게, 스친 쪽에서 들린다', () => {
    expect(nearMissWhoosh(0.9, 10, 'left').gain).toBeGreaterThan(nearMissWhoosh(0.1, 10, 'left').gain);
    expect(nearMissWhoosh(0.9, 10, 'left').release).toBeGreaterThan(nearMissWhoosh(0.1, 10, 'left').release);
    expect(nearMissWhoosh(0.5, 25, 'left').freq).toBeGreaterThan(nearMissWhoosh(0.5, 4, 'left').freq);
    expect(nearMissWhoosh(0.5, 10, 'left').pan).toBeLessThan(0);
    expect(nearMissWhoosh(0.5, 10, 'right').pan).toBeGreaterThan(0);
    expect(nearMissWhoosh(1, 60, 'right').gain).toBeLessThanOrEqual(1);
  });

  it('같은 거리·속도로 스치는 보통 차 휙보다 크고 길며 더 깊게 내려간다', () => {
    const plain = whooshShape({ kind: 'car', pan: -0.85, distance: 0.5, speed: 10, overtaken: false });
    const nm = nearMissWhoosh(0.67, 10, 'left');
    expect(nm.gain).toBeGreaterThan(plain.gain * 1.5);
    expect(nm.attack + nm.release).toBeGreaterThan(plain.attack + plain.release);
    expect(nm.freqEnd / nm.freq).toBeLessThan(plain.freqEnd / plain.freq);
  });
});

describe('체인 소리', () => {
  it('기술을 이을 때 똑 소리는 배수가 오를수록 높아진다(끝없이는 아님)', () => {
    for (let m = 2; m <= 5; m++) expect(linkPitch(m)).toBeGreaterThan(linkPitch(m - 1));
    expect(linkPitch(9)).toBe(linkPitch(5));
  });

  it('확정 화음은 배수만큼 음이 늘어나는 오름차순(×1 = 2음, ×5 = 6음)', () => {
    expect(bankNotes(1)).toHaveLength(2);
    expect(bankNotes(5)).toHaveLength(6);
    const n = bankNotes(5);
    for (let i = 1; i < n.length; i++) expect(n[i]!).toBeGreaterThan(n[i - 1]!);
  });
});
