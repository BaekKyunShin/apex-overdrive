import { describe, expect, it } from 'vitest';
import type { KeyHint } from '../../hud/ControlsHint';
import { controlGroups, pressAction } from './pauseModel';

/** 일시정지 화면이 받는 목록과 같은 모양(주행 키 + 개발 키가 섞여 있다). */
const HINTS: readonly KeyHint[] = [
  { keys: ['W', 'S'], label: '가속·브레이크' },
  { keys: ['A', 'D'], label: '조향' },
  { keys: ['Space'], label: '핸드브레이크' },
  { keys: ['Shift'], label: '니트로' },
  { keys: ['C'], label: '카메라' },
  { keys: ['R'], label: '복귀' },
  { keys: ['Esc'], label: '일시정지' },
  { keys: ['↑', '↓', '←', '→'], label: '방향키로도 운전' },
  { keys: ['1', '2', '3'], label: '낮·노을·밤' },
  { keys: ['4', '5', '6', '7'], label: '맑음·비·안개·눈' },
  { keys: ['[', ']'], label: '차 바꾸기' },
  { keys: ['T'], label: '주행 보조' },
  { keys: ['H'], label: '주행 중 조작 안내' },
];

describe('controlGroups — 조작 안내를 주행 키와 개발 키로 나눈다', () => {
  it('배포 빌드에서는 주행 키만', () => {
    const groups = controlGroups(HINTS, false);
    expect(groups.map((g) => g.id)).toEqual(['drive']);
    expect(groups[0]!.label).toBe('주행 조작');
    expect(groups[0]!.hints.map((h) => h.label)).toEqual(['가속·브레이크', '조향', '핸드브레이크', '니트로', '카메라', '복귀', '일시정지', '방향키로도 운전']);
  });

  it('개발 모드에서는 개발 키가 따로 한 묶음', () => {
    const groups = controlGroups(HINTS, true);
    expect(groups.map((g) => g.id)).toEqual(['drive', 'dev']);
    expect(groups[1]!.label).toBe('개발');
    expect(groups[1]!.hints.map((h) => h.keys.join(''))).toEqual(['123', '4567', '[]', 'T', 'H']);
  });

  it('빠뜨리거나 두 번 넣는 키가 없다', () => {
    const all = controlGroups(HINTS, true).flatMap((g) => g.hints);
    expect(all).toHaveLength(HINTS.length);
    expect(new Set(all).size).toBe(HINTS.length);
  });

  it('개발 키가 없으면 개발 묶음도 없다', () => {
    expect(controlGroups(HINTS.slice(0, 4), true).map((g) => g.id)).toEqual(['drive']);
  });
});

describe('pressAction — 레이스를 버리는 행동은 한 번 더 눌러야 한다', () => {
  it('계속하기는 바로 한다', () => {
    expect(pressAction(null, 'resume')).toEqual({ armed: null, run: 'resume' });
  });

  it('다시 시작·메뉴로는 처음엔 확인 상태가 되고, 같은 것을 한 번 더 누르면 한다', () => {
    expect(pressAction(null, 'restart')).toEqual({ armed: 'restart', run: null });
    expect(pressAction('restart', 'restart')).toEqual({ armed: null, run: 'restart' });
    expect(pressAction(null, 'menu')).toEqual({ armed: 'menu', run: null });
    expect(pressAction('menu', 'menu')).toEqual({ armed: null, run: 'menu' });
  });

  it('다른 행동을 누르면 확인 상태가 그쪽으로 옮겨 간다(앞의 것은 풀린다)', () => {
    expect(pressAction('restart', 'menu')).toEqual({ armed: 'menu', run: null });
    expect(pressAction('menu', 'resume')).toEqual({ armed: null, run: 'resume' });
  });
});
