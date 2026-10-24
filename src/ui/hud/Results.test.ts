import { describe, expect, it } from 'vitest';
import { formatGap } from './Results';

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
