import { describe, expect, it } from 'vitest';
import { ASSIST_LEVELS, assistsFor } from '../sim/vehicle/assistLevels';
import { FULL_ASSISTS, NO_ASSISTS } from '../sim/vehicle/types';
import { assistDetail } from '../ui/menu/screens/settingsModel';
import { DriveAssist } from './driveAssist';

describe('레이스의 주행 보조 단계', () => {
  it('설정에서 고른 단계로 달린다', () => {
    const a = new DriveAssist();
    expect(a.assists).toBe(FULL_ASSISTS);
    a.set(2);
    expect(a.level).toBe(2);
    expect(a.assists).toBe(NO_ASSISTS);
  });

  it('개발 키로 넘긴 단계는 그 레이스 동안만이다: 레이스를 시작·다시 시작하면 설정값으로 돌아간다', () => {
    const a = new DriveAssist();
    a.set(1);
    expect(a.cycle()).toBe(2);
    expect(a.cycle()).toBe(0);
    expect(a.level).toBe(0);
    a.begin();
    expect(a.level).toBe(1);
    expect(a.assists).toBe(assistsFor(1));
  });

  it('설정을 바꾸면 개발 키로 넘겨 둔 단계도 덮어쓴다', () => {
    const a = new DriveAssist();
    a.cycle();
    a.set(2);
    expect(a.level).toBe(2);
    a.begin();
    expect(a.level).toBe(2);
  });

  it('설정 화면이 설명하는 장치 구성 = 게임이 물리에 넘기는 구성', () => {
    const a = new DriveAssist();
    for (const level of ASSIST_LEVELS) {
      a.set(level);
      for (const s of assistDetail(level).systems) expect(a.assists[s.key], `단계 ${level} ${s.key}`).toBe(s.on);
    }
  });
});
