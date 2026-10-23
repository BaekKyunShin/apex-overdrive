export interface StepResult {
  steps: number;
  /** 다음 스텝까지 남은 비율(0~1). 렌더 보간에 쓴다. */
  alpha: number;
}

/** 고정 시간 간격 누산기. 느린 프레임이 몰려도 maxSteps 이상 돌리지 않는다. */
export class FixedStepper {
  private accumulator = 0;
  readonly step: number;
  private readonly maxSteps: number;

  constructor(step: number, maxSteps: number) {
    this.step = step;
    this.maxSteps = maxSteps;
  }

  advance(dt: number): StepResult {
    if (!(dt > 0)) return { steps: 0, alpha: this.accumulator / this.step };
    this.accumulator += dt;
    let steps = Math.floor(this.accumulator / this.step + 1e-9);
    if (steps > this.maxSteps) {
      steps = this.maxSteps;
      this.accumulator = 0;
      return { steps, alpha: 0 };
    }
    this.accumulator -= steps * this.step;
    if (this.accumulator < 0) this.accumulator = 0;
    return { steps, alpha: this.accumulator / this.step };
  }

  reset(): void {
    this.accumulator = 0;
  }
}
