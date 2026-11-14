/**
 * 레이스 설정 화면에서 포커스가 놓인 자리와, 그 자리에서 키가 하는 일(조작 안내 줄에 찍는 말).
 * 값 줄에서는 ←→가 값을 고르므로 Enter가 할 일이 없다 → Enter는 출발 버튼으로 옮긴다(Enter 두 번이면 달린다).
 * 안내 글자는 화면 구조("출발 버튼으로")가 아니라 플레이어가 하는 일로 적는다: "출발 준비".
 */

/** 값 줄의 고른 값 · 값 줄에서 마우스로 올려 두기만 한(아직 고르지 않은) 값 · 버튼 줄(출발·차 바꾸기). */
export type SetupSpot = 'value' | 'candidate' | 'action';

export interface SetupKeys {
  /** ←→가 하는 일. */
  sides: string;
  /** Enter·Space가 하는 일. */
  enter: string;
}

export function setupKeys(spot: SetupSpot): SetupKeys {
  if (spot === 'action') return { sides: '이동', enter: '선택' };
  return { sides: '값 바꾸기', enter: spot === 'value' ? '출발 준비' : '선택' };
}
