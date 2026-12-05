import { MARK_M } from '../step';
import { RaceProgress } from './progress';
import { standings, type Standing } from './standings';

export type RacePhase = 'countdown' | 'racing' | 'finished';

export interface EntrantDef {
  id: string;
  isPlayer: boolean;
  /** 지금 트랙 위치 s(m). */
  s: () => number;
}

export interface Entrant extends EntrantDef {
  progress: RaceProgress;
  finishedAtMs?: number;
  /** 달린 거리 MARK_M(m)마다 처음 지난 레이스 시각(ms). 선두와의 시간 차 계산용. */
  marks: number[];
}

export interface SessionOptions {
  /** 신호등 5개가 다 켜질 때까지(초). */
  countdownSeconds?: number;
  /** 다 켜진 뒤 꺼질 때까지(초). 실제 레이스처럼 무작위로 주면 출발 타이밍을 외울 수 없다. */
  holdSeconds?: number;
}

/** 출발 그리드: 출발선 뒤로 두 줄 엇갈림, 한 칸 8m. lateral은 도로 중심에서(왼쪽 +). */
export function gridSlots(n: number, startS: number, length: number, lateral = 3): { s: number; lateral: number }[] {
  return Array.from({ length: n }, (_, k) => ({
    s: ((((startS - 6 - k * 8) % length) + length) % length),
    lateral: k % 2 === 0 ? -lateral : lateral,
  }));
}

/**
 * 레이스 한 판: 신호등 카운트다운 → 경주(체크포인트·랩·순위) → 플레이어 완주로 끝.
 * 차 물리는 밖에서 돌리고, 세션은 위치를 읽어 진행·순위만 관리한다.
 */
export class RaceSession {
  phase: RacePhase = 'countdown';
  lightsOn = 0;
  /** 출발 신호 뒤 경과 시간(ms). */
  timeMs = 0;
  readonly entrants: Entrant[];
  readonly laps: number;
  private clock = 0;
  private readonly countdown: number;
  private readonly hold: number;

  constructor(length: number, startS: number, laps: number, defs: readonly EntrantDef[], opts: SessionOptions = {}) {
    this.laps = laps;
    this.countdown = opts.countdownSeconds ?? 5;
    this.hold = opts.holdSeconds ?? 0.6;
    this.entrants = defs.map((d) => {
      const progress = new RaceProgress(length, startS);
      progress.reset(d.s());
      return { ...d, progress, marks: [] };
    });
  }

  get canDrive(): boolean {
    return this.phase !== 'countdown';
  }

  update(dt: number): void {
    if (this.phase === 'countdown') {
      this.clock += dt;
      const step = this.countdown / 5;
      this.lightsOn = Math.min(5, Math.floor(this.clock / step + 1e-9));
      if (this.clock >= this.countdown + this.hold) {
        // 남은 시간은 경주 시간으로 넘긴다.
        const over = this.clock - this.countdown - this.hold;
        this.phase = 'racing';
        this.lightsOn = 0;
        this.advance(over);
      }
      return;
    }
    this.advance(dt);
  }

  private advance(dt: number): void {
    this.timeMs += dt * 1000;
    for (const e of this.entrants) {
      if (e.finishedAtMs !== undefined) continue;
      e.progress.update(e.s(), dt);
      while (e.progress.distance >= e.marks.length * MARK_M) e.marks.push(this.timeMs);
      if (e.progress.lapsDone >= this.laps) {
        e.finishedAtMs = this.timeMs;
        if (e.isPlayer) this.phase = 'finished';
      }
    }
  }

  /**
   * 플레이어를 지금 완주시킨다(atMs = 완주 시각). 기록 도전은 랩을 Infinity로 두어 세션이 스스로 끝나지 않고,
   * 틱 단위로 잰 SoloRun의 랩 시각으로 여기서 끝낸다. 이미 끝났으면 아무것도 하지 않는다.
   */
  finishPlayer(atMs: number): void {
    const me = this.entrants.find((e) => e.isPlayer);
    if (!me || me.finishedAtMs !== undefined) return;
    me.finishedAtMs = atMs;
    this.phase = 'finished';
  }

  standings(): Standing[] {
    return standings(this.entrants.map((e) => ({ id: e.id, distance: e.progress.distance, finishedAtMs: e.finishedAtMs })));
  }

  /** 선두와의 시간 차(ms): 이 차가 지금 있는 지점을 선두가 지난 시각과 지금의 차. 선두면 0. */
  gapToLeaderMs(id: string): number | undefined {
    const order = this.standings();
    const leader = this.entrants.find((e) => e.id === order[0]?.id);
    const me = this.entrants.find((e) => e.id === id);
    if (!leader || !me) return undefined;
    if (leader === me) return 0;
    const k = me.progress.distance / MARK_M;
    if (k < 0 || leader.marks.length === 0) return undefined;
    const i = Math.min(leader.marks.length - 1, Math.floor(k));
    const j = Math.min(leader.marks.length - 1, i + 1);
    const at = leader.marks[i]! + (leader.marks[j]! - leader.marks[i]!) * (k - Math.floor(k));
    const now = me.finishedAtMs ?? this.timeMs;
    return Math.max(0, now - at);
  }

  /** k번째 섹터의 전체(모든 차) 최고 기록(ms). */
  bestSectorMs(k: number): number | undefined {
    let best: number | undefined;
    for (const e of this.entrants) {
      const t = e.progress.bestSectorsMs[k];
      if (t !== undefined && (best === undefined || t < best)) best = t;
    }
    return best;
  }

  positionOf(id: string): number {
    return this.standings().find((r) => r.id === id)?.position ?? 0;
  }
}
