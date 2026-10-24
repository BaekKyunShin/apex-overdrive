import { describe, expect, it } from 'vitest';
import { skipsMenu } from './App';
import { parseLaunchParams } from './launchParams';

describe('skipsMenu', () => {
  it('주소에 레이스 옵션이 없으면 메뉴부터', () => {
    expect(skipsMenu(parseLaunchParams(''), '')).toBe(false);
    expect(skipsMenu(parseLaunchParams('?quality=low'), '?quality=low')).toBe(false);
  });

  it('시험·개발용 옵션이 있으면 바로 레이스', () => {
    for (const q of ['?autopilot=1', '?car=mazda-rx7', '?tod=night', '?laps=1', '?ai=0', '?autostart=1']) {
      expect(skipsMenu(parseLaunchParams(q), q), q).toBe(true);
    }
  });
});
