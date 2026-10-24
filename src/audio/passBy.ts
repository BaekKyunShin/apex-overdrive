import { clamp, smoothstep } from '../core/math';
import type { Track } from '../sim/track/track';

/**
 * 스치는 소리(휙) 일정 짜기 — 순수 계산. 실제 소리는 AudioEngine.whoosh가 낸다.
 * 청취자(카메라) 기준 앞뒤 거리를 물체마다 기억해 두었다가 옆을 지나치는 순간(조금 앞당겨)을 찾는다.
 */

export type PassByKind = 'lamp' | 'joint' | 'car';

export interface PassByListener {
  x: number;
  z: number;
  /** 수평 전방 단위 벡터. 왼쪽 = (fz, −fx). */
  fx: number;
  fz: number;
}

export interface PassByEvent {
  kind: PassByKind;
  /** −1(왼쪽) … +1(오른쪽): 스테레오 위치. */
  pan: number;
  /** 옆으로 떨어진 거리(m). */
  distance: number;
  /** 스쳐 간 상대 속도(m/s, 양수). */
  speed: number;
  /** 뒤에서 앞으로 지나갔다(추월당함). */
  overtaken: boolean;
}

export interface PassByOptions {
  /** 이보다 옆으로 먼 물체는 소리를 내지 않는다(m). */
  maxDistance: number;
  /** 이보다 느리게 스치면 소리를 내지 않는다(m/s). */
  minSpeed: number;
  /** 이보다 빠르면 순간이동(리셋)으로 본다(m/s). */
  maxSpeed: number;
  /** 옆을 지나기 이만큼(초) 전에 소리를 시작한다(가장 큰 순간을 맞추려고). */
  leadTime: number;
  /** 앞뒤·옆 이 거리(m) 밖 물체는 보지 않는다. */
  window: number;
}

const DEFAULT_OPTIONS: PassByOptions = { maxDistance: 9, minSpeed: 12, maxSpeed: 150, leadTime: 0.06, window: 60 };

/** 물체 한 무리(같은 종류)를 지켜보다 스치는 순간 사건을 낸다. */
export class PassByTracker {
  private readonly kind: PassByKind;
  private readonly opts: PassByOptions;
  private prev = new Float64Array(0);

  constructor(kind: PassByKind, opts: Partial<PassByOptions> = {}) {
    this.kind = kind;
    this.opts = { ...DEFAULT_OPTIONS, ...opts };
  }

  update(dt: number, l: PassByListener, xs: ArrayLike<number>, zs: ArrayLike<number>, out: PassByEvent[]): void {
    const o = this.opts;
    if (this.prev.length !== xs.length) this.prev = new Float64Array(xs.length).fill(NaN);
    const prev = this.prev;
    for (let i = 0; i < xs.length; i++) {
      const dx = xs[i]! - l.x;
      const dz = zs[i]! - l.z;
      if (Math.abs(dx) > o.window || Math.abs(dz) > o.window) {
        prev[i] = NaN;
        continue;
      }
      const along = dx * l.fx + dz * l.fz;
      const p = prev[i]!;
      prev[i] = along;
      if (Number.isNaN(p) || dt <= 0) continue;
      // d > 0: 앞에서 다가와 뒤로 흘러감(내가 지나침), d < 0: 뒤에서 앞으로(추월당함)
      const d = p - along;
      const rel = Math.abs(d) / dt;
      if (rel < o.minSpeed || rel > o.maxSpeed) continue;
      const lead = clamp((d / dt) * o.leadTime, -8, 8);
      const passed = d > 0 ? p > lead && along <= lead : p < lead && along >= lead;
      if (!passed) continue;
      const left = dx * l.fz - dz * l.fx;
      if (Math.abs(left) > o.maxDistance) continue;
      out.push({ kind: this.kind, pan: left > 0 ? -0.85 : 0.85, distance: Math.abs(left), speed: rel, overtaken: d < 0 });
    }
  }
}

export interface WhooshShape {
  /** 최대 크기(0~1). */
  gain: number;
  /** 대역 통과 중심(시작 → 끝, Hz): 지나가며 내려간다(도플러). */
  freq: number;
  freqEnd: number;
  q: number;
  /** 커지는 시간·줄어드는 시간(초). */
  attack: number;
  release: number;
  pan: number;
}

/** 종류별 성격: 세기, 음색(높낮이 배수), 속도 구간(m/s), 물체 길이(m), 대역 폭. */
const KINDS: Record<PassByKind, { weight: number; tone: number; slow: number; fast: number; length: number; q: number }> = {
  lamp: { weight: 0.35, tone: 1, slow: 12, fast: 70, length: 0.5, q: 1.3 },
  joint: { weight: 0.22, tone: 1.35, slow: 15, fast: 75, length: 0.2, q: 2 },
  car: { weight: 0.55, tone: 0.6, slow: 4, fast: 30, length: 4.5, q: 1 },
};

