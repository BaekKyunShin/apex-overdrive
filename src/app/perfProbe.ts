/**
 * 메뉴 배경 성능 표본(순수 로직): 재도 되는 프레임(부르는 쪽이 판단: 첫 화면 열기·화면 전환·미리보기·차 바꾸기가 아닌)만
 * 모아 프레임 비용 중앙값을 낸다. GPU 시간이 있으면 GPU·CPU 중앙값 중 큰 값(화면 주사율에 묶이지 않아 여유까지 안다),
 * 없으면(사파리) rAF 간격 중앙값(주사율 상한에 묶인다 → 판정은 qualityAdvice가 보수적으로).
 * 표본을 쓰는 프레임만 GPU·CPU 시간을 잰다(tick이 true인 프레임).
 */
export const PROBE = {
  /** 조용해진 뒤 이만큼(초) 지나야 모은다(방금 끝난 전환·로딩의 꼬리를 빼려고). */
  warmup: 1,
  /** 이만큼(초) 모으면 끝. */
  window: 4,
  /** 판정에 쓰려면 적어도 이만큼(초). */
  minWindow: 2,
  /** 이보다 긴 간격(ms)은 멈춤(차종 원본 손질·탭 전환): warmup부터 다시. */
  stallMs: 100,
  /** GPU 표본이 이만큼 이상이면 GPU로 판정. */
  minGpuSamples: 30,
} as const;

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
  private readonly cpu: number[] = [];
  private readonly gpu: number[] = [];
  private readonly interval: number[] = [];

  get complete(): boolean {
    return this.collected >= PROBE.window;
  }

  /** 한 프레임(dt초, 직전 rAF 간격 ms). 이 프레임을 표본으로 쓰면 true: 그 프레임의 CPU·GPU 시간을 재서 넣는다. */
  tick(dt: number, intervalMs: number, quiet: boolean): boolean {
    if (this.complete) return false;
    if (!quiet || intervalMs > PROBE.stallMs) {
      this.quietFor = 0;
      return false;
    }
    // 이 프레임이 시작할 때 이미 warmup이 지났어야 쓴다(프레임 전체가 warmup 뒤).
    const quietBefore = this.quietFor;
    this.quietFor += dt;
    if (quietBefore < PROBE.warmup) return false;
    this.collected += dt;
    if (intervalMs > 0) this.interval.push(intervalMs);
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
    if (this.collected < PROBE.minWindow) return undefined;
    if (this.gpu.length >= PROBE.minGpuSamples) {
      return { frameMs: Math.max(median(this.gpu), median(this.cpu)), source: 'gpu', seconds: this.collected };
    }
    return { frameMs: median(this.interval), source: 'interval', seconds: this.collected };
  }
}
