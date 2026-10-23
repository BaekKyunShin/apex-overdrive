import { createRng } from '../core/rng';
import type { EngineSound } from '../sim/vehicle/types';

export interface Formant {
  freq: number;
  q: number;
  gain: number;
}

/** 엔진 음색 정의. 점화 펄스 열 → 배기 공명(포먼트) → 왜곡 순서로 합성한다. */
export interface EngineVoiceSpec {
  cylinders: number;
  /** 한 사이클 안 점화별 세기. 고르지 않을수록 V8 특유의 '둥둥'거림이 생긴다. */
  pattern: number[];
  /** 점화 시점 흔들림(점화 간격 대비 비율). */
  jitter: number;
  /** 펄스 감쇠 시간(점화 간격 대비 비율). 짧을수록 날카로운 소리. */
  pulseWidth: number;
  formants: Formant[];
  noise: number;
  distortion: number;
  /** 필터를 거치지 않은 펄스를 섞는 비율(고음 성분). */
  brightness: number;
  electric?: boolean;
}

export const ENGINE_VOICES: Record<EngineSound, EngineVoiceSpec> = {
  'v8-cross': {
    cylinders: 8,
    pattern: [1, 0.62, 0.92, 0.7, 1.05, 0.58, 0.95, 0.78],
    jitter: 0.03,
    pulseWidth: 0.35,
    formants: [{ freq: 95, q: 0.9, gain: 1 }, { freq: 330, q: 1.3, gain: 0.55 }, { freq: 1050, q: 1.8, gain: 0.22 }],
    noise: 0.18,
    distortion: 2.2,
    brightness: 0.08,
  },
  'v8-flat': {
    cylinders: 8,
    pattern: [1, 0.9, 0.97, 0.88],
    jitter: 0.015,
    pulseWidth: 0.28,
    formants: [{ freq: 170, q: 1, gain: 1 }, { freq: 520, q: 1.4, gain: 0.6 }, { freq: 1500, q: 2, gain: 0.3 }],
    noise: 0.15,
    distortion: 1.9,
    brightness: 0.12,
  },
  i6: {
    cylinders: 6,
    pattern: [1, 0.96, 1, 0.95, 1, 0.97],
    jitter: 0.01,
    pulseWidth: 0.3,
    formants: [{ freq: 210, q: 1.1, gain: 1 }, { freq: 640, q: 1.6, gain: 0.55 }, { freq: 1900, q: 2.2, gain: 0.3 }],
    noise: 0.2,
    distortion: 1.7,
    brightness: 0.15,
  },
  v6: {
    cylinders: 6,
    pattern: [1, 0.85, 0.97, 0.88, 1, 0.9],
    jitter: 0.02,
    pulseWidth: 0.32,
    formants: [{ freq: 150, q: 1, gain: 1 }, { freq: 470, q: 1.4, gain: 0.6 }, { freq: 1350, q: 1.9, gain: 0.3 }],
    noise: 0.22,
    distortion: 1.8,
    brightness: 0.1,
  },
  v10: {
    cylinders: 10,
    pattern: [1, 0.93, 0.98, 0.9, 1.02, 0.92, 0.97, 0.9, 1, 0.94],
    jitter: 0.012,
    pulseWidth: 0.26,
    formants: [{ freq: 250, q: 1.1, gain: 1 }, { freq: 760, q: 1.6, gain: 0.6 }, { freq: 2200, q: 2.4, gain: 0.35 }],
    noise: 0.16,
    distortion: 1.9,
    brightness: 0.16,
  },
  v12: {
    cylinders: 12,
    pattern: [1],
    jitter: 0.008,
    pulseWidth: 0.24,
    formants: [{ freq: 310, q: 1.1, gain: 1 }, { freq: 950, q: 1.7, gain: 0.6 }, { freq: 2700, q: 2.6, gain: 0.4 }],
    noise: 0.12,
    distortion: 1.7,
    brightness: 0.18,
  },
  w16: {
    cylinders: 16,
    pattern: [1, 0.95],
    jitter: 0.01,
    pulseWidth: 0.3,
    formants: [{ freq: 120, q: 0.9, gain: 1 }, { freq: 400, q: 1.2, gain: 0.55 }, { freq: 1150, q: 1.7, gain: 0.25 }],
    noise: 0.2,
    distortion: 1.6,
    brightness: 0.06,
  },
  f6: {
    cylinders: 6,
    pattern: [1, 0.88, 1.02, 0.9, 0.98, 0.86],
    jitter: 0.015,
    pulseWidth: 0.22,
    formants: [{ freq: 280, q: 1.2, gain: 1 }, { freq: 820, q: 1.8, gain: 0.7 }, { freq: 2400, q: 2.4, gain: 0.45 }],
    noise: 0.17,
    distortion: 2,
    brightness: 0.2,
  },
  rotary: {
    cylinders: 4,
    pattern: [1, 0.98],
    jitter: 0.006,
    pulseWidth: 0.18,
    formants: [{ freq: 380, q: 1.3, gain: 1 }, { freq: 1150, q: 1.9, gain: 0.65 }, { freq: 3200, q: 2.6, gain: 0.4 }],
    noise: 0.14,
    distortion: 2.3,
    brightness: 0.25,
  },
  electric: {
    cylinders: 0,
    pattern: [1],
    jitter: 0,
    pulseWidth: 0,
    formants: [],
    noise: 0.05,
    distortion: 1,
    brightness: 0,
    electric: true,
  },
};

