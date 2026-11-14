import { describe, expect, it } from 'vitest';
import { formatGap, resultDriver } from './Results';

describe('결과표 1위와의 차', () => {
  it('1분 아래는 초.밀리초', () => {
    expect(formatGap(1234)).toBe('+1.234');
    expect(formatGap(59_999)).toBe('+59.999');
  });

  it('지나지 않은 시간을 보이지 않게 버린다', () => {
    expect(formatGap(1234.9)).toBe('+1.234');
  });

  it('1분이 넘으면 분:초', () => {
    expect(formatGap(62_345)).toBe('+1:02.345');
  });
});

describe('결과표 이름 칸', () => {
  it('상대 줄은 드라이버 이름(없으면 약칭)을 앞세운다', () => {
    expect(resultDriver({ driver: 'Kai Velasco', tag: 'VEL', isPlayer: false })).toBe('Kai Velasco');
    expect(resultDriver({ tag: 'VEL', isPlayer: false })).toBe('VEL');
  });

  it('드라이버 정보가 없으면 차 이름만 쓴다', () => {
    expect(resultDriver({ isPlayer: false })).toBeUndefined();
    expect(resultDriver({ driver: '', tag: '', isPlayer: false })).toBeUndefined();
  });

  it('내 줄은 지금처럼 차 이름만', () => {
    expect(resultDriver({ driver: 'Me', tag: 'YOU', isPlayer: true })).toBeUndefined();
  });
});
