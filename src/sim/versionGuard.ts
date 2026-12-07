/**
 * `SIM_VERSION` 알림(시험 도우미): 물리 기준 파일 둘 — 물리 입력 지문(`src/sim/simFingerprint.json`)과
 * 기록 도전 기준값(`src/sim/race/soloGolden.json`) — 은 만든 때의 `SIM_VERSION`을 함께 적는다.
 * 물리(데이터나 코드)가 바뀌었는데 버전이 그대로면 시험이 실패하고, 다시 만들기도 거절한다 → 저장된 조작 기록이 다른 물리로
 * 검증되는 일(1-b 온라인 기록판)을 막는다. 버전을 올리면 두 파일을 함께 다시 만든다(아래 명령 하나).
 */

/** 두 기준 파일을 함께 다시 만드는 명령(버전을 올린 뒤). */
export const REGEN_BASELINES =
  'UPDATE_SIM_FINGERPRINT=1 UPDATE_SOLO_GOLDEN=1 npx vitest run --project unit src/sim/simFingerprint.test.ts src/sim/race/soloGolden.test.ts';

export interface BaselineCheck {
  /** 기준 파일에 적힌 SIM_VERSION(없으면 처음 만드는 중 — 다시 만들기만). */
  savedSim: number | undefined;
  /** 지금 SIM_VERSION. */
  sim: number;
  /** 기준 파일과 달라진 것의 이름(지문의 부분·기준값의 경우). 비면 물리가 그대로다. */
  changed: readonly string[];
}

const bumpThen = (sim: number): string => `src/sim/version.ts의 SIM_VERSION을 하나 올린 뒤(${sim} → ${sim + 1})`;

/** 기준 파일이 지금 물리·버전과 맞으면 undefined, 아니면 할 일을 담은 실패 문장. */
export function staleBaseline(c: BaselineCheck & { savedSim: number }): string | undefined {
  if (c.savedSim !== c.sim) return `SIM_VERSION이 기준 파일과 다르다(${c.savedSim} → ${c.sim}) — 두 기준 파일을 다시 만든다: ${REGEN_BASELINES}`;
  if (c.changed.length === 0) return undefined;
  return `물리가 바뀌었다(바뀐 것: ${c.changed.join(', ')}) — 저장된 조작 기록이 같은 주행을 내지 못한다. ${bumpThen(c.sim)} 두 기준 파일을 다시 만든다: ${REGEN_BASELINES}`;
}

/** 기준 파일을 다시 써도 되면 undefined, 아니면 거절 이유(쓰지 않는다). */
export function regenRefusal(c: BaselineCheck): string | undefined {
  if (c.savedSim === undefined) return undefined;
  if (c.sim < c.savedSim) return `SIM_VERSION(${c.sim})이 기준 파일(${c.savedSim})보다 낮다 — 버전은 내릴 수 없다`;
  if (c.sim === c.savedSim && c.changed.length > 0) {
    return `물리가 바뀌었는데(바뀐 것: ${c.changed.join(', ')}) SIM_VERSION이 그대로라 다시 만들지 않는다 — ${bumpThen(c.sim)} 다시 만든다`;
  }
  return undefined;
}