/** 4행정: 실린더마다 크랭크 2회전에 한 번 점화. */
export function firingFrequency(rpm: number, cylinders: number): number {
  return (rpm / 120) * cylinders;
}

/** 아이들~레드라인을 1.28배 간격으로 나눈 루프 rpm 목록. */
export function engineBands(idle: number, redline: number): number[] {
  const out = [Math.max(600, idle)];
  while (out[out.length - 1]! < redline) out.push(out[out.length - 1]! * 1.28);
  return out;
}

/** RBJ 밴드패스(최대 이득 0dB). */
class Bandpass {
  private x1 = 0;
  private x2 = 0;
  private y1 = 0;
  private y2 = 0;
  private readonly b0: number;
  private readonly b2: number;
  private readonly a1: number;
  private readonly a2: number;

  constructor(freq: number, q: number, sr: number) {
    const w0 = (2 * Math.PI * Math.min(freq, sr * 0.45)) / sr;
    const alpha = Math.sin(w0) / (2 * q);
    const a0 = 1 + alpha;
    this.b0 = alpha / a0;
    this.b2 = -alpha / a0;
    this.a1 = (-2 * Math.cos(w0)) / a0;
    this.a2 = (1 - alpha) / a0;
  }

  process(x: number): number {
    const y = this.b0 * x + this.b2 * this.x2 - this.a1 * this.y1 - this.a2 * this.y2;
    this.x2 = this.x1;
    this.x1 = x;
    this.y2 = this.y1;
    this.y1 = y;
    return y;
  }
}

function onePole(cutoff: number, sr: number): number {
  return 1 - Math.exp((-2 * Math.PI * cutoff) / sr);
}

/**
 * 한 rpm에서의 엔진 루프(정확히 정수 개의 엔진 사이클). 모든 무작위 요소를 루프 길이로
 * 주기화한 뒤, 필터가 안정될 만큼 앞을 더 돌려 마지막 한 주기만 잘라내므로 이음매가 없다.
 */
