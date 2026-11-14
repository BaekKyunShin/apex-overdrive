import type { KeyHint } from '../../hud/ControlsHint';
import { formatLapTime } from '../../hud/format';
import type { Cell } from '../../kit/parts';
import type { RaceInfo } from '../types';

/**
 * 일시정지 화면의 순수 로직: 조작 안내를 주행 키와 개발 키로 나누기, 지금 레이스 한 줄, 레이스를 버리는 행동의 확인 단계.
 */

/**
 * 개발 확인용 키(시간대 1~3, 날씨 4~7, 차 바꾸기 [ ], 주행 보조 T). 이 키로만 이루어진 안내는 개발 묶음이다.
 * H(주행 중 조작 안내 켜고 끄기)는 플레이어 키라 여기에 없다 — 배포 빌드에서도 보여야 한다.
 */
const DEV_KEYS: ReadonlySet<string> = new Set(['1', '2', '3', '4', '5', '6', '7', '[', ']', 'T']);

/** 같은 일을 하는 다른 키: 그 키의 칸에 함께 적는다(니트로는 Shift 또는 N). */
const ALT_KEYS: Readonly<Record<string, readonly string[]>> = { Shift: ['N'] };

/** 대체 키를 붙인 안내(받은 것은 고치지 않는다). */
function withAltKeys(hint: KeyHint): KeyHint {
  const extra = hint.keys.flatMap((k) => ALT_KEYS[k] ?? []).filter((k) => !hint.keys.includes(k));
  return extra.length === 0 ? hint : { ...hint, keys: [...hint.keys, ...extra] };
}

export interface ControlGroup {
  id: 'drive' | 'dev';
  label: string;
  hints: KeyHint[];
}

/**
 * 조작 안내 묶음: 주행 키는 늘, 개발 키는 dev(개발 서버)일 때만 따로 한 묶음으로.
 * 목록 자체(`PAUSE_HINTS`)는 건드리지 않고 화면 쪽에서 나누고 대체 키를 붙인다.
 * 수동 변속(Q/E)은 목록에 없다 — 지금은 모든 주행 보조 단계가 자동 변속이라 쓰이지 않는다.
 */
export function controlGroups(hints: readonly KeyHint[], dev: boolean): ControlGroup[] {
  const isDev = (h: KeyHint): boolean => h.keys.every((k) => DEV_KEYS.has(k));
  const groups: ControlGroup[] = [{ id: 'drive', label: '주행 조작', hints: hints.filter((h) => !isDev(h)).map(withAltKeys) }];
  const devHints = hints.filter(isDev);
  if (dev && devHints.length > 0) groups.push({ id: 'dev', label: '개발', hints: devHints });
  return groups;
}

/** 지금 레이스 한 줄의 칸. empty = 아직 값이 없다(흐리게 찍는다). */
export interface RaceCell extends Cell {
  empty?: boolean;
}

/**
 * 멈춘 순간의 레이스 맥락: 순위(P3 / 8) · 랩(1 / 3) · 이번 레이스의 내 최고 랩.
 * 랩은 1 ~ 전체 랩 안으로 맞춘다(출발 전이나 결승선을 넘은 직후에도 어색한 숫자가 나오지 않게).
 */
export function raceCells(info: RaceInfo): RaceCell[] {
  const lap = Math.min(Math.max(1, info.lap), Math.max(1, info.laps));
  const best: RaceCell = { k: '최고 랩', v: formatLapTime(info.bestLapMs) };
  if (info.bestLapMs === undefined) best.empty = true;
  return [{ k: '순위', v: `P${info.position} / ${info.total}` }, { k: '랩', v: `${lap} / ${info.laps}` }, best];
}

export type PauseAction = 'resume' | 'restart' | 'menu';

/** 진행 중인 레이스를 버리는 행동인가(한 번 더 눌러야 한다). */
export function discardsRace(action: PauseAction): boolean {
  return action !== 'resume';
}

export interface PressResult {
  /** 누른 뒤 확인을 기다리는 행동(없으면 null). */
  armed: PauseAction | null;
  /** 지금 실제로 할 행동(없으면 null). */
  run: PauseAction | null;
}

/**
 * 항목을 눌렀을 때: 계속하기는 바로 하고, 레이스를 버리는 행동은 처음엔 확인 상태(armed)가 되고
 * 같은 것을 한 번 더 눌러야 한다. 다른 항목으로 옮겨 가면 화면이 확인 상태를 푼다.
 */
export function pressAction(armed: PauseAction | null, action: PauseAction): PressResult {
  if (!discardsRace(action) || armed === action) return { armed: null, run: action };
  return { armed: action, run: null };
}
