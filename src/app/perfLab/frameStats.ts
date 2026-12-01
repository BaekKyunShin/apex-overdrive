/**
 * 성능 실험실(개발·측정 빌드 전용) 통계: 프레임 간격 요약, 튀는 프레임의 주기, 원인 후보와의 겹침, 켜고 끈 비교.
 * 순수 함수 — 브라우저 쪽(perfLab.ts)과 측정 스크립트(scripts/perf)가 같이 쓴다.
 */

export interface Summary {
  n: number;
  mean: number;
  median: number;
  p95: number;
  p99: number;
  max: number;
}

function sorted(values: ArrayLike<number>): number[] {
  return Array.from(values).sort((a, b) => a - b);
}

function rank(s: readonly number[], q: number): number {
  return s[Math.min(s.length - 1, Math.max(0, Math.ceil(q * s.length) - 1))]!;
}

function median(s: readonly number[]): number {
  const n = s.length;
  if (n === 0) return 0;
  return n % 2 ? s[(n - 1) / 2]! : (s[n / 2 - 1]! + s[n / 2]!) / 2;
}

export function summarize(values: ArrayLike<number>): Summary {
  const s = sorted(values);
  const n = s.length;
  if (n === 0) return { n: 0, mean: 0, median: 0, p95: 0, p99: 0, max: 0 };
  let sum = 0;
  for (const v of s) sum += v;
  return { n, mean: sum / n, median: median(s), p95: rank(s, 0.95), p99: rank(s, 0.99), max: s[n - 1]! };
}

export interface SpikeReport {
  /** 튐 기준(ms) = 배수 × 중앙값. */
  threshold: number;
  count: number;
  /** 튄 프레임 비율. */
  rate: number;
  /** 이웃한 튐 사이 프레임 수 중 가장 흔한 값(없으면 0)과 그 몫. */
  period: number;
  periodShare: number;
  /** 튄 프레임이 중앙값보다 더 쓴 시간이 전체 시간에서 차지하는 몫. */
  excessShare: number;
  /** 튄 프레임 번호. */
  indices: number[];
}

/** 간격이 중앙값의 factor배를 넘는 프레임을 튐으로 보고 주기와 몫을 낸다. */
export function spikeReport(intervals: ArrayLike<number>, factor: number): SpikeReport {
  const med = median(sorted(intervals));
  const threshold = factor * med;
  const indices: number[] = [];
  let total = 0;
  let excess = 0;
  for (let i = 0; i < intervals.length; i++) {
    const v = intervals[i]!;
    total += v;
    if (v > threshold) {
      indices.push(i);
      excess += v - med;
    }
  }
  const gaps = new Map<number, number>();
  for (let k = 1; k < indices.length; k++) {
    const g = indices[k]! - indices[k - 1]!;
    gaps.set(g, (gaps.get(g) ?? 0) + 1);
  }
  let period = 0;
  let best = 0;
  for (const [g, c] of gaps) {
    if (c > best || (c === best && g < period)) {
      best = c;
      period = g;
    }
  }
  const n = intervals.length;
  return {
    threshold,
    count: indices.length,
    rate: n ? indices.length / n : 0,
    period,
    periodShare: indices.length > 1 ? best / (indices.length - 1) : 0,
    excessShare: total > 0 ? excess / total : 0,
    indices,
  };
}

export interface MarkerLift {
  /** 표시가 있는 프레임 중 튄 비율. */
  withMarker: number;
  /** 표시가 없는 프레임 중 튄 비율. */
  without: number;
  markedFrames: number;
}

/** 원인 후보(그 프레임에 일어난 일) 표시와 튐이 겹치는 정도. */
export function markerLift(spikes: ArrayLike<boolean>, marker: ArrayLike<boolean>): MarkerLift {
  let m = 0;
  let ms = 0;
  let u = 0;
  let us = 0;
  const n = Math.min(spikes.length, marker.length);
  for (let i = 0; i < n; i++) {
    if (marker[i]) {
      m++;
      if (spikes[i]) ms++;
    } else {
      u++;
      if (spikes[i]) us++;
    }
  }
  return { withMarker: m ? ms / m : 0, without: u ? us / u : 0, markedFrames: m };
}

export interface AbResult {
  on: Summary;
  off: Summary;
  /** 끄면 줄어드는 평균 간격(ms). */
  saved: number;
  savedMedian: number;
  /** 켠 쪽 평균에서 차지하는 몫. */
  share: number;
  /** 평균 차이의 표준 오차(ms). */
  stderr: number;
}

function variance(values: readonly number[], mean: number): number {
  if (values.length < 2) return 0;
  let s = 0;
  for (const v of values) s += (v - mean) ** 2;
  return s / (values.length - 1);
}

/** 같은 구간을 번갈아 켜고 끈 프레임 간격 비교. */
export function compareAb(on: readonly number[], off: readonly number[]): AbResult {
  const a = summarize(on);
  const b = summarize(off);
  const saved = a.mean - b.mean;
  const se = Math.sqrt((a.n ? variance(on, a.mean) / a.n : 0) + (b.n ? variance(off, b.mean) / b.n : 0));
  return { on: a, off: b, saved, savedMedian: a.median - b.median, share: a.mean > 0 ? saved / a.mean : 0, stderr: se };
}
