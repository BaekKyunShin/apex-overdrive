import { describe, expect, it } from 'vitest';
import { gapLabel, rowLabel, rowStripe } from './Standings';
import { stripeColor } from './teamColor';

describe('순위표 줄 이름', () => {
  it('상대 줄은 약칭이 있으면 차 이름 대신 약칭을 쓴다', () => {
    expect(rowLabel({ name: 'GT-R NISMO', tag: 'VEL', isPlayer: false })).toEqual({ text: 'VEL', tagged: true });
  });

  it('약칭이 없으면 지금처럼 차 이름', () => {
    expect(rowLabel({ name: 'GT-R NISMO', isPlayer: false })).toEqual({ text: 'GT-R NISMO', tagged: false });
    expect(rowLabel({ name: 'GT-R NISMO', tag: '', isPlayer: false })).toEqual({ text: 'GT-R NISMO', tagged: false });
  });

  it('내 줄은 약칭이 와도 차 이름', () => {
    expect(rowLabel({ name: '911 GT3 RS', tag: 'YOU', isPlayer: true })).toEqual({ text: '911 GT3 RS', tagged: false });
  });
});

describe('순위표 팀 색 띠', () => {
  it('상대 줄에만 팀 색을 쓴다(내 줄은 흰 판이 표시다)', () => {
    expect(rowStripe({ color: '#ff8000', isPlayer: false })).toBe('#ff8000');
    expect(rowStripe({ color: '#ff8000', isPlayer: true })).toBe('');
    expect(rowStripe({ isPlayer: false })).toBe('');
  });

  it('어두운 팀 색(남색·보라)은 흑연 판 위에서 보이도록 밝기 바닥까지 올린다', () => {
    expect(rowStripe({ color: '#0b3d91', isPlayer: false })).toBe(stripeColor('#0b3d91'));
    expect(rowStripe({ color: '#0b3d91', isPlayer: false })).not.toBe('#0b3d91');
    expect(rowStripe({ color: '#5b2a86', isPlayer: false })).toBe(stripeColor('#5b2a86'));
  });
});

describe('순위표 격차 칸', () => {
  it('선두는 한글 "선두"', () => {
    expect(gapLabel(1, 0)).toBe('선두');
    expect(gapLabel(1, undefined)).toBe('선두');
  });

  it('그 밖에는 선두와의 차를 초 단위 소수 한 자리로', () => {
    expect(gapLabel(2, 1432)).toBe('+1.4');
    expect(gapLabel(8, 12_960)).toBe('+13.0');
  });

  it('차를 모르면 비운다', () => {
    expect(gapLabel(3, undefined)).toBe('');
  });
});
