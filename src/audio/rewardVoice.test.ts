import { describe, expect, it } from 'vitest';
import { whooshShape } from './passBy';
import { bankNotes, linkPitch, nearMissWhoosh, recordNotes } from './rewardVoice';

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

describe('신기록 소리', () => {
  it('음 다섯 개를 차례로 올라가며 예약한다(시작 시각·높이 모두 오름차순)', () => {
    const n = recordNotes();
    expect(n).toHaveLength(5);
    expect(n[0]!.at).toBe(0);
    for (let i = 1; i < n.length; i++) {
      expect(n[i]!.f).toBeGreaterThan(n[i - 1]!.f);
      expect(n[i]!.at).toBeGreaterThan(n[i - 1]!.at);
    }
  });

  it('체인 확정 화음보다 한 단 높게 시작하고, 마지막 음을 약 0.5초 길게 끈다', () => {
    const n = recordNotes();
    expect(n[0]!.f).toBeGreaterThan(bankNotes(1)[0]!);
    const last = n.at(-1)!;
    expect(last.length).toBeGreaterThanOrEqual(0.45);
    expect(last.length).toBeLessThanOrEqual(0.7);
    for (const note of n.slice(0, -1)) expect(note.length).toBeLessThan(last.length);
    // 전체가 1초 안에 끝난다(결과 판이 뜨는 동안의 짧은 효과음).
    expect(last.at + last.length).toBeLessThan(1);
  });
});
