const MIN_ANGLE = 12 * (Math.PI / 180);
const MIN_SPEED = 12;
const END_GRACE = 0.6;
const COMBO_STEP = 2;
const MAX_COMBO = 5;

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
  private time = 0;
  private gap = 0;

  get active(): boolean {
    return this.points > 0;
  }

  /** 이번 스텝에 확정된 점수를 돌려준다(없으면 0). */
  update(dt: number, slipAngle: number, speed: number, wallHit: boolean): number {
    const angle = Math.abs(slipAngle);
    if (wallHit && this.points > 0) {
      this.reset();
      return 0;
    }
    if (angle > MIN_ANGLE && speed > MIN_SPEED && angle < Math.PI / 2) {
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
