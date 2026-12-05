import { CARS } from '../../../data/cars';
import { SURFACES, SURFACE_RECORD_LABEL, surfaceOf, type Surface } from '../../../data/challenge';
import type { Weather } from '../../../data/conditions';
import type { ChallengeSlot, GhostStore } from '../../../save/ghostStore';
import { SIM_VERSION } from '../../../sim/version';
import type { AssistLevel } from '../../../sim/vehicle/assistLevels';
import type { CarSpec } from '../../../sim/vehicle/types';
import { formatLapTime } from '../../hud/format';
import { ASSIST_CHOICES } from '../model';

/**
 * 기록 도전 화면의 순수 뷰모델: 설정 화면의 목표 줄·노면 줄, 기록 화면의 「기록 도전」 줄. DOM을 모른다.
 * 낱말은 설계 문서 2절(「기록 도전」 「최고 기록」 「반투명한 차」) — 화면에 '타임 트라이얼'·'고스트'·물리 버전 숫자를 쓰지 않는다.
 */

/** 지금 고른 것 중 목표 기록과 견주는 것: 차·주행 보조 단계. */
export interface ChallengeSelection {
  carId: string;
  assists: AssistLevel;
}

export interface ChallengeTarget {
  /** 「목표 1:32.410」, 기록이 없으면 첫 기록이 된다는 한 줄. */
  goal: string;
  /** 목표 시각만(「1:32.410」 — 화면이 숫자 글꼴로 따로 찍는다). 기록이 없으면 없음. */
  time?: string;
  /** 그 기록의 맥락(차 → 보조 → 업데이트 순서). 지금 고른 것과 같으면 빈 배열. */
  notes: string[];
  /** 다른 차로 세운 기록이면 그 차의 표시 이름(첫 맥락의 앞부분 — 좁은 창에서 화면이 이름만 줄여 쓴다). */
  recordCar?: string;
}

const EMPTY_GOAL = '아직 기록 없음 — 이번 주행이 첫 기록이 됩니다';

/** 받침 있는 한글 음절의 받침 번호(없으면 0, ㄹ = 8). 한글 음절이 아니면 undefined. */
function jongseong(ch: string): number | undefined {
  const code = ch.codePointAt(0)!;
  if (code < 0xac00 || code > 0xd7a3) return undefined;
  return (code - 0xac00) % 28;
}

const RIEUL = 8;

/** 「으로」를 붙이는가: 한글 받침, 숫자·라틴 글자는 읽는 소리의 끝으로 정한다. */
function takesEuro(word: string): boolean {
  const s = word.trimEnd();
  const last = s.slice(-1);
  if (!last) return false;
  const jong = jongseong(last);
  if (jong !== undefined) return jong !== 0 && jong !== RIEUL;
  // 숫자: 0(십·백·천 — 받침), 3(삼), 6(육)만 받침이 남는다(1 일·7 칠·8 팔은 ㄹ).
  if (/\d/.test(last)) return '036'.includes(last);
  if (/[A-Za-z]/.test(last)) {
    const token = /[A-Za-z]+$/.exec(s)![0];
    // 대문자 머리글자는 글자 이름으로 읽는다: 엠·엔만 받침이 남는다(엘·알은 ㄹ).
    if (token === token.toUpperCase()) return last === 'M' || last === 'N';
    // 소문자 낱말: n·m(·ng)으로 끝나면 받침(머스탱·에디션), 그 밖은 모음으로 끝나게 읽는다(스포츠·시리즈).
    return /(?:m|n|ng)$/i.test(token);
  }
  return false;
}

/** 이름 뒤에 「로/으로」를 붙인다(「Porsche 911 GT3 RS로」, 「끔으로」). */
export function withRo(word: string): string {
  return `${word}${takesEuro(word) ? '으로' : '로'}`;
}

