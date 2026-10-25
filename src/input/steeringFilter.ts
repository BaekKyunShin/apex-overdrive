import { approach, clamp, lerp, smoothstep } from '../core/math';

export interface SteeringConfig {
  /** 저속에서 꺾어 들어가는 속도(초당 입력 단위). */
  rateIn: number;
  /** 고속에서 꺾어 들어가는 속도. */
  rateInFast: number;
  /** 중앙으로 돌아오는 속도. */
  rateOut: number;
  speedLow: number;
  speedHigh: number;
  /** 고속에서 쓸 수 있는 최소 조향 비율. */
  minLockFraction: number;
  /** 조향 범위가 절반쯤으로 줄어드는 속도(m/s). 클수록 고속에서 더 많이 꺾인다. */
  lockSpeed: number;
}

/** 상용 레이싱 게임처럼 빠르게 꺾이고(저속 0.13초, 고속 0.18초) 더 빨리 돌아온다(0.09초). */
export const DEFAULT_STEERING: SteeringConfig = {
  rateIn: 8,
  rateInFast: 5.5,
  rateOut: 11,
  speedLow: 8,
  speedHigh: 60,
  minLockFraction: 0.3,
  lockSpeed: 30,
};

/** 키보드의 0/1 조향을 사람 손처럼 점진적으로 바꾼다. value: -1(왼쪽)~+1(오른쪽). */
export class SteeringFilter {
  value = 0;
  private readonly cfg: SteeringConfig;

  constructor(cfg: SteeringConfig) {
    this.cfg = cfg;
  }

  update(target: number, speed: number, dt: number, analog = false): number {
    const goal = clamp(target, -1, 1);
    if (analog) {
      this.value = goal;
      return goal;
    }
    const cfg = this.cfg;
    const rateIn = lerp(cfg.rateIn, cfg.rateInFast, smoothstep(cfg.speedLow, cfg.speedHigh, Math.abs(speed)));
    const v = this.value;
    let rate = rateIn;
    if (v !== 0 && goal !== 0 && Math.sign(goal) !== Math.sign(v)) rate = cfg.rateOut + rateIn;
    else if (Math.abs(goal) < Math.abs(v)) rate = cfg.rateOut;
    this.value = approach(v, goal, rate * dt);
    return this.value;
  }

  reset(): void {
    this.value = 0;
  }
}

/** 속도에 따라 쓸 수 있는 조향각 비율(1 = 최대 조향). */
export function steerLockFraction(speed: number, cfg: SteeringConfig): number {
  const v = Math.abs(speed) / cfg.lockSpeed;
  return Math.max(cfg.minLockFraction, 1 / (1 + Math.pow(v, 1.5)));
}
