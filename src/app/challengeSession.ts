import { fromBase64, toBase64 } from '../core/base64';
import { surfaceOf } from '../data/challenge';
import type { TimeOfDay, Weather } from '../data/conditions';
import type { GhostEntry, GhostStore, SubmitResult } from '../save/ghostStore';
import { decodeMarks, decodeMotion, encodeInputs, encodeMarks, encodeMotion } from '../sim/race/ghostCodec';
import { GhostPlayback } from '../sim/race/ghostPlayback';
import { GhostRecorder } from '../sim/race/ghostRecorder';
import { SoloRun, type SoloRunEnv, type SoloTick } from '../sim/race/soloRun';
import type { AssistLevel } from '../sim/vehicle/assistLevels';
import type { DriverInput } from '../sim/vehicle/types';
import type { Vehicle } from '../sim/vehicle/vehicle';
import { SIM_VERSION } from '../sim/version';
import { outcomeView, type OutcomeView } from './challengeOutcome';

/** 기록 도전 한 판의 조건(기록에 그대로 남는다). env의 그립·보조는 이 날씨·보조 단계와 맞춰 넘긴다. */
export interface ChallengeSetup {
  carId: string;
  paint: number;
  trackId: string;
  timeOfDay: TimeOfDay;
  weather: Weather;
  assists: AssistLevel;
}

/** 출발 자리: 트랙 진행거리 s·횡오프셋(그리드 첫 칸). */
export interface ChallengeStart {
  s: number;
  lateral: number;
}

export interface ChallengeOptions {
  /** 조작 기록을 남기는가(기본 참). 자동 주행 판은 매 틱 조작이 바뀌어 한 바퀴 30만 자가 넘는다 → 거짓(빈 문자열 = 검증 불가 기록). */
  keepInputs?: boolean;
}

export interface ChallengeFinish {
  result: SubmitResult;
  view: OutcomeView;
  entry: GhostEntry;
  /** 저장소가 기록을 받았는지(저장소를 못 쓰면 메모리에만 둔 경우도 참 — `store.persistent`). 거짓이면 모양이 틀린 기록이라 버렸다. */
  saved: boolean;
}

function playbackOf(e: GhostEntry): GhostPlayback {
  return new GhostPlayback(decodeMotion(fromBase64(e.motion)), decodeMarks(fromBase64(e.marks)), e.lapMs);
}

/**
 * 기록 도전 한 판 묶음: SoloRun(이번 판) · 기록기 · 목표 재생 · 저장을 묶는다. Game이 부르는 접착부(three 없음).
 * 다시 시작은 장면을 다시 짓지 않고 reset으로 차와 판만 새로 한다.
 */
export class ChallengeSession {
  /** 이번 판(다시 시작마다 새로). */
  run: SoloRun;
  /**
   * 겨루는 기록(없으면 첫 판). 신기록을 내면 finish가 바로 이번 주행으로 바꾼다 →
   * 반투명한 차는 판을 준비할 때(생성·reset 뒤) 이것으로 바꿔 그린다(끝난 판의 감속 주행 동안에는 겨룬 차를 그대로 둔다).
   */
  target: GhostPlayback | undefined;
  targetEntry: GhostEntry | undefined;
  /** 이 페이지에서 바로 전 시도의 시각(타워 「직전」). */
  previousMs: number | undefined;
  /** 이 페이지에서 끝낸 판 수(큰 조작 안내는 0일 때만). */
  attempts = 0;
  private readonly store: GhostStore;
  private readonly setup: ChallengeSetup;
  private readonly env: SoloRunEnv;
  private readonly vehicle: Vehicle;
  private readonly start: ChallengeStart;
  private readonly keepInputs: boolean;
  private readonly recorder = new GhostRecorder();
  /** 이번 판이 겨루는 기록(판을 준비할 때의 target): finish가 target을 바꿔도 끝난 판의 시간 차는 이것으로 잰다. */
  private against: GhostPlayback | undefined;
  /** 이번 판을 낸 결과(같은 판에 두 번 내지 않는다). */
  private outcome: ChallengeFinish | undefined;

  /** 저장소에서 칸(트랙 × 노면)의 최고 기록을 목표로 풀고, 첫 판을 준비한다(차를 출발 자리에 세운다). */
  constructor(store: GhostStore, setup: ChallengeSetup, env: SoloRunEnv, vehicle: Vehicle, start: ChallengeStart, options: ChallengeOptions = {}) {
    this.store = store;
    this.setup = { ...setup };
    this.env = { ...env, assists: { ...env.assists } };
    this.vehicle = vehicle;
    this.start = { ...start };
    this.keepInputs = options.keepInputs ?? true;
    const best = store.slot(setup.trackId, surfaceOf(setup.weather))?.best;
    if (best) {
      try {
        this.target = playbackOf(best);
        this.targetEntry = best;
      } catch {
        // 손상된 기록(모양은 맞는데 바이트가 깨졌다): 목표 없이 겨룬다.
      }
    }
    this.run = this.prepare();
  }

