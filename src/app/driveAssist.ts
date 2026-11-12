import { assistsFor, nextAssistLevel, type AssistLevel } from '../sim/vehicle/assistLevels';
import type { Assists } from '../sim/vehicle/types';

/**
 * 플레이어 차의 주행 보조 단계. 설정에서 고른 값으로 달리고, 개발 키(T)로 넘긴 단계는 그 레이스 동안만이다:
 * 레이스를 시작·다시 시작하면 설정값으로 돌아간다.
 */
export class DriveAssist {
  /** 설정에서 고른 단계. */
  private saved: AssistLevel = 0;
  /** 지금 레이스에 쓰는 단계. */
  level: AssistLevel = 0;

  /** 설정에서 고른 단계를 바로 적용한다. */
  set(level: AssistLevel): void {
    this.saved = level;
    this.level = level;
  }

  /** 레이스 시작·다시 시작: 설정값으로. */
  begin(): void {
    this.level = this.saved;
  }

  /** 다음 단계로(개발 키). 바뀐 단계를 돌려준다. */
  cycle(): AssistLevel {
    this.level = nextAssistLevel(this.level);
    return this.level;
  }

  /** 물리 스텝에 넘길 장치 구성. */
  get assists(): Assists {
    return assistsFor(this.level);
  }
}
