import { describe, expect, it } from 'vitest';
import { REGEN_BASELINES, regenRefusal, staleBaseline } from './versionGuard';

describe('staleBaseline(기준 파일이 지금 물리·SIM_VERSION과 맞는지)', () => {
  it('바뀐 것도 없고 버전도 같으면 문제없다', () => {
    expect(staleBaseline({ savedSim: 3, sim: 3, changed: [] })).toBeUndefined();
  });

  it('물리가 바뀌었는데 버전이 그대로면: 바뀐 것, SIM_VERSION 올리기, 다시 만드는 명령을 말한다', () => {
    const msg = staleBaseline({ savedSim: 3, sim: 3, changed: ['car:mazda-rx7', 'surfaceGrip'] })!;
    expect(msg).toContain('car:mazda-rx7, surfaceGrip');
    expect(msg).toContain('src/sim/version.ts');
    expect(msg).toContain('SIM_VERSION을 하나 올린 뒤(3 → 4)');
    expect(msg).toContain(REGEN_BASELINES);
  });

  it('버전을 올렸으면(바뀐 것이 있든 없든) 다시 만들라고만 한다', () => {
    for (const changed of [[], ['track:coast']]) {
      const msg = staleBaseline({ savedSim: 3, sim: 4, changed })!;
      expect(msg).toContain('3 → 4');
      expect(msg).toContain(REGEN_BASELINES);
      expect(msg).not.toContain('올린 뒤');
    }
  });
});

describe('regenRefusal(기준 파일을 다시 써도 되는지)', () => {
  it('처음 만들 때(저장된 버전 없음)는 쓴다', () => {
    expect(regenRefusal({ savedSim: undefined, sim: 1, changed: ['x'] })).toBeUndefined();
  });

  it('물리가 그대로면(같은 버전) 쓴다 — 각본·경우만 바꾼 경우', () => {
    expect(regenRefusal({ savedSim: 2, sim: 2, changed: [] })).toBeUndefined();
  });

  it('버전을 올렸으면 쓴다', () => {
    expect(regenRefusal({ savedSim: 2, sim: 3, changed: ['car:mazda-rx7'] })).toBeUndefined();
  });

  it('물리가 바뀌었는데 버전이 그대로면 쓰지 않는다(바뀐 것과 할 일을 말한다)', () => {
    const msg = regenRefusal({ savedSim: 2, sim: 2, changed: ['coast'] })!;
    expect(msg).toContain('coast');
    expect(msg).toContain('SIM_VERSION을 하나 올린 뒤(2 → 3)');
  });

  it('버전을 내렸으면 쓰지 않는다', () => {
    expect(regenRefusal({ savedSim: 3, sim: 2, changed: [] })).toContain('내릴 수 없다');
  });
});