  /** 차를 출발 자리에 세우고 새 판을 준비한다(다시 시작). 부스트 게이지까지 새 차와 같게 되돌린다. */
  reset(): void {
    this.run = this.prepare();
  }

  private prepare(): SoloRun {
    this.vehicle.placeAt(this.env.track, this.start.s, this.start.lateral);
    this.vehicle.nitro = 1;
    const run = new SoloRun(this.vehicle, this.env);
    this.recorder.begin(run);
    this.against = this.target;
    this.outcome = undefined;
    return run;
  }

  /** 출발 신호 뒤 한 틱: run.tick + 기록(결승선을 지난 틱까지만 — 뒤 감속 주행은 남기지 않는다). 돌려준 SoloTick은 다음 틱이 덮어쓴다. */
  tick(input: DriverInput): SoloTick {
    const run = this.run;
    const recording = !run.finished;
    const r = run.tick(input);
    if (recording) this.recorder.onTick(run, input, r);
    return r;
  }

  /**
   * 지금 시간 차(ms, 음수 = 앞섬): 마지막으로 지난 10m 표지에서 이번 판과 목표의 시각 차.
   * 양쪽 다 같은 SoloRun 코드가 남긴 표지라 똑같이 달리면 정확히 0이다(표지 사이를 보간하면 정지 출발 직후 수십 ms 어긋난다).
   * 표지마다 바뀌어(빠를 때 1초에 여러 번) 숫자가 튀지 않는다. 목표가 없거나, 출발선(첫 표지) 전이거나, 목표에 그 표지가 없으면 undefined.
   * 결승선을 지난 뒤로는 이번 판이 겨룬 기록과의 최종 차.
   */
  gapMs(): number | undefined {
    const t = this.against;
    if (!t) return undefined;
    const run = this.run;
    if (run.lapMs !== undefined) return run.lapMs - t.lapMs;
    const k = run.marks.length - 1;
    if (k < 0) return undefined;
    const at = t.markAt(k);
    return at === undefined ? undefined : run.marks[k]! - at;
  }

  /**
   * 결승선을 지난 직후 한 번: 기록을 저장하고 결과를 돌려준다. 신기록이면 target을 이번 주행으로 바꾼다.
   * 저장소가 받지 않는 기록(모양이 틀림)이어도 예외 없이 결과 판은 돌려준다(saved = false). 같은 판에 다시 부르면 처음 결과.
   */
  finish(): ChallengeFinish {
    if (this.outcome) return this.outcome;
    const run = this.run;
    const lapMs = run.lapMs;
    if (lapMs === undefined) throw new Error('결승선을 지나기 전에는 기록을 낼 수 없다');
    const s = this.setup;
    const surface = surfaceOf(s.weather);
    const entry: GhostEntry = {
      format: 1,
      sim: SIM_VERSION,
      trackId: s.trackId,
      surface,
      carId: s.carId,
      paint: s.paint,
      timeOfDay: s.timeOfDay,
      weather: s.weather,
      assists: s.assists,
      lapMs,
      date: new Date().toISOString(),
      startS: this.start.s,
      lateral: this.start.lateral,
      motion: toBase64(encodeMotion(this.recorder.motion)),
      inputs: this.keepInputs ? toBase64(encodeInputs(this.recorder.log())) : '',
      marks: toBase64(encodeMarks(run.marks)),
    };
    let result: SubmitResult;
    let saved = true;
    try {
      result = this.store.submit(entry);
    } catch {
      // 저장하면 다음에 읽을 때 칸이 통째로 버려질 기록: 저장하지 않고 지금 칸과 견준 결과만 보인다.
      saved = false;
      const slot = this.store.slot(s.trackId, surface);
      result = { newBest: false, carBest: false, prevBestMs: slot?.best?.lapMs, prevCarBestMs: slot?.carBest[s.carId] };
    }
    const view = outcomeView(result, lapMs);
    // 「다음부터 이 주행이 반투명한 차로 달립니다」는 저장했을 때만 맞다.
    if (!saved) delete view.note;
    if (result.newBest) {
      this.target = new GhostPlayback(this.recorder.motion.slice(), run.marks.slice(), lapMs);
      this.targetEntry = entry;
    }
    this.previousMs = lapMs;
    this.attempts++;
    this.outcome = { result, view, entry, saved };
    return this.outcome;
  }
}
