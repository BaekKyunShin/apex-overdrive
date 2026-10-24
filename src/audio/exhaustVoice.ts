import { clamp, smoothstep } from '../core/math';
import { createRng, type Rng } from '../core/rng';
import { firingFrequency } from './engineSynth';
import type { AudioEngine } from './AudioEngine';

// ───────────────────────── 언제 터뜨릴지(순수 계산, 소리·불꽃이 같이 쓴다) ─────────────────────────

export interface ExhaustInput {
  rpm: number;
  /** 가속 페달 0~1. */
  throttle: number;
  gear: number;
  redline: number;
  electric: boolean;
  /** 레브 리미터가 걸린 순간(물리가 주는 깜박이는 신호). */
  limiter: boolean;
}

export interface ExhaustFrame {
  /** 이번 프레임에 터뜨릴 오버런 팝 세기(0~1). 소리와 배기구 불꽃이 같은 값을 쓴다. */
  pops: number[];
  /** 올려 변속한 순간이면 그때 rpm 비율(0~1), 아니면 0. */
  upshift: number;
  /** 가속을 뗀 채 내려 변속한 순간이면 블립 세기(0~1), 아니면 0. */
  downshift: number;
  /** 부스트가 걸린 rpm에서 가속을 뗀 순간이면 세기(0~1, 터보 블로오프), 아니면 0. */
  liftOff: number;
  /** 레브 리미터에 붙어 있다(깜박임을 붙잡아 이어 준 값). */
  limiter: boolean;
}

/** 이 rpm 비율 이상에서 가속을 떼야 팡팡이 터진다. */
const LIFT_FROM = 0.6;
/** 이 rpm 비율 이상에서 떼면 터보 블로오프(부스트가 걸려 있다). */
const LIFT_TURBO = 0.4;
/** 가속이 이만큼 이상이었다가(최근 0.25초) 이하로 떨어지면 뗀 것으로 본다. */
const ON = 0.6;
const OFF = 0.15;
/** 이 이상 다시 밟으면 팡팡을 멈추고 다음 떼기를 기다린다. */
const REARM = 0.3;
/** 리미터 깜박임을 이어 주는 시간(초). */
const LIMITER_HOLD = 0.15;

/**
 * 배기 사건 일정: 높은 rpm에서 가속을 떼면 잠깐(0.6~1.3초) 처음엔 촘촘하고 세게, 점점 드물고 약하게 팡팡(불규칙 간격),
 * 가속을 뗀 채 내려 변속하면 블립 + 짧은 크래클, 올려 변속 순간, 리미터(이어 붙임)를 알린다. 전기차는 없음.
 */
export class ExhaustEvents {
  readonly frame: ExhaustFrame = { pops: [], upshift: 0, downshift: 0, liftOff: 0, limiter: false };
  private readonly rng: Rng;
  private lastGear = 0;
  private recent = 0;
  private armed = true;
  private left = 0;
  private span = 1;
  private energy = 0;
  private next = 0;
  private limiterHold = 0;

  constructor(seed = 1) {
    this.rng = createRng(seed);
  }

  /** 크래클 창을 연다(이미 열려 있으면 더 센 쪽으로). */
  private open(seconds: number, energy: number): void {
    if (this.left > 0 && this.energy * (this.left / this.span) >= energy) return;
    this.left = this.span = seconds;
    this.energy = energy;
    this.next = 0.02 + this.rng.next() * 0.04;
  }

