/**
 * 메뉴 배경 성능 표본(순수 로직): 재도 되는 프레임(부르는 쪽이 판단: 첫 화면 열기·화면 전환·미리보기·차 바꾸기가 아닌)만
 * 모아 프레임 비용 중앙값을 낸다. GPU 시간이 있으면 GPU·CPU 중앙값 중 큰 값(화면 주사율에 묶이지 않아 여유까지 안다),
 * 없으면(사파리) rAF 간격 중앙값(주사율 상한에 묶인다 → 판정은 qualityAdvice가 보수적으로).
 * 표본을 쓰는 프레임만 GPU·CPU 시간을 잰다(tick이 true인 프레임).
 * 시간은 rAF 간격으로 센다(게임 dt는 0.1초로 잘려 10fps 미만 PC에서 덜 센다).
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
  /** GPU 표본이 이만큼 이상이면 GPU로 판정. */
  minGpuSamples: 30,
} as const;

/** 경계 비교 여유(초): 간격 합이 경계에 딱 맞을 때 반올림 오차로 한 프레임 밀리지 않게. */
const EPS = 1e-9;

export interface PerfReading {
  /** 프레임 비용 중앙값(ms). */
  frameMs: number;
  /** gpu: GPU·CPU 시간으로 잰 값. interval: rAF 간격(주사율 상한에 묶인다). */
  source: 'gpu' | 'interval';
  /** 모은 시간(초). */
  seconds: number;
}

export function median(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const a = [...values].sort((x, y) => x - y);
  return a[a.length >> 1]!;
}

export class PerfProbe {
  private quietFor = 0;
  private collected = 0;
  /** 평소 간격(ms, 조용한 프레임의 이동 평균). 0 = 아직 없음. */
  private typical = 0;
  private readonly cpu: number[] = [];
  private readonly gpu: number[] = [];
  private readonly interval: number[] = [];

  get complete(): boolean {
    return this.collected >= PROBE.window - EPS;
  }

  /** 한 프레임(직전 rAF 간격 ms — 시간도 이것으로 센다). 이 프레임을 표본으로 쓰면 true: 그 프레임의 CPU·GPU 시간을 재서 넣는다. */
  tick(intervalMs: number, quiet: boolean): boolean {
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
    this.collected += seconds;
    this.interval.push(intervalMs);
    return true;
  }

  addCpu(ms: number): void {
    this.cpu.push(ms);
  }

  addGpu(ms: number): void {
    this.gpu.push(ms);
  }

  /** 판정할 값(덜 모았으면 없음). */
  reading(): PerfReading | undefined {
    if (this.collected < PROBE.minWindow - EPS) return undefined;
    if (this.gpu.length >= PROBE.minGpuSamples) {
      return { frameMs: Math.max(median(this.gpu), median(this.cpu)), source: 'gpu', seconds: this.collected };
    }
    return { frameMs: median(this.interval), source: 'interval', seconds: this.collected };
  }
}
