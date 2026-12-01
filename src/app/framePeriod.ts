/**
 * 화면 주기: 빈 프레임(장면을 그리지 않는 rAF)의 간격으로 이 화면·브라우저가 허락하는 가장 짧은 프레임 주기를 잰다
 * (60Hz 16.7 · 120Hz 8.3 · 50Hz 20 · 절전 모드의 30fps 상한 33.3ms). Game이 첫 화면 가림막이 다 덮인 동안 잰다(PeriodSampler).
 * 저사양 판정은 이 주기에 견준다(src/app/qualityAdvice.ts): 상한 때문에 느린 것은 PC가 느린 것이 아니다.
 *
 * 가장 짧은 간격 하나를 쓰면 안 된다: WebKit의 rAF 시각은 수직 동기 시각이 아니라 렌더 갱신을 시작한 시각이라,
 * 늦은 프레임 다음에 제때 온 프레임의 간격은 실제 주기보다 짧다(30fps 상한에서 45 → 21.6). 그 값을 주기로 쓰면
 * 평소의 33.3ms 간격이 모두 느린 프레임이 되어 빠른 맥에 안내가 뜬다. 그래서 비슷한 간격이 여럿(PERIOD.minCount) 모인 값만 주기로 본다.
 * 에셋을 받느라 멈칫한 간격(크롬은 주기의 배수)이 더 많아도, 그중 가장 짧은 묶음을 고르므로 괜찮다.
 */
export const PERIOD = {
  /** 이만큼(비율) 안의 간격을 같은 묶음으로 본다(v의 ±12%: 60Hz 약 ±2ms). */
  tolerance: 0.12,
  /** 묶음에 이만큼(개) 이상 모여야 주기로 본다(우연히 한두 번 짧은 간격은 주기가 아니다). */
  minCount: 3,
} as const;

/**
 * 간격들(ms)에서 화면 주기: 자기 ±12% 안(자기 포함)에 간격이 셋 이상 있는 가장 짧은 간격 값.
 * 그런 값이 없으면 Infinity(모름 → 느리다고 하지 않는다). 0 이하·NaN 간격은 무시한다.
 */
export function framePeriod(intervals: readonly number[]): number {
  let best = Infinity;
  for (const v of intervals) {
    if (!(v > 0) || v >= best) continue;
    const lo = (1 - PERIOD.tolerance) * v;
    const hi = (1 + PERIOD.tolerance) * v;
    let n = 0;
    for (const w of intervals) if (w >= lo && w <= hi) n++;
    if (n >= PERIOD.minCount) best = v;
  }
  return best;
}

/**
 * 화면 주기 재기 순서(Game이 첫 화면 가림막 아래에서 매 프레임 부른다):
 * 1) 가림막이 덮인 첫 프레임은 그린다(처음 그릴 때의 셰이더 컴파일이 원래대로 에셋을 받는 동안 끝나게 — 늦추면 첫 화면이 늦게 열린다).
 *    그 프레임 뒤의 간격엔 그리기 비용이 섞이므로 시각을 쓰지 않는다.
 * 2) 다음 frames개 프레임의 rAF 시각을 모은다. 마지막 것을 뺀 frames - 1개는 장면을 그리지 않는다(간격이 그리기 비용이 아니라
 *    화면 주기가 되게 — 가려져 있어 보이지 않는다). 시각 frames개 = 간격 frames - 1개.
 * 3) 다 모았거나 그 전에 가림막이 걷히기 시작하면 모은 간격으로 주기를 낸다(framePeriod, 비슷한 간격이 셋 미만이면 Infinity).
 */
export class PeriodSampler {
  /** 다 쟀으면 화면 주기(ms, 모르면 Infinity). 재는 중이면 undefined. */
  period?: number;
  private readonly frames: number;
  private readonly times: number[] = [];
  private drawn = false;

  /** frames = 시각을 모을 프레임 수. */
  constructor(frames: number) {
    this.frames = frames;
  }

  /** 한 프레임(rAF 시각 ms, 첫 화면 가림막이 아직 다 덮여 준비를 기다리는가). 이번 프레임에 장면을 그리면 true. */
  frame(time: number, covered: boolean): boolean {
    if (this.period !== undefined) return true;
    if (covered) {
      if (!this.drawn) {
        this.drawn = true;
        return true;
      }
      this.times.push(time);
      if (this.times.length < this.frames) return false;
    }
    const intervals: number[] = [];
    for (let i = 1; i < this.times.length; i++) intervals.push(this.times[i]! - this.times[i - 1]!);
    this.period = framePeriod(intervals);
    return true;
  }
}