export function synthEngineLoop(spec: EngineVoiceSpec, rpm: number, load: 'on' | 'off', sr: number, seconds = 0.7): Float32Array<ArrayBuffer> {
  if (spec.electric) return synthElectric(rpm, load, sr, seconds);
  const rng = createRng(Math.round(rpm) * 31 + spec.cylinders * 7 + (load === 'on' ? 1 : 2));
  const fCycle = rpm / 120;
  const cycles = Math.max(2, Math.round(seconds * fCycle));
  const len = Math.round((cycles / fCycle) * sr);
  const fFire = fCycle * spec.cylinders;
  const loadAmp = load === 'on' ? 1 : 0.32;

  // 1) 주기적 여기 신호: 점화 펄스 + 펄스에 실린 연소 잡음
  const excite = new Float32Array(len);
  const env = new Float32Array(len);
  const tauD = spec.pulseWidth / fFire;
  const tauA = tauD * 0.15;
  const pulseLen = Math.min(len, Math.ceil(tauD * 6 * sr));
  for (let c = 0; c < cycles; c++) {
    for (let k = 0; k < spec.cylinders; k++) {
      const jitter = (rng.next() - 0.5) * 2 * spec.jitter;
      const start = ((c + (k + jitter) / spec.cylinders) / fCycle) * sr;
      const amp = spec.pattern[k % spec.pattern.length]! * (0.94 + rng.next() * 0.12) * loadAmp;
      const i0 = Math.floor(start);
      for (let j = 0; j < pulseLen; j++) {
        const t = (i0 + j - start) / sr;
        if (t < 0) continue;
        const shape = (1 - Math.exp(-t / tauA)) * Math.exp(-t / tauD);
        const idx = (((i0 + j) % len) + len) % len;
        excite[idx]! += amp * shape;
        env[idx]! += shape;
      }
    }
  }
  const noiseAmt = spec.noise * (load === 'on' ? 1 : 1.6);
  for (let i = 0; i < len; i++) excite[i]! += (rng.next() * 2 - 1) * noiseAmt * Math.min(1, env[i]! * 1.5 + 0.08);
  // 감속 때 가끔 터지는 크래클
  if (load === 'off') {
    for (let n = 0; n < cycles * 0.6; n++) {
      const at = Math.floor(rng.next() * len);
      const a = 0.6 + rng.next() * 0.8;
      for (let j = 0; j < 90; j++) excite[(at + j) % len]! += (rng.next() * 2 - 1) * a * Math.exp(-j / 18);
    }
  }

  // 2) 포먼트·톤 필터를 여러 주기 돌려 안정시킨 뒤 마지막 주기를 취한다.
  const filters = spec.formants.map((f) => ({ bp: new Bandpass(f.freq, f.q, sr), gain: f.gain }));
  const lp = onePole(load === 'on' ? 9000 : 2600, sr);
  const dc = onePole(25, sr);
  const pre = Math.ceil((0.25 * sr) / len) + 1;
  const out = new Float32Array(len);
  let lpState = 0;
  let dcState = 0;
  for (let rep = 0; rep <= pre; rep++) {
    for (let i = 0; i < len; i++) {
      const x = excite[i]!;
      let y = x * spec.brightness;
      for (const f of filters) y += f.bp.process(x) * f.gain;
      lpState += (y - lpState) * lp;
      dcState += (lpState - dcState) * dc;
      if (rep === pre) out[i] = lpState - dcState;
    }
  }

  // 3) 정규화 → 소프트 클리핑(배기음의 거친 질감) → 최종 레벨
  let peak = 1e-9;
  for (let i = 0; i < len; i++) peak = Math.max(peak, Math.abs(out[i]!));
  const drive = spec.distortion;
  const norm = Math.tanh(drive);
  let peak2 = 1e-9;
  for (let i = 0; i < len; i++) {
    const v = Math.tanh((out[i]! / peak) * drive) / norm;
    out[i] = v;
    peak2 = Math.max(peak2, Math.abs(v));
  }
  const level = load === 'on' ? 0.85 : 0.45;
  for (let i = 0; i < len; i++) out[i] = (out[i]! / peak2) * level;
  return out;
}

/** 전기 모터: 회전수 배음 + 인버터 고음 + 약한 잡음. 모든 성분을 루프 길이에 맞춰 정수 주기로 맞춘다. */
function synthElectric(rpm: number, load: 'on' | 'off', sr: number, seconds: number): Float32Array<ArrayBuffer> {
  const len = Math.round(seconds * sr);
  const snap = (f: number): number => (Math.max(1, Math.round((f * len) / sr)) * sr) / len;
  const base = (rpm / 60) * 2;
  const partials = [
    { f: snap(base), a: 1 },
    { f: snap(base * 2), a: 0.5 },
    { f: snap(base * 3), a: 0.32 },
    { f: snap(base * 6), a: 0.2 },
    { f: snap(base * 9), a: 0.1 },
    { f: snap(2600 + rpm * 0.09), a: load === 'on' ? 0.22 : 0.14 },
  ];
  const rng = createRng(Math.round(rpm) + 99);
  const noise = new Float32Array(len).map(() => rng.next() * 2 - 1);
  const out = new Float32Array(len);
  let lp = 0;
  const k = onePole(1800, sr);
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < len; i++) {
      lp += (noise[i]! - lp) * k;
      if (pass === 1) {
        let v = lp * 0.25;
        const t = i / sr;
        for (const p of partials) v += Math.sin(2 * Math.PI * p.f * t) * p.a;
        out[i] = v;
      }
    }
  }
  let peak = 1e-9;
  for (const v of out) peak = Math.max(peak, Math.abs(v));
  const level = load === 'on' ? 0.8 : 0.5;
  for (let i = 0; i < len; i++) out[i] = (out[i]! / peak) * level;
  return out;
}
