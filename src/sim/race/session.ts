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
      return { ...d, progress };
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
      if (e.progress.lapsDone >= this.laps) {
        e.finishedAtMs = this.timeMs;
        if (e.isPlayer) this.phase = 'finished';
      }
    }
  }

  standings(): Standing[] {
    return standings(this.entrants.map((e) => ({ id: e.id, distance: e.progress.distance, finishedAtMs: e.finishedAtMs })));
  }

  positionOf(id: string): number {
    return this.standings().find((r) => r.id === id)?.position ?? 0;
  }
}
