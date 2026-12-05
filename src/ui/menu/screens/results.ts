import { retryKeyLabel } from '../../kit/platform';
import type { ScreenRender } from '../types';

/**
 * 결과: 결과표는 HUD가 그린다. 여기서는 그 뒤의 행동만 — 조작 안내 줄에 R 다시 시작 · M 메뉴로(눌러도 된다).
 * Enter·Space는 쓰지 않는다(결승 직후 누르고 있던 주행 키로 잘못 넘어가지 않게).
 *
 * 기록 도전(결과 판은 HUD의 작은 판)이면 ⌫ 다시 시작(맥 delete — 짧은 신호등부터, 주행 중 ⌫와 같은 길) · M 트랙·차 바꾸기
 * (기록 도전 설정으로). Enter·Esc·R은 아무 일도 하지 않는다 — 결승 직전 일시정지하려던 Esc로 튕겨 나가지 않게(설계 2-4).
 */
export const results: ScreenRender = (ctx) => {
  if (ctx.on.raceKind?.() === 'challenge') {
    return {
      prompts: [
        { keys: [retryKeyLabel()], label: '다시 시작', action: () => ctx.restart() },
        { keys: ['M'], label: '트랙·차 바꾸기', action: () => ctx.toChallengeSetup() },
      ],
      onKey(e) {
        // Backspace는 공통 처리에서 뒤로 키라 여기서 먼저 받는다(뒤로 갈 곳이 없는 화면이기도 하다).
        if (e.code !== 'Backspace' && e.code !== 'KeyM') return false;
        if (e.repeat) return true;
        if (e.code === 'Backspace') ctx.restart();
        else ctx.toChallengeSetup();
        return true;
      },
    };
  }
  return {
    prompts: [
      { keys: ['R'], label: '다시 시작', action: () => ctx.restart() },
      { keys: ['M'], label: '메뉴로', action: () => ctx.toMenu() },
    ],
    onKey(e) {
      if (e.code !== 'KeyR' && e.code !== 'KeyM') return false;
      if (e.repeat) return true;
      if (e.code === 'KeyR') ctx.restart();
      else ctx.toMenu();
      return true;
    },
  };
};
