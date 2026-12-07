import { createContact, resolveWalls, type Contact } from '../collision/collision';
import { MARK_M, SIM_STEP } from '../step';
import type { Track } from '../track/track';
import type { Assists, DriverInput } from '../vehicle/types';
import type { Vehicle } from '../vehicle/vehicle';
import { DriftScore, driftNitro, type DriftEvent } from './drift';
import { RaceProgress } from './progress';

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
  /** 이 틱에 확정된 드리프트 점수(0 = 없음). 부스트는 tick이 이미 채웠다. */
  banked: number;
  /** 이 틱에 드리프트가 확정·실패했으면 그 내용(HUD·소리용), 아니면 null. */
  driftEvent: DriftEvent | null;
}

/**
 * 혼자 달리는 한 판(기록 도전): 출발 신호 뒤 틱마다 복귀 → 물리 → 벽 → 드리프트 점수(부스트 충전) → 진행.
 * 진행·랩 시각·10m 표지를 틱 단위로 재서 같은 조작이면 같은 결과가 나온다.
 * Game과 (온라인 기록판의) 검증이 같은 이 코드를 돌린다.
 *
 * 원칙: 차 상태는 SoloRun.tick만 바꾼다. 기록 도전 중 Game은 차(위치·속도·부스트 게이지 등)를 직접 건드리지 않는다 —
 * 건드리면 조작 기록만으로 같은 주행이 다시 나오지 않는다. 트랙 복귀도 requestRecover로 다음 틱에 맡긴다.
 * 환경(그립·보조)은 만들 때 복사해 두어 도중에 바뀌지 않는다.
 */
export class SoloRun {
  readonly vehicle: Vehicle;
  readonly progress: RaceProgress;
  readonly contact: Contact = createContact();
  /** 드리프트 점수: 확정되면 같은 틱에 부스트를 채운다(Game의 레이스와 같은 공식). */
  readonly drift = new DriftScore();
  /** 출발 신호 뒤 돈 틱 수. */
  ticks = 0;
  /** marks[k] = 출발선에서 k × 10m를 처음 지난 시각(ms, 틱 안에서 보간). */
  readonly marks: number[] = [];
  /** 한 바퀴 기록(ms). 결승선을 지나면 정해진다. */
  lapMs: number | undefined;
  private readonly env: SoloRunEnv;
  private recoverNext = false;
  private readonly result: SoloTick = { wall: 0, recovered: false, banked: 0, driftEvent: null };

  constructor(vehicle: Vehicle, env: SoloRunEnv) {
    this.vehicle = vehicle;
    this.env = { ...env, assists: { ...env.assists } };
    this.progress = new RaceProgress(env.track.length, env.startS);
    this.progress.reset(vehicle.q.s);
  }

  get finished(): boolean {
    return this.lapMs !== undefined;
  }

  get timeMs(): number {
    return this.ticks * SIM_STEP * 1000;
  }

  /** 트랙 복귀(R): 다음 틱 시작에 한다. */
  requestRecover(): void {
    this.recoverNext = true;
  }

  /** 한 틱(SIM_STEP초)을 돈다. 돌려주는 객체는 다시 쓴다 — 다음 tick이 덮어쓰니 필요한 값은 바로 읽는다. */
  tick(input: DriverInput): SoloTick {
    const v = this.vehicle;
    const env = this.env;
    const r = this.result;
    r.recovered = this.recoverNext;
    if (this.recoverNext) {
      v.recover(env.track);
      this.recoverNext = false;
    }
    v.step(SIM_STEP, input, { track: env.track, gripScale: env.gripScale, assists: env.assists, dragScale: 1 });
    r.wall = resolveWalls(v, env.track, this.contact);
    const banked = this.drift.update(SIM_STEP, v.bodySlipAngle, Math.abs(v.speed), r.wall > 0);
    if (banked > 0) v.nitro = Math.min(1, v.nitro + driftNitro(banked));
    r.banked = banked;
    r.driftEvent = this.drift.lastEvent;
    this.ticks++;
    if (this.lapMs === undefined) {
      const before = this.progress.distance;
      this.progress.update(v.q.s, SIM_STEP);
      this.pushMarks(before);
      if (this.progress.lapDone) this.lapMs = this.progress.lastLapMs;
    }
    return r;
  }

  private pushMarks(before: number): void {
    const after = this.progress.distance;
    const t1 = this.timeMs;
    const t0 = t1 - SIM_STEP * 1000;
    while (after >= this.marks.length * MARK_M) {
      const at = this.marks.length * MARK_M;
      const f = after > before ? Math.min(1, Math.max(0, (at - before) / (after - before))) : 1;
      this.marks.push(t0 + (t1 - t0) * f);
    }
  }
}