  update(dt: number, s: ExhaustInput): ExhaustFrame {
    const f = this.frame;
    f.pops.length = 0;
    f.upshift = 0;
    f.downshift = 0;
    f.liftOff = 0;
    const ratio = s.redline > 0 ? s.rpm / s.redline : 0;
    this.limiterHold = s.limiter && !s.electric ? LIMITER_HOLD : Math.max(0, this.limiterHold - dt);
    f.limiter = this.limiterHold > 0;
    if (s.electric) {
      this.left = 0;
      this.lastGear = s.gear;
      return f;
    }
    if (this.lastGear >= 1 && s.gear >= 1) {
      if (s.gear > this.lastGear) f.upshift = clamp(ratio, 0, 1);
      else if (s.gear < this.lastGear && s.throttle <= 0.2 && ratio >= 0.5) {
        f.downshift = 0.3 + 0.7 * smoothstep(0.5, 0.9, ratio);
        this.open(0.35, 0.55 * f.downshift);
      }
    }
    this.lastGear = s.gear;

    // 가속을 뗀 순간(최근에 밟고 있었고 지금 거의 뗌, rpm이 높음)
    this.recent = Math.max(s.throttle, this.recent - dt / 0.25);
    if (s.throttle >= REARM) {
      this.armed = true;
      this.left = 0;
    }
    if (this.armed && s.throttle <= OFF && this.recent >= ON && ratio >= LIFT_TURBO) {
      this.armed = false;
      f.liftOff = 0.2 + 0.8 * smoothstep(LIFT_TURBO, 0.9, ratio);
      if (ratio >= LIFT_FROM) {
        const e = smoothstep(LIFT_FROM, 0.95, ratio);
        this.open(0.55 + 0.75 * e, 0.5 + 0.5 * e);
      }
    }
    if (this.left <= 0) return f;
    if (ratio < 0.32) {
      this.left = 0;
      return f;
    }
    // 불규칙 간격(지수 분포): 처음엔 초당 22번, 끝으로 갈수록 5번으로 드물게.
    this.next -= dt;
    while (this.next <= 0 && this.left > 0) {
      const u = this.left / this.span;
      let v = this.energy * (0.3 + 0.7 * this.rng.next()) * (0.35 + 0.65 * u);
      if (this.rng.next() < 0.12) v = Math.min(1, v * 1.6);
      f.pops.push(clamp(v, 0.02, 1));
      this.next += -Math.log(1 - this.rng.next() * 0.999) / (5 + 17 * u);
    }
    this.left -= dt;
    return f;
  }
}

// ───────────────────────── 소리(Web Audio) ─────────────────────────

export interface ExhaustSpec {
  electric: boolean;
  turbo: boolean;
  cylinders: number;
  redlineRpm: number;
}

/** 리미터가 연료를 끊었다 붙이는 빠르기(Hz). */
const LIMITER_HZ = 13;
/** 올려 변속 때 엔진 소리가 꺼지는 시간(초)과 다시 붙으며 부풀어 오르는 크기(배). */
const SHIFT_DIP = 0.07;
const SHIFT_SWELL = 1.5;
/** 부풀어 오른 채 머무는 시간(초). */
const SHIFT_HOLD = 0.14;

/** 대역 통과로 줄어든 잡음 크기를 되돌리는 배수(AudioEngine과 같은 식). */
function makeup(sampleRate: number, freq: number, q: number): number {
  return clamp(Math.sqrt(sampleRate / 2 / Math.max(1, freq / q)), 1, 8);
}

/**
 * 배기·엔진 손맛 소리: 오버런 팡팡(잡음 크랙 + 낮은 쿵), 올려 변속 '부앙'(엔진 소리가 잠깐 끊겼다 부풀며 돌아옴 + 블랫),
 * 터보 블로오프 '치익-투투투', 내려 변속 블립, 레브 리미터 바운스(엔진 소리를 초당 13번 끊었다 붙임).
 * 엔진 소리를 끊고 붙이는 것은 EngineVoice.gate(엔진 출력 바로 앞 문)로 한다.
 */
export class ExhaustVoice {
  private readonly audio: AudioEngine;
  private readonly out: GainNode;
  private readonly spec: ExhaustSpec;
  private gate?: GainNode;
  private nextCut = 0;
  private bouncing = false;

