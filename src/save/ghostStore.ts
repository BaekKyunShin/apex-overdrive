import { SURFACES, slotKey, type Surface } from '../data/challenge';
import { TIMES_OF_DAY, WEATHERS, type TimeOfDay, type Weather } from '../data/conditions';
import { isAssistLevel, type AssistLevel } from '../sim/vehicle/assistLevels';
import type { StorageLike } from './store';

export const GHOST_KEY = 'apex-overdrive:ghosts';

/**
 * 칸 하나의 최고 기록: 반투명한 차 재생(움직임)·검증(조작)·시간 차(표지)를 함께 담는다. 바이트는 base64.
 * 시작 자리·출발선·그립·보조 묶음은 적지 않는다 — 다시 달릴 때 칸(trackId·carId·surface·assists)으로 soloStart(src/sim/race/soloStart.ts)가 낸다.
 * (그 규칙이 바뀌면 SIM_VERSION이 오른다. 1-a 개발 중 기록에 남은 startS·lateral은 읽을 때 무시한다.)
 */
export interface GhostEntry {
  format: 1;
  /** 기록할 때의 물리 버전(`SIM_VERSION`). */
  sim: number;
  trackId: string;
  surface: Surface;
  carId: string;
  paint: number;
  timeOfDay: TimeOfDay;
  weather: Weather;
  assists: AssistLevel;
  lapMs: number;
  date: string;
  motion: string;
  inputs: string;
  marks: string;
}

export interface ChallengeSlot {
  best?: GhostEntry;
  /** 차별 최고 시각(ms): 「이 차로는 가장 빠른 기록」용. */
  carBest: Record<string, number>;
}

export interface SubmitResult {
  newBest: boolean;
  carBest: boolean;
  prevBestMs: number | undefined;
  prevCarBestMs: number | undefined;
}

const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const str = (v: unknown): v is string => typeof v === 'string';

function isEntry(v: unknown): v is GhostEntry {
  if (!v || typeof v !== 'object') return false;
  const e = v as Record<string, unknown>;
  return (
    e.format === 1 &&
    num(e.sim) &&
    str(e.trackId) &&
    SURFACES.includes(e.surface as Surface) &&
    str(e.carId) &&
    num(e.paint) &&
    TIMES_OF_DAY.includes(e.timeOfDay as TimeOfDay) &&
    WEATHERS.includes(e.weather as Weather) &&
    isAssistLevel(e.assists) &&
    num(e.lapMs) &&
    e.lapMs > 0 &&
    str(e.date) &&
    str(e.motion) &&
    str(e.inputs) &&
    str(e.marks)
  );
}

/** 저장된 칸 하나를 읽는다. 기록이 깨졌거나 칸 이름(`key`)과 트랙·노면이 다르면 undefined(그 칸을 버린다). */
function readSlot(v: unknown, key: string): ChallengeSlot | undefined {
  if (!v || typeof v !== 'object') return undefined;
  const s = v as Record<string, unknown>;
  if (s.best !== undefined && !isEntry(s.best)) return undefined;
  const best = s.best as GhostEntry | undefined;
  if (best && slotKey(best.trackId, best.surface) !== key) return undefined;
  const carBest: Record<string, number> = {};
  if (s.carBest && typeof s.carBest === 'object') {
    for (const [id, ms] of Object.entries(s.carBest as Record<string, unknown>)) if (num(ms) && ms > 0) carBest[id] = ms;
  }
  // 최고 기록을 낸 차의 시각은 그 기록보다 느릴 수 없다(없거나 느리면 맞춘다).
  if (best) carBest[best.carId] = Math.min(carBest[best.carId] ?? Infinity, best.lapMs);
  return { best, carBest };
}

/**
 * 기록 도전 기록(localStorage 별도 키 — 메인 저장과 크기·손상을 나눈다). 칸(`트랙:노면`)마다 최고 기록 하나 + 차별 최고 시각.
 * 깨진 데이터는 백업 키로 옮기고 그 칸만 버린다(`dropped`). 쓸 수 없으면 메모리에만 둔다(`persistent = false`).
 */
