import { emptyInput } from '../vehicle/types';
import type { InputLog } from './ghostTypes';
import type { SoloRun } from './soloRun';

/**
 * 조작 기록만으로 한 판을 다시 돈다(같은 차·트랙·조건·시작 자리의 새 SoloRun을 넘긴다).
 * 결승선을 지나거나 기록된 틱 수를 다 돌면 멈춘다. 온라인 기록판(1-b) 검증이 이것을 돌린다.
 */
export function replayLog(run: SoloRun, log: InputLog): SoloRun {
  const input = emptyInput();
  let c = 0;
  let r = 0;
  for (let t = 0; t < log.ticks && !run.finished; t++) {
    while (c < log.changes.length && log.changes[c]!.tick <= t) {
      const ch = log.changes[c]!;
      input.throttle = ch.throttle;
      input.brake = ch.brake;
      input.steer = ch.steer;
      input.handbrake = ch.handbrake;
      input.nitro = ch.nitro;
      input.steerMode = ch.steerMode;
      c++;
    }
    if (r < log.recovers.length && log.recovers[r] === t) {
      run.requestRecover();
      r++;
    }
    run.tick(input);
  }
  return run;
}