  constructor(audio: AudioEngine, spec: ExhaustSpec) {
    this.audio = audio;
    this.spec = spec;
    this.out = audio.ctx.createGain();
    this.out.gain.value = 1;
    this.out.connect(audio.sfxBus);
  }

  /** 엔진 소리 문(차를 바꾸면 새 EngineVoice의 gate로). */
  attach(gate: GainNode | undefined): void {
    this.gate = gate;
    this.bouncing = false;
  }

  /** 매 프레임: 사건을 소리로. 같은 프레임의 팝들은 프레임 안에 흩어 기관총처럼 맞물리지 않게 한다. */
  update(f: ExhaustFrame, rpm: number): void {
    if (this.spec.electric) return;
    const now = this.audio.ctx.currentTime;
    for (const v of f.pops) this.pop(v, now + Math.random() * 0.015);
    if (f.upshift > 0) this.upshift(f.upshift, rpm, now);
    else if (f.downshift > 0) this.downshift(f.downshift, rpm, now);
    // 가속을 떼는 순간 EngineVoice의 '치익' 블로오프 뒤에 압축기 떨림 '투투투'를 잇는다.
    if (f.liftOff > 0 && this.spec.turbo) this.flutter(0.1 * f.liftOff, now + 0.06);
    if (f.limiter && f.upshift === 0) this.bounce(now, now + 0.12);
    else if (this.bouncing) this.release(now);
  }

