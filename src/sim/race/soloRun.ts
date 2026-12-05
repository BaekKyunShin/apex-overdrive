import { createContact, resolveWalls, type Contact } from '../collision/collision';
import type { Track } from '../track/track';
import type { Assists, DriverInput } from '../vehicle/types';
import type { Vehicle } from '../vehicle/vehicle';
import { RaceProgress } from './progress';

/** 물리 한 틱(초). Game의 고정 스텝과 같다. */
export const SOLO_STEP = 1 / 120;
/** 시간 차 표지 간격(m). 레이스 세션의 MARK와 같다. */
export const SOLO_MARK = 10;

export interface SoloRunEnv {
  track: Track;
  startS: number;
  gripScale: number;
  assists: Assists;
}

export interface SoloTick {
  /** 벽 충돌 충격량(N·s, 0 = 없음). 화면 효과용. */
  wall: number;
  /** 이 틱 시작에 트랙 복귀를 했는지(조작 기록에 남긴다). */
  recovered: boolean;
}

/**
 * 혼자 달리는 한 판(기록 도전): 출발 신호 뒤 틱마다 물리 → 벽 → 진행.
 * 진행·랩 시각·10m 표지를 틱 단위로 재서 같은 조작이면 같은 결과가 나온다.
 * Game과 (온라인 기록판의) 검증이 같은 이 코드를 돌린다.
 */
export class SoloRun {
  readonly vehicle: Vehicle;
  readonly progress: RaceProgress;
  readonly contact: Contact = createContact();
  /** 출발 신호 뒤 돈 틱 수. */
  ticks = 0;
  /** marks[k] = 출발선에서 k × 10m를 처음 지난 시각(ms, 틱 안에서 보간). */
  readonly marks: number[] = [];
  /** 한 바퀴 기록(ms). 결승선을 지나면 정해진다. */
  lapMs: number | undefined;
  private readonly env: SoloRunEnv;
  private recoverNext = false;
  private readonly result: SoloTick = { wall: 0, recovered: false };

  constructor(vehicle: Vehicle, env: SoloRunEnv) {
    this.vehicle = vehicle;
    this.env = env;
    this.progress = new RaceProgress(env.track.length, env.startS);
    this.progress.reset(vehicle.q.s);
  }

  get finished(): boolean {
    return this.lapMs !== undefined;
  }

  get timeMs(): number {
    return this.ticks * SOLO_STEP * 1000;
  }

  /** 트랙 복귀(R): 다음 틱 시작에 한다. */
  requestRecover(): void {
    this.recoverNext = true;
  }

  tick(input: DriverInput): SoloTick {
    const v = this.vehicle;
    const env = this.env;
    const r = this.result;
    r.recovered = this.recoverNext;
    if (this.recoverNext) {
      v.recover(env.track);
      this.recoverNext = false;
    }
    v.step(SOLO_STEP, input, { track: env.track, gripScale: env.gripScale, assists: env.assists, dragScale: 1 });
    r.wall = resolveWalls(v, env.track, this.contact);
    this.ticks++;
    if (this.lapMs === undefined) {
      const before = this.progress.distance;
      this.progress.update(v.q.s, SOLO_STEP);
      this.pushMarks(before);
      if (this.progress.lapDone) this.lapMs = this.progress.lastLapMs;
    }
    return r;
  }

  private pushMarks(before: number): void {
    const after = this.progress.distance;
    const t1 = this.timeMs;
    const t0 = t1 - SOLO_STEP * 1000;
    while (after >= this.marks.length * SOLO_MARK) {
      const at = this.marks.length * SOLO_MARK;
      const f = after > before ? Math.min(1, Math.max(0, (at - before) / (after - before))) : 1;
      this.marks.push(t0 + (t1 - t0) * f);
    }
  }
}
