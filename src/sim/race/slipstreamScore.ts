/** 이 세기 이상이어야 슬립스트림을 타는 것으로 친다. */
const MIN_FACTOR = 0.15;
/** 이 시간(초) 넘게 빠져 있어야 끝난 것으로 본다(원뿔 가장자리 들락날락은 한 번으로). */
const END_GAP = 1;
/** 이보다 짧게(초) 탔으면 점수가 없다. */
const MIN_TIME = 1.5;
/** 세기 1로 1초 탈 때의 점수. */
const RATE = 300;
/** 한 번 탈 때 점수 상한: 따라가기만 해서 크게 벌지 못하게. */
const MAX_POINTS = 600;
/** 확정한 뒤 다시 쌓기까지 쉬는 시간(초): 들락날락으로 체인 배수를 불리지 못하게. */
const REST = 3;

/**
 * 슬립스트림 기술 점수: 앞차 뒤에 붙어 탄 시간 × 세기로 쌓고(상한 있음), 빠져나오면 확정해 스킬 체인에 잇는다.
 */
export class SlipstreamScore {
  /** 지금 타는 중(잠깐 빠진 여유 포함). */
  active = false;
  /** 진행 중인 점수. */
  points = 0;
  /** 이번에 탄 시간(초). */
  time = 0;
  private gap = 0;
  private rest = 0;

  /** 매 프레임. 확정된 점수를 돌려준다(없으면 0). */
  update(dt: number, factor: number): number {
    if (this.rest > 0) {
      this.rest = Math.max(0, this.rest - dt);
      return 0;
    }
    if (factor >= MIN_FACTOR) {
      this.active = true;
      this.gap = 0;
      this.time += dt;
      this.points = Math.min(MAX_POINTS, this.points + RATE * factor * dt);
      return 0;
    }
    if (!this.active) return 0;
    this.gap += dt;
    if (this.gap < END_GAP) return 0;
    return this.end();
  }

  /** 지금 바로 끝내고 확정한 점수를 돌려준다(빠져나와 앞지른 순간 등). 짧았으면 0. */
  end(): number {
    if (!this.active) return 0;
    const banked = this.time >= MIN_TIME ? Math.round(this.points / 10) * 10 : 0;
    this.reset();
    if (banked > 0) this.rest = REST;
    return banked;
  }

  reset(): void {
    this.active = false;
    this.points = 0;
    this.time = 0;
    this.gap = 0;
    this.rest = 0;
  }
}