export class GhostStore {
  persistent: boolean;
  /** 읽다가 깨진 기록을 버렸는지. 화면은 takeDropped()로 읽고 내린다(한 번만 알린다). */
  dropped = false;
  private readonly storage: StorageLike | null;
  private readonly key: string;
  private slots: Record<string, ChallengeSlot> = {};

  constructor(storage: StorageLike | null, key = GHOST_KEY) {
    this.storage = storage;
    this.key = key;
    this.persistent = storage !== null;
    this.load();
  }

  /** 깨진 기록을 버린 일이 있었는지 한 번만 알려 주고 내린다(설정 화면이 한 번 알린다). */
  takeDropped(): boolean {
    const was = this.dropped;
    this.dropped = false;
    return was;
  }

  slot(trackId: string, surface: Surface): ChallengeSlot | undefined {
    return this.slots[slotKey(trackId, surface)];
  }

  /** 한 판의 기록을 낸다. 모양이 틀린 기록(시각 NaN 등)은 받지 않는다 — 저장하면 다음에 읽을 때 칸이 통째로 버려진다. */
  submit(e: GhostEntry): SubmitResult {
    if (!isEntry(e)) throw new Error('기록 도전 기록의 모양이 틀렸다');
    const k = slotKey(e.trackId, e.surface);
    const slot = (this.slots[k] ??= { carBest: {} });
    const prevBestMs = slot.best?.lapMs;
    const prevCarBestMs = slot.carBest[e.carId];
    const newBest = prevBestMs === undefined || e.lapMs < prevBestMs;
    const carBest = prevCarBestMs === undefined || e.lapMs < prevCarBestMs;
    if (newBest) slot.best = e;
    if (carBest) slot.carBest[e.carId] = e.lapMs;
    if (newBest || carBest) this.save();
    return { newBest, carBest, prevBestMs, prevCarBestMs };
  }

  /**
   * 칸의 최고 기록이 모양은 맞는데 풀 수 없을 때(바이트가 깨짐) 그 기록만 버린다. 차별 최고 시각은 남긴다.
   * 버리기 전 원문은 백업 키로 옮기고 `dropped`를 세운다(설정 화면이 한 번 알린다).
   */
  discardBest(trackId: string, surface: Surface): void {
    const slot = this.slots[slotKey(trackId, surface)];
    if (!slot?.best) return;
    const raw = this.serialize();
    delete slot.best;
    this.backup(raw);
  }

  private load(): void {
    let raw: string | null = null;
    try {
      raw = this.storage?.getItem(this.key) ?? null;
    } catch {
      this.persistent = false;
      return;
    }
    if (raw === null) return;
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      this.backup(raw);
      return;
    }
    const slots = (parsed as { slots?: unknown } | null)?.slots;
    if (!slots || typeof slots !== 'object') {
      this.backup(raw);
      return;
    }
    let bad = false;
    for (const [k, v] of Object.entries(slots as Record<string, unknown>)) {
      const s = readSlot(v, k);
      if (s) this.slots[k] = s;
      else bad = true;
    }
    if (bad) this.backup(raw);
  }

  /** 깨진 원문을 백업 키 하나에 덮어쓰고(새로 고침마다 쌓이지 않게) 정리된 칸을 바로 저장한다. */
  private backup(raw: string): void {
    this.dropped = true;
    try {
      this.storage?.setItem(`${this.key}:backup`, raw);
    } catch {
      // 백업도 못 하면 버린다.
    }
    this.save();
  }

  private serialize(): string {
    return JSON.stringify({ version: 1, slots: this.slots });
  }

  private save(): void {
    if (!this.storage || !this.persistent) return;
    try {
      this.storage.setItem(this.key, this.serialize());
    } catch {
      this.persistent = false;
    }
  }
}