  /** 오버런 팝 하나: 짧은 잡음 크랙 + (셀수록) 낮은 쿵. */
  pop(intensity: number, when = 0): void {
    const ctx = this.audio.ctx;
    const t = Math.max(ctx.currentTime, when);
    const v = clamp(intensity, 0, 1);
    const src = ctx.createBufferSource();
    src.buffer = this.audio.noise;
    src.playbackRate.value = 0.8 + Math.random() * 0.4;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    const f = 900 + Math.random() * 1700;
    bp.frequency.value = f;
    bp.Q.value = 0.9;
    const g = ctx.createGain();
    const peak = 0.34 * v * makeup(ctx.sampleRate, f, 0.9);
    const decay = 0.025 + 0.045 * v;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + 0.0015);
    g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
    src.connect(bp).connect(g).connect(this.out);
    src.start(t, Math.random() * 1.5);
    src.stop(t + decay + 0.02);
    if (v < 0.25) return;
    const thump = ctx.createOscillator();
    thump.type = 'triangle';
    const f0 = 60 + Math.random() * 50;
    thump.frequency.setValueAtTime(f0, t);
    thump.frequency.exponentialRampToValueAtTime(f0 * 0.6, t + 0.07);
    const tg = ctx.createGain();
    tg.gain.setValueAtTime(0.0001, t);
    tg.gain.exponentialRampToValueAtTime(0.55 * v * v, t + 0.002);
    tg.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
    thump.connect(tg).connect(this.out);
    thump.start(t);
    thump.stop(t + 0.1);
  }

  /** 올려 변속 '부앙': 엔진이 잠깐 끊겼다가 부풀며 돌아오고, 끊기는 순간 블랫·크랙. 터보면 블로오프 투투투. */
  upshift(ratio: number, rpm: number, when = 0): void {
    const ctx = this.audio.ctx;
    const t = Math.max(ctx.currentTime, when);
    const r = clamp(ratio, 0, 1);
    this.release(t);
    const g = this.gate?.gain;
    if (g) {
      g.cancelScheduledValues(t);
      g.setTargetAtTime(0.28, t, 0.006);
      g.setTargetAtTime(1 + (SHIFT_SWELL - 1) * r, t + SHIFT_DIP, 0.025);
      g.setTargetAtTime(1, t + SHIFT_DIP + SHIFT_HOLD, 0.07);
    }
    this.blat(rpm, 0.2 * r, t, 0.08, 0.72);
    this.pop(0.5 * r, t + 0.004);
    if (this.spec.turbo) this.flutter(0.13 * r, t + 0.01);
  }

  /** 가속을 뗀 채 내려 변속: 짧게 회전을 올리는 '부릉' 블립(크래클은 사건 쪽에서 따로 온다). */
  downshift(intensity: number, rpm: number, when = 0): void {
    const t = Math.max(this.audio.ctx.currentTime, when);
    this.blat(rpm * 0.9, 0.16 * clamp(intensity, 0, 1), t, 0.12, 1.25);
  }

  /** 점화 주파수의 톱니파를 배기 대역으로 걸러 짧게(블랫·블립). bend = 끝 음높이 배수. */
  private blat(rpm: number, level: number, t: number, length: number, bend: number): void {
    if (level <= 0.001) return;
    const ctx = this.audio.ctx;
    const f0 = clamp(firingFrequency(rpm, this.spec.cylinders), 80, 900);
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(f0, t);
    osc.frequency.exponentialRampToValueAtTime(f0 * bend, t + length);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 650;
    bp.Q.value = 0.8;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(level, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + length);
    osc.connect(bp).connect(g).connect(this.out);
    osc.start(t);
    osc.stop(t + length + 0.02);
  }

  /** 터보 블로오프: '치익' 하고 압축기가 떨며 '투투투' 끊기는 높은 바람. */
  flutter(level: number, when = 0): void {
    const ctx = this.audio.ctx;
    const t = Math.max(ctx.currentTime, when);
    const src = ctx.createBufferSource();
    src.buffer = this.audio.noise;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 1.6;
    bp.frequency.setValueAtTime(3400, t);
    bp.frequency.exponentialRampToValueAtTime(1900, t + 0.26);
    const g = ctx.createGain();
    const peak = level * makeup(ctx.sampleRate, 2600, 1.6);
    g.gain.setValueAtTime(0.0001, t);
    // 다섯 번 떨리며 줄어든다(약 26Hz).
    for (let k = 0; k < 5; k++) {
      const at = t + k * 0.038;
      const a = peak * (1 - k * 0.17);
      g.gain.exponentialRampToValueAtTime(a, at + 0.006);
      g.gain.exponentialRampToValueAtTime(a * 0.12, at + 0.032);
    }
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.26);
    src.connect(bp).connect(g).connect(this.out);
    src.start(t, Math.random() * 1.5);
    src.stop(t + 0.3);
  }

  /** 레브 리미터 바운스: from~to 사이에 초당 13번 엔진 소리를 끊었다 붙이고, 끊길 때 작은 크래클. */
  bounce(from: number, to: number): void {
    const g = this.gate?.gain;
    if (!g) return;
    if (!this.bouncing) {
      this.bouncing = true;
      this.nextCut = from;
      g.cancelScheduledValues(from);
      g.setTargetAtTime(1, from, 0.004);
    }
    while (this.nextCut < to) {
      const t = Math.max(this.nextCut, from);
      g.setTargetAtTime(0.14, t, 0.004);
      g.setTargetAtTime(1, t + 0.032, 0.006);
      if (Math.random() < 0.55) this.pop(0.16 + Math.random() * 0.14, t + 0.002);
      this.nextCut = t + (1 / LIMITER_HZ) * (0.9 + Math.random() * 0.2);
    }
  }

  /** 리미터에서 벗어나면 끊기 예약을 지우고 엔진 소리를 그대로 둔다. */
  release(when = 0): void {
    if (!this.bouncing) return;
    this.bouncing = false;
    const g = this.gate?.gain;
    if (!g) return;
    const t = Math.max(this.audio.ctx.currentTime, when);
    g.cancelScheduledValues(t);
    g.setTargetAtTime(1, t, 0.01);
  }

  dispose(): void {
    this.release();
    const now = this.audio.ctx.currentTime;
    this.out.gain.setTargetAtTime(0, now, 0.05);
    setTimeout(() => this.out.disconnect(), 400);
  }
}
