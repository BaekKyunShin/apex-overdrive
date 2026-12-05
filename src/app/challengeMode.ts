import type { TimeOfDay, Weather } from '../data/conditions';
import { SIM_STEP } from '../sim/step';
import type { AssistLevel } from '../sim/vehicle/assistLevels';
import type { ChallengeSetup } from './challengeSession';
import type { ShowOptions } from './showtime';

/**
 * 기록 도전을 Game에 잇는 작은 규칙들(three 없음). 판 묶음은 challengeSession.ts, 결과 문구는 challengeOutcome.ts.
 */

/** 기본 색(모델 원래 색)으로 달린 기록의 paint 값. 기록 칸은 숫자만 받고, 진짜 색(0x000000~0xffffff)과 겹치지 않는다. */
export const STOCK_PAINT = -1;

/** 첫 판(견줄 기록 없음) 타워 차이 딱지 자리 메모(설계 2-3). */
export const FIRST_RUN_NOTE = '첫 기록 — 비교할 기록 없음';

/** 기록 도전 연출: 출발 전 시네마틱·결승 슬로모션 없이 신호등부터, 결승 프레임에 바로 결과 판. */
export const CHALLENGE_SHOW: Readonly<ShowOptions> = { intro: false, finish: false };

/** 신호등 다섯 개가 다 켜질 때까지(초): 처음 판 4초, 다시 시작 2초(무작위 대기는 그대로 더한다). */
export function challengeCountdown(retry: boolean): number {
  return retry ? 2 : 4;
}

/** 기록 도전 한 판의 조건을 Game의 지금 값으로. 기본 색(paint 없음)은 STOCK_PAINT. */
export function challengeSetupOf(s: {
  carId: string;
  paint: number | undefined;
  trackId: string;
  timeOfDay: TimeOfDay;
  weather: Weather;
  assists: AssistLevel;
}): ChallengeSetup {
  return { carId: s.carId, paint: s.paint ?? STOCK_PAINT, trackId: s.trackId, timeOfDay: s.timeOfDay, weather: s.weather, assists: s.assists };
}

/** 같은 조건인지(같으면 세션을 다시 써서 이 페이지의 「직전」·시도 수를 잇는다). */
export function sameChallengeSetup(a: ChallengeSetup, b: ChallengeSetup): boolean {
  return (
    a.carId === b.carId &&
    a.paint === b.paint &&
    a.trackId === b.trackId &&
    a.timeOfDay === b.timeOfDay &&
    a.weather === b.weather &&
    a.assists === b.assists
  );
}

/** 반투명한 차가 내 차와 이만큼(m) 가까우면 사라지고, NEAR_PLAYER_FAR(차 한 대 길이) 밖에서는 다 보인다. */
const NEAR_PLAYER_NEAR = 1.5;
const NEAR_PLAYER_FAR = 4.5;

/**
 * 내 차와의 거리(m) → 반투명한 차 불투명도 배수(smoothstep, NaN이면 0). 출발 그리드에서는 같은 자리에 서고 같은 줄을 달리면 겹친다:
 * 그대로 그리면 흰 껍데기가 내 차를 덮고 겹친 면이 지글거린다. 카메라 거리 흐림(ghostCar.ts ghostFade)에 곱한다.
 */
export function nearPlayerFade(distance: number): number {
  if (!(distance > NEAR_PLAYER_NEAR)) return 0;
  if (distance >= NEAR_PLAYER_FAR) return 1;
  const t = (distance - NEAR_PLAYER_NEAR) / (NEAR_PLAYER_FAR - NEAR_PLAYER_NEAR);
  return t * t * (3 - 2 * t);
}

/**
 * 반투명한 차를 놓을 시각(ms, 출발 신호 뒤): 화면의 내 차와 같은 시각.
 * 내 차는 마지막 두 틱 사이를 alpha로 보간해 그리므로 (ticks − 1 + alpha) 틱, 움직임 기록 motion[k]는 4k틱이 끝난 자세다.
 * 그래서 같은 주행이면 정확히 겹친다(ticks × 틱으로 읽으면 한 틱 앞서 시속 300km에서 0.7m 앞에 보인다). 출발 전은 0.
 */
export function ghostTimeMs(ticks: number, alpha: number): number {
  return Math.max(0, (ticks - 1 + alpha) * SIM_STEP * 1000);
}
