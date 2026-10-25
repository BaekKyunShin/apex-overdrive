import { describe, expect, it } from 'vitest';
import { defaultSave } from '../save/store';
import { launchFor, skipsMenu } from './App';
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

describe('launchFor', () => {
  it('그래픽 품질: 주소에 없으면 저장된 설정(설정 메뉴에서 고른 것), 있으면 주소 값', () => {
    const save = defaultSave();
    save.settings.quality = 'medium';
    expect(launchFor(parseLaunchParams(''), false, save).quality).toBe('medium');
    expect(launchFor(parseLaunchParams('?ai=3'), true, save).quality).toBe('medium');
    expect(launchFor(parseLaunchParams('?quality=low'), false, save).quality).toBe('low');
  });

  it('메뉴로 시작하면 마지막으로 고른 차·조건, 바로 달리면 주소 그대로', () => {
    const save = defaultSave();
    save.last.carId = 'mazda-rx7';
    save.last.timeOfDay = 'night';
    const menu = launchFor(parseLaunchParams('?quality=low'), false, save);
    expect(menu.car).toBe('mazda-rx7');
    expect(menu.timeOfDay).toBe('night');
    const direct = launchFor(parseLaunchParams('?tod=day'), true, save);
    expect(direct.car).toBeUndefined();
    expect(direct.timeOfDay).toBe('day');
  });
});
