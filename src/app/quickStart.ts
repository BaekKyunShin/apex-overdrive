import type { StorageLike } from '../save/store';

/**
 * 바로 출발 표시: 품질을 낮추고 다시 열 때, 다시 열린 실행 한 번만 메뉴를 건너뛰고 마지막 설정(save.last)으로 출발한다.
 * 주소창에 남지 않게 세션 저장소에 두고, 읽자마자 지운다. 저장소를 못 쓰면 그냥 메뉴로 연다.
 */
export const QUICK_START_KEY = 'apex-overdrive:quick-start';

export function markQuickStart(s: StorageLike | null): void {
  try {
    s?.setItem(QUICK_START_KEY, '1');
  } catch {
    // 못 남기면 다시 열린 뒤 메뉴에서 출발하면 된다.
  }
}

export function takeQuickStart(s: StorageLike | null): boolean {
  try {
    if (s?.getItem(QUICK_START_KEY) !== '1') return false;
    s.removeItem(QUICK_START_KEY);
    return true;
  } catch {
    return false;
  }
}

/** 브라우저 sessionStorage(없거나 막혀 있으면 null). */
export function sessionStore(): StorageLike | null {
  try {
    return typeof sessionStorage === 'undefined' ? null : sessionStorage;
  } catch {
    return null;
  }
}