/** 이름을 ‘’로 묶고 「로/으로」를 붙인다 — 조사는 묶기 전 이름의 끝소리로(「‘끔’으로」, 「‘전체’로」). */
function quotedRo(word: string): string {
  return `‘${word}’${takesEuro(word) ? '으로' : '로'}`;
}

/** 차 표시 이름(브랜드 + 모델). 지금은 없는 차면 id. */
function carName(carId: string, cars: readonly CarSpec[]): string {
  const car = cars.find((c) => c.id === carId);
  return car ? `${car.brand} ${car.model}` : carId;
}

function carModel(carId: string, cars: readonly CarSpec[]): string {
  return cars.find((c) => c.id === carId)?.model ?? carId;
}

/** 주행 보조 단계 이름: 설정 화면의 고르기 칸과 같은 이름(「전체」 「드리프트만」 「끔」). */
function assistName(level: AssistLevel): string {
  return ASSIST_CHOICES.find((c) => c.value === level)?.label ?? String(level);
}

/**
 * 설정 화면의 목표 줄: 이 칸(트랙 × 노면)의 최고 기록 + 지금 고른 것과 다른 점.
 * 다른 차로 세운 기록이어도 겨룬다(칸은 차를 나누지 않는다) — 그래서 무엇으로 세운 기록인지 알려 준다.
 */
export function challengeTarget(slot: ChallengeSlot | undefined, sel: ChallengeSelection, cars: readonly CarSpec[] = CARS): ChallengeTarget {
  const best = slot?.best;
  if (!best) return { goal: EMPTY_GOAL, notes: [] };
  const time = formatLapTime(best.lapMs);
  const notes: string[] = [];
  const target: ChallengeTarget = { goal: `목표 ${time}`, time, notes };
  if (best.carId !== sel.carId) {
    target.recordCar = carName(best.carId, cars);
    notes.push(`${withRo(target.recordCar)} 세운 기록`);
  }
  // 단계 이름(「드리프트만」 「끔」)이 문장에 섞이면 이름으로 읽히지 않는다 — ‘’로 묶는다.
  if (best.assists !== sel.assists) notes.push(`주행 보조 ${quotedRo(assistName(best.assists))} 세운 기록`);
  if (best.sim !== SIM_VERSION) notes.push('업데이트 전 기록');
  return target;
}

/** 날씨 줄 옆 한 문장: 어느 노면 기록과 겨루는지. 안개는 맑은 날과 같은 칸이라 그것까지 한 문장에. */
export function surfaceLine(weather: Weather): string {
  const label = SURFACE_RECORD_LABEL[surfaceOf(weather)];
  return weather === 'fog' ? `안개는 맑은 날의 ${label}과 겨룹니다` : `${label}과 겨룹니다`;
}

/** 기록 화면 칸의 노면 이름(「기록」을 뺀 것 — 줄 이름이 「기록 도전」이다). */
const SURFACE_NAME: Readonly<Record<Surface, string>> = { dry: '마른 노면', wet: '젖은 노면', snow: '눈 덮인 노면' };

export interface ChallengeCell {
  k: string;
  /** 최고 기록 시각. 없으면 「--:--.---」. */
  v: string;
  /** 그 기록을 낸 차(모델 이름 — 세 칸이 한 줄에 서므로 브랜드는 뺀다). */
  car?: string;
  /** 기록이 없다(흐리게 찍는다). */
  empty?: true;
}

/** 기록 화면의 「기록 도전」 줄: 그 트랙의 노면 세 칸(마른·젖은·눈 덮인). */
export function challengeCells(store: Pick<GhostStore, 'slot'>, trackId: string, cars: readonly CarSpec[] = CARS): ChallengeCell[] {
  return SURFACES.map((surface) => {
    const best = store.slot(trackId, surface)?.best;
    const k = SURFACE_NAME[surface];
    if (!best) return { k, v: formatLapTime(undefined), empty: true };
    return { k, v: formatLapTime(best.lapMs), car: carModel(best.carId, cars) };
  });
}
