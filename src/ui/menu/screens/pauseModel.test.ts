import { describe, expect, it } from 'vitest';
import type { KeyHint } from '../../hud/ControlsHint';
import { controlGroups, pressAction, raceCells } from './pauseModel';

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
    expect(groups[0]!.hints.map((h) => h.label)).toEqual(['가속·브레이크', '조향', '핸드브레이크', '니트로', '카메라', '복귀', '일시정지', '방향키로도 운전', '주행 중 조작 안내']);
  });

  it('H(주행 중 조작 안내 켜고 끄기)는 플레이어 키다: 배포 빌드에서도 주행 묶음에 남는다', () => {
    for (const dev of [false, true]) {
      const [drive, devGroup] = controlGroups(HINTS, dev);
      expect(drive!.hints.some((h) => h.keys.includes('H'))).toBe(true);
      expect(devGroup?.hints.some((h) => h.keys.includes('H')) ?? false).toBe(false);
    }
  });

  it('개발 모드에서는 개발 키가 따로 한 묶음', () => {
    const groups = controlGroups(HINTS, true);
    expect(groups.map((g) => g.id)).toEqual(['drive', 'dev']);
    expect(groups[1]!.label).toBe('개발');
    expect(groups[1]!.hints.map((h) => h.keys.join(''))).toEqual(['123', '4567', '[]', 'T']);
  });

  it('니트로 칸에 대체 키 N을 함께 적는다(받은 목록은 고치지 않는다)', () => {
    const nitro = controlGroups(HINTS, false)[0]!.hints.find((h) => h.label === '니트로')!;
    expect(nitro.keys).toEqual(['Shift', 'N']);
    expect(HINTS.find((h) => h.label === '니트로')!.keys).toEqual(['Shift']);
    // 이미 적혀 있으면 두 번 넣지 않는다.
    const again = controlGroups([{ keys: ['Shift', 'N'], label: '니트로' }], false)[0]!.hints[0]!;
    expect(again.keys).toEqual(['Shift', 'N']);
  });

  it('빠뜨리거나 두 번 넣는 안내가 없다', () => {
    const all = controlGroups(HINTS, true).flatMap((g) => g.hints);
    expect(all.map((h) => h.label).sort()).toEqual(HINTS.map((h) => h.label).sort());
  });

  it('개발 키가 없으면 개발 묶음도 없다', () => {
    expect(controlGroups(HINTS.slice(0, 4), true).map((g) => g.id)).toEqual(['drive']);
  });
});

describe('raceCells — 지금 레이스 한 줄(순위 · 랩 · 최고 랩)', () => {
  it('순위는 P3 / 8, 랩은 1 / 3, 최고 랩은 랩 시간 표기', () => {
    expect(raceCells({ position: 3, total: 8, lap: 1, laps: 3, bestLapMs: 87276 })).toEqual([
      { k: '순위', v: 'P3 / 8' },
      { k: '랩', v: '1 / 3' },
      { k: '최고 랩', v: '1:27.276' },
    ]);
  });

  it('아직 한 랩도 돌지 않았으면 최고 랩은 빈 시간(빈 값 표시가 붙는다)', () => {
    const cells = raceCells({ position: 1, total: 1, lap: 1, laps: 5 });
    expect(cells[2]).toEqual({ k: '최고 랩', v: '--:--.---', empty: true });
    expect(cells.filter((c) => c.empty)).toHaveLength(1);
    // 값이 있으면 표시가 없다.
    expect(raceCells({ position: 1, total: 1, lap: 2, laps: 5, bestLapMs: 90000 }).some((c) => c.empty)).toBe(false);
  });

  it('랩은 1 ~ 전체 랩 안으로 맞춘다(출발 전 0, 결승선을 넘은 직후 전체 + 1)', () => {
    expect(raceCells({ position: 2, total: 4, lap: 0, laps: 3 })[1]!.v).toBe('1 / 3');
    expect(raceCells({ position: 2, total: 4, lap: 4, laps: 3 })[1]!.v).toBe('3 / 3');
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
