import type { QualityLevel } from '../core/quality';

/**
 * AI 차 거리 단계: 카메라 가까이 있는 몇 대만 원본 텍스처 모델(가까운 버전)로, 나머지는 정점에 구운 가벼운 버전으로 그린다.
 * - enter 안으로 들어오면 가까운 버전, exit 밖으로 나가면 가벼운 버전(그 사이는 지금 상태 유지 → 경계에서 깜빡이지 않음)
 * - 최대 max대: 가까운 차부터, 이미 가까운 차는 margin만큼 유리하게 쳐서 비슷한 거리의 차끼리 자리를 주고받지 않게
 */
export interface LodPolicy {
  /** 이 거리(m) 안이면 가까운 버전이 될 수 있다. */
  enter: number;
  /** 이미 가까운 차는 이 거리(m)까지 유지. */
  exit: number;
  /** 동시에 가까운 버전으로 그릴 최대 대수. */
  max: number;
  /** 자리다툼에서 이미 가까운 차에 주는 여유(m). */
  margin: number;
}

const TABLE: Record<QualityLevel, LodPolicy> = {
  low: { enter: 0, exit: 0, max: 0, margin: 0 },
  medium: { enter: 26, exit: 34, max: 2, margin: 4 },
  high: { enter: 30, exit: 38, max: 3, margin: 4 },
};

export function lodPolicy(level: QualityLevel): LodPolicy {
  return { ...TABLE[level] };
}

const order: number[] = [];
const score: number[] = [];

/** 거리(dist)·지금 상태(current) → 다음 상태. out을 주면 거기에 채운다(current와 같은 배열이어도 된다). */
export function selectNear(dist: readonly number[], current: readonly boolean[], p: LodPolicy, out: boolean[] = []): boolean[] {
  const n = dist.length;
  order.length = 0;
  score.length = n;
  for (let i = 0; i < n; i++) {
    // 지금 상태를 먼저 읽는다: out이 current와 같은 배열이면 덮어쓰기 전에 읽어야 한다.
    const was = current[i] === true;
    const d = dist[i]!;
    if (p.max > 0 && d <= (was ? p.exit : p.enter)) {
      score[i] = was ? d - p.margin : d;
      order.push(i);
    }
  }
  order.sort((a, b) => score[a]! - score[b]! || a - b);
  out.length = n;
  out.fill(false);
  for (let k = 0; k < Math.min(p.max, order.length); k++) out[order[k]!] = true;
  return out;
}
