/**
 * 메뉴 배경 성능 표본(순수 로직): 재도 되는 프레임(부르는 쪽이 판단: 첫 화면 열기·화면 전환·미리보기·차 바꾸기·
 * 하늘 사진 올리기·상대 차 원본 받기 중이 아닌)의 rAF 간격 — 플레이어가 보는 프레임 간격 그대로 — 을 모아,
 * 목표 주기(화면 주기와 60fps 한 프레임 중 긴 것)를 놓친 간격의 비율을 낸다. 화면·브라우저 상한(30Hz 절전 모드·50Hz)에
 * 묶여 길어진 간격은 놓친 것으로 세지 않는다. 화면 주기는 첫 화면 가림막 아래 빈 프레임으로 잰다(src/app/framePeriod.ts PeriodSampler).
 * 해상도 자동 조절 단계가 바뀌면 덜 모은 표본을 버리고 자리 잡은 뒤 다시 모은다(조절이 먼저 나선다).
 * 시간도 rAF 간격으로 센다(게임 dt는 0.1초로 잘려 10fps 미만 PC에서 덜 센다). 판정은 src/app/qualityAdvice.ts.
 */
export const PROBE = {
  /** 조용해진 뒤 이만큼(초) 지나야 모은다(방금 끝난 전환·로딩의 꼬리를 빼려고). */
  warmup: 1,
  /** 이만큼(초) 모으면 끝. */
  window: 4,
  /** 판정에 쓰려면 적어도 이만큼(초). */
  minWindow: 2,
  /** 멈춤으로 보는 간격의 하한(ms): 이것과 평소 간격의 stallFactor배 중 큰 값보다 길면 멈춤(차종 원본 손질·탭 전환) → warmup부터 다시. */
  stallMs: 100,
  /** 평소 간격의 이만큼 배보다 길면 멈춤(늘 느린 PC는 간격이 길어도 멈춤이 아니다 — 그런 PC를 재려는 것). */
  stallFactor: 3,
  /** 평소 간격(조용한 프레임 간격의 이동 평균)이 이번 간격을 따라가는 비율(프레임당). */
  typicalRate: 0.1,
  /** 해상도 자동 조절 단계가 바뀐 뒤 이만큼(ms) 지나야 다시 모은다(바뀐 단계가 자리 잡게). */
  settleMs: 1000,
  /** 목표 주기의 이만큼 배보다 긴 간격 = 놓친 프레임(rAF 간격은 화면 주기 단위로 끊기므로 한 주기 이상 늦은 것). */
  missFactor: 1.4,
} as const;

/** 목표 주기의 하한(ms): 120Hz 화면이라도 60fps면 놓친 것이 아니다. */
const MIN_TARGET_MS = 1000 / 60;

/** 경계 비교 여유(초): 간격 합이 경계에 딱 맞을 때 반올림 오차로 한 프레임 밀리지 않게. */
const EPS = 1e-9;

export interface PerfReading {
  /** 표본 간격 중 놓친 프레임(목표 주기의 missFactor배보다 긴 간격)의 비율(0~1). */
  missRatio: number;
  /** 표본 간격 중앙값(ms, 측정 스크립트·참고용). */
  medianMs: number;
  /** 모은 시간(초). */
  seconds: number;
}

export function median(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const a = [...values].sort((x, y) => x - y);
  return a[a.length >> 1]!;
}

export class PerfProbe {
  /** 목표 주기(ms). 화면 주기를 모르면 Infinity(놓친 프레임이 없다고 본다 — 느리다고 하지 않는다). */
  private readonly target: number;
  private quietFor = 0;
  private collected = 0;
  /** 평소 간격(ms, 조용한 프레임의 이동 평균). 0 = 아직 없음. */
  private typical = 0;
  /** 해상도 단계가 마지막으로 바뀐 시각(ms). */
  private lastChange = -Infinity;
  private readonly interval: number[] = [];
  private done?: PerfReading;

  /** periodMs = 화면 주기(framePeriod.ts framePeriod, 모르면 Infinity). */
  constructor(periodMs: number) {
    this.target = Number.isFinite(periodMs) && periodMs > 0 ? Math.max(periodMs, MIN_TARGET_MS) : Infinity;
  }

  get complete(): boolean {
    return this.collected >= PROBE.window - EPS;
  }

  /** 한 프레임(직전 rAF 간격 ms — 시간도 이것으로 센다, 이 프레임의 rAF 시각 ms). 이 간격을 표본으로 썼으면 true. */
  tick(intervalMs: number, timeMs: number, quiet: boolean): boolean {
    if (this.complete) return false;
    if (!quiet) {
      this.quietFor = 0;
      return false;
    }
    // 간격이 없으면(첫 프레임) 시간을 세지 않고 쓰지도 않는다.
    if (!(intervalMs > 0)) return false;
    // 멈춤은 이 PC의 평소 간격에 견준다: 늘 10fps 미만인 PC도 재야 한다.
    const typical = this.typical > 0 ? this.typical : intervalMs;
    this.typical = typical + PROBE.typicalRate * (intervalMs - typical);
    if (intervalMs > Math.max(PROBE.stallMs, PROBE.stallFactor * typical)) {
      this.quietFor = 0;
      return false;
    }
    const seconds = intervalMs / 1000;
    // 이 프레임이 시작할 때 이미 warmup이 지났어야 쓴다(프레임 전체가 warmup 뒤).
    const quietBefore = this.quietFor;
    this.quietFor += seconds;
    if (quietBefore < PROBE.warmup - EPS) return false;
    // 해상도 단계를 바꾼 직후는 조용해도 쓰지 않는다(바뀐 단계가 자리 잡는 중).
    if (timeMs - this.lastChange < PROBE.settleMs) return false;
    this.collected += seconds;
    this.interval.push(intervalMs);
    return true;
  }

  /** 해상도 자동 조절 단계가 바뀌었다(창 크기 포함): 덜 모은 표본을 버리고 settleMs 뒤에 처음부터 다시 모은다. 다 모았으면 그대로. */
  levelChanged(timeMs: number): void {
    if (this.complete) return;
    this.lastChange = timeMs;
    this.quietFor = 0;
    this.collected = 0;
    this.interval.length = 0;
  }

  /** 끊겼다(레이스를 마치고 메뉴로 돌아옴): 모은 표본은 두고 warmup부터 다시. */
  interrupt(): void {
    this.quietFor = 0;
  }

  /** 판정할 값(덜 모았으면 없음). 다 모았으면 한 번만 계산한다. */
  reading(): PerfReading | undefined {
    if (this.done) return this.done;
    if (this.collected < PROBE.minWindow - EPS) return undefined;
    const limit = PROBE.missFactor * this.target;
    let missed = 0;
    for (const ms of this.interval) if (ms > limit) missed++;
    const r: PerfReading = { missRatio: missed / this.interval.length, medianMs: median(this.interval), seconds: this.collected };
    if (this.complete) this.done = r;
    return r;
  }
}
