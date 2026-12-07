const MIN_ANGLE = 12 * (Math.PI / 180);
const MIN_SPEED = 12;
const END_GRACE = 0.6;
const COMBO_STEP = 2;
const MAX_COMBO = 5;

/** 드리프트 한 번이 끝난 순간: 확정(banked)됐거나 벽에 부딪혀 잃었다(failed). */
export interface DriftEvent {
  kind: 'banked' | 'failed';
  /** 확정됐거나 잃은 점수. */
  points: number;
  /** 그때의 배수. */
  combo: number;
}

/**
 * 드리프트 점수: 미끄럼각(도) × 속도(m/s) × 배수로 쌓고, 2초 이어질 때마다 배수 +1(최대 ×5).
 * 0.6초 넘게 끊기면 확정(니트로 충전용으로 돌려줌), 드리프트 중 벽에 부딪히면 잃는다.
 */
export class DriftScore {
  /** 진행 중인 드리프트 점수. */
  points = 0;
  /** 확정된 총점. */
  total = 0;
  combo = 1;
  /** 이번 스텝에 점수가 쌓였는지(미끄러지는 중). */
  sliding = false;
  /** 직전 update에서 드리프트가 확정·실패했으면 그 내용, 아니면 null. */
  lastEvent: DriftEvent | null = null;
  private time = 0;
  private gap = 0;

  get active(): boolean {
    return this.points > 0;
  }

  /** 이번 드리프트가 이어진 시간(초). */
  get duration(): number {
    return this.time;
  }

  /** 다음 배수까지의 진행도(0~1). 최대 배수면 1. */
  get comboProgress(): number {
    if (this.combo >= MAX_COMBO) return 1;
    return Math.min(1, Math.max(0, this.time / COMBO_STEP - (this.combo - 1)));
  }

  /** 확정까지 남은 여유(1 = 미끄러지는 중 → 0 = 곧 확정). 드리프트가 없으면 0. */
  get grace(): number {
    return this.points > 0 ? Math.max(0, 1 - this.gap / END_GRACE) : 0;
  }

  /** 이번 스텝에 확정된 점수를 돌려준다(없으면 0). */
  update(dt: number, slipAngle: number, speed: number, wallHit: boolean): number {
    this.lastEvent = null;
    this.sliding = false;
    const angle = Math.abs(slipAngle);
    if (wallHit && this.points > 0) {
      this.lastEvent = { kind: 'failed', points: Math.round(this.points), combo: this.combo };
      this.reset();
      return 0;
    }
    if (angle > MIN_ANGLE && speed > MIN_SPEED && angle < Math.PI / 2) {
      this.sliding = true;
      this.gap = 0;
      this.time += dt;
      this.combo = Math.min(MAX_COMBO, 1 + Math.floor(this.time / COMBO_STEP));
      this.points += (angle * 180) / Math.PI * speed * 0.1 * this.combo * dt;
      return 0;
    }
    if (this.points <= 0) return 0;
    this.gap += dt;
    if (this.gap < END_GRACE) return 0;
    const banked = Math.round(this.points);
    this.total += banked;
    this.lastEvent = { kind: 'banked', points: banked, combo: this.combo };
    this.reset();
    return banked;
  }

  private reset(): void {
    this.points = 0;
    this.combo = 1;
    this.time = 0;
    this.gap = 0;
  }
}

/** 드리프트 확정 니트로 보너스(탱크 비율): 확정 점수에 비례, 5000점이 탱크 하나. */
export function driftNitro(points: number): number {
  return points / 5000;
}