/** 이 거리(m)에서 크기가 절반. 도심 서킷은 길이 넓어 레이싱 라인에서 가로등까지 8~14m라 완만하게 줄인다. */
const HALF_DISTANCE = 7;

/** 사건 → 소리 모양: 빠를수록 크고 높고 짧게, 멀수록 작게. */
export function whooshShape(e: PassByEvent): WhooshShape {
  const k = KINDS[e.kind];
  const fast = smoothstep(k.slow, k.fast, e.speed);
  const near = 1 / (1 + (e.distance / HALF_DISTANCE) ** 2);
  const freq = clamp((420 + e.speed * 20) * k.tone, 180, 4200);
  const pass = (e.distance * 1.5 + k.length) / Math.max(e.speed, 1);
  return {
    gain: clamp(k.weight * (0.15 + 0.85 * fast ** 1.3) * near, 0, 1),
    freq,
    freqEnd: freq * 0.5,
    q: k.q,
    attack: clamp(pass * 0.4, 0.015, 0.12),
    release: clamp(pass * 1.1 + 0.05, 0.08, 0.5),
    pan: e.pan,
  };
}

/** 바람(낮은 대역) 세기: 속도의 제곱(시속 324km에서 0.32). */
export function windGain(speed: number): number {
  return Math.min(0.5, (Math.abs(speed) / 90) ** 2 * 0.32);
}

/** 공기 가르는 소리(높은 대역): 시속 65km부터 속도의 제곱으로, 빨라질수록 높게. */
export function airRush(speed: number): { gain: number; freq: number } {
  const sp = Math.abs(speed);
  return { gain: Math.min(0.3, (Math.max(0, sp - 18) / 70) ** 2 * 0.28), freq: 1100 + sp * 22 };
}

/** 타이어가 노면을 구르는 소리: 속도와 함께 커지고(상한) 대역이 올라간다. */
export function roadRoar(speed: number): { gain: number; freq: number } {
  const sp = Math.abs(speed);
  return { gain: Math.min(0.45, 0.4 * (sp / 70) ** 0.85), freq: 160 + sp * 7 };
}

export interface Points {
  xs: ArrayLike<number>;
  zs: ArrayLike<number>;
}

/** 양쪽 방호벽을 따라 spacing(m)마다 놓인 광고판 이음매(왼쪽 벽 전부 → 오른쪽 벽 전부). */
export function wallJoints(track: Track, spacing = 12): { xs: Float64Array; zs: Float64Array } {
  const perSide = Math.floor(track.length / spacing);
  const xs = new Float64Array(perSide * 2);
  const zs = new Float64Array(perSide * 2);
  for (let k = 0; k < perSide; k++) {
    const i = Math.round((k * spacing) / track.spacing) % track.count;
    const px = track.px[i]!;
    const pz = track.pz[i]!;
    const lx = track.lx[i]!;
    const lz = track.lz[i]!;
    xs[k] = px + lx * track.wallLeft[i]!;
    zs[k] = pz + lz * track.wallLeft[i]!;
    xs[perSide + k] = px - lx * track.wallRight[i]!;
    zs[perSide + k] = pz - lz * track.wallRight[i]!;
  }
  return { xs, zs };
}

/** 한 프레임에 낼 수 있는 휙 소리 수(한꺼번에 몰리면 지저분하다). */
const MAX_PER_FRAME = 3;

/** 가로등·벽 이음매·상대 차를 함께 지켜보고, 스칠 때마다 소리 모양을 정해 play를 부른다. */
export class PassBySounds {
  private readonly lampPoints: Points;
  private readonly jointPoints: Points;
  private readonly lamps = new PassByTracker('lamp', { maxDistance: 16 });
  private readonly joints = new PassByTracker('joint', { maxDistance: 8, minSpeed: 15 });
  private readonly cars = new PassByTracker('car', { maxDistance: 9, minSpeed: 4 });
  private readonly events: PassByEvent[] = [];

  constructor(lamps: Points, joints: Points) {
    this.lampPoints = lamps;
    this.jointPoints = joints;
  }

  update(dt: number, listener: PassByListener, cars: Points, play: (s: WhooshShape) => void): void {
    const ev = this.events;
    ev.length = 0;
    this.lamps.update(dt, listener, this.lampPoints.xs, this.lampPoints.zs, ev);
    this.joints.update(dt, listener, this.jointPoints.xs, this.jointPoints.zs, ev);
    this.cars.update(dt, listener, cars.xs, cars.zs, ev);
    for (let i = 0; i < ev.length && i < MAX_PER_FRAME; i++) play(whooshShape(ev[i]!));
  }
}
