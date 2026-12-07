import { describe, expect, it } from 'vitest';
import { defaultSave } from '../save/store';
import { launchFor, skipsMenu } from './App';
import { parseLaunchParams } from './launchParams';

describe('skipsMenu', () => {
  it('주소에 레이스 옵션이 없으면 메뉴부터', () => {
    expect(skipsMenu(parseLaunchParams(''), '')).toBe(false);
    expect(skipsMenu(parseLaunchParams('?quality=low'), '?quality=low')).toBe(false);
    expect(skipsMenu(parseLaunchParams('?perfcheck=slow'), '?perfcheck=slow')).toBe(false);
    // keepinputs는 자동 주행 판의 조작 기록 스위치일 뿐 레이스 옵션이 아니다.
    expect(skipsMenu(parseLaunchParams('?keepinputs=1'), '?keepinputs=1')).toBe(false);
  });

  it('시험·개발용 옵션이 있으면 바로 레이스', () => {
    for (const q of ['?autopilot=1', '?car=mazda-rx7', '?paint=2366c4', '?tod=night', '?laps=1', '?ai=0', '?autostart=1', '?mode=challenge']) {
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

  it('메뉴로 시작하면 저장된 차 색으로 배경 차를 칠한다(새로 고쳐도 차고에서 고른 색 그대로)', () => {
    const save = defaultSave();
    save.last.carId = 'lamborghini-aventador-svj';
    save.last.paint = 0x2366c4;
    expect(launchFor(parseLaunchParams(''), false, save).paint).toBe(0x2366c4);
    // 색을 고른 적이 없으면 모델 원래 색
    expect(launchFor(parseLaunchParams(''), false, defaultSave()).paint).toBeUndefined();
  });

  it('바로 달리면 차 색도 주소 그대로(저장된 색은 저장된 차의 것이라 쓰지 않는다)', () => {
    const save = defaultSave();
    save.last.paint = 0x2366c4;
    expect(launchFor(parseLaunchParams('?car=mazda-rx7'), true, save).paint).toBeUndefined();
    expect(launchFor(parseLaunchParams('?car=mazda-rx7&paint=b5121b'), true, save).paint).toBe(0xb5121b);
  });

  it('메뉴로 시작하면 마지막으로 고른 트랙으로 배경을 짓고, 바로 달리면 주소의 트랙', () => {
    const save = defaultSave();
    save.last.trackId = 'coast';
    expect(launchFor(parseLaunchParams(''), false, save).track).toBe('coast');
    expect(launchFor(parseLaunchParams('?track=city'), true, save).track).toBe('city');
    // 바로 달리면서 트랙을 주지 않으면 기본 트랙(저장값을 쓰지 않는다)
    expect(launchFor(parseLaunchParams('?autopilot=1'), true, save).track).toBeUndefined();
  });
});
