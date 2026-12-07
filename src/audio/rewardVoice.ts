import { clamp } from '../core/math';
import type { AudioEngine } from './AudioEngine';
import type { WhooshShape } from './passBy';

/** 기술을 이을 때 똑 소리 음(C6부터 5음 음계로 한 칸씩). */
const LINK_STEPS = [0, 2, 4, 7, 9];
/** 체인 확정 화음(C5부터 장3화음을 쌓아 올림). */
const BANK_STEPS = [0, 4, 7, 12, 16, 19];
/** 신기록 아르페지오: 확정 화음(C5)보다 한 음 위 D5에서 장3화음으로 한 옥타브와 장3도 위(+16반음, F#6)까지 올라가 그 음을 끈다. */
const RECORD_STEPS = [0, 4, 7, 12, 16];
/** 신기록 음 사이 간격(초): 확정 화음(0.055)보다 느긋하게 — 하나하나 들리게. */
const RECORD_GAP = 0.09;
/** 신기록 앞 음들·마지막 음 길이(초). */
const RECORD_NOTE = 0.32;
const RECORD_LAST = 0.6;

const hz = (base: number, semitones: number): number => base * 2 ** (semitones / 12);

/**
 * 니어미스 휙(강조): 보통 차 휙보다 크고 깊게 내려가며(도플러) 스친 쪽에서 들린다.
 * closeness 0(1.5m) ~ 1(맞닿음), relSpeed = 앞지른 상대 속도(m/s).
 */
export function nearMissWhoosh(closeness: number, relSpeed: number, side: 'left' | 'right'): WhooshShape {
  const c = clamp(closeness, 0, 1);
  const rel = Math.max(3, relSpeed);
  const freq = clamp(380 + rel * 22, 380, 1600);
  return {
    gain: clamp(0.55 + 0.4 * c, 0, 1),
    freq,
    freqEnd: freq * 0.38,
    q: 0.75,
    attack: clamp(1.2 / rel, 0.04, 0.16),
    release: clamp(5.5 / rel, 0.3, 0.8) * (0.9 + 0.25 * c),
    pan: side === 'left' ? -0.9 : 0.9,
  };
}

/** 체인에 기술을 이을 때 똑 소리 높이(Hz): 배수가 오를수록 높게(×5에서 멈춤). */
export function linkPitch(multiplier: number): number {
  const k = clamp(Math.round(multiplier), 1, LINK_STEPS.length) - 1;
  return hz(1046.5, LINK_STEPS[k]!);
}

/** 체인 확정 화음(Hz): ×1은 두 음, 배수 하나마다 한 음씩 더(×5 = 여섯 음). */
export function bankNotes(multiplier: number): number[] {
  const n = 1 + clamp(Math.round(multiplier), 1, 5);
  return BANK_STEPS.slice(0, n).map((s) => hz(523.25, s));
}

/** 신기록 소리 한 음: 높이(Hz), 시작 시각(초, 첫 음 기준), 길이(초). */
export interface RecordNote {
  f: number;
  at: number;
  length: number;
}

/** 신기록 소리: 다섯 음이 차례로 올라가고 마지막 음을 길게 끈다(체인 확정 화음보다 한 단 높고 길게). */
export function recordNotes(): RecordNote[] {
  const last = RECORD_STEPS.length - 1;
  return RECORD_STEPS.map((s, i) => ({ f: hz(587.33, s), at: i * RECORD_GAP, length: i === last ? RECORD_LAST : RECORD_NOTE }));
}

/**
 * 보상 소리: 니어미스 휙(강조) + 낮은 '웅', 체인을 이을 때 똑(배수만큼 높게), 체인 확정 화음, 체인이 끊길 때 둔탁한 '퉁',
 * 기록 도전 신기록 아르페지오.
 */
export class RewardVoice {
  private readonly audio: AudioEngine;
  private readonly out: GainNode;

  constructor(audio: AudioEngine) {
    this.audio = audio;
    this.out = audio.ctx.createGain();
    this.out.connect(audio.sfxBus);
  }

  nearMiss(closeness: number, relSpeed: number, side: 'left' | 'right', when = 0): void {
    this.audio.whoosh(nearMissWhoosh(closeness, relSpeed, side), when);
    // 몸으로 느껴지는 낮은 '웅'(가까울수록)
    const ctx = this.audio.ctx;
    const t = Math.max(ctx.currentTime, when);
    const osc = ctx.createOscillator();
    osc.frequency.setValueAtTime(95, t);
    osc.frequency.exponentialRampToValueAtTime(42, t + 0.32);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.06 + 0.24 * clamp(closeness, 0, 1), t + 0.03);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.38);
    const pan = ctx.createStereoPanner();
    pan.pan.value = side === 'left' ? -0.4 : 0.4;
    osc.connect(g).connect(pan).connect(this.out);
    osc.start(t);
    osc.stop(t + 0.4);
  }

  /** 체인에 기술 하나를 이었다: 짧은 똑. */
  link(multiplier: number, when = 0): void {
    this.tone(linkPitch(multiplier), Math.max(this.audio.ctx.currentTime, when), 0.075, 0.14);
  }

  /** 체인 확정: 배수만큼 음이 늘어나는 빠른 오름 화음. */
  bank(multiplier: number, when = 0): void {
    const t = Math.max(this.audio.ctx.currentTime, when);
    bankNotes(multiplier).forEach((f, i) => this.tone(f, t + i * 0.055, 0.11, 0.55));
  }

  /** 기록 도전 신기록: 다섯 음 오름 아르페지오, 마지막 음을 길게. */
  record(when = 0): void {
    const t = Math.max(this.audio.ctx.currentTime, when);
    const notes = recordNotes();
    notes.forEach((n, i) => this.tone(n.f, t + n.at, i === notes.length - 1 ? 0.17 : 0.14, n.length));
  }

  /** 체인이 충돌로 끊김: 낮게 꺼지는 '퉁'. */
  broken(when = 0): void {
    const ctx = this.audio.ctx;
    const t = Math.max(ctx.currentTime, when);
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(190, t);
    osc.frequency.exponentialRampToValueAtTime(70, t + 0.28);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.2, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.34);
    osc.connect(g).connect(this.out);
    osc.start(t);
    osc.stop(t + 0.36);
  }

  /** 삼각파 + 한 옥타브 위 사인으로 맑게, 빠르게 울렸다 사라지는 음. */
  private tone(f: number, t: number, level: number, length: number): void {
    const ctx = this.audio.ctx;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(level, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + length);
    g.connect(this.out);
    for (const [type, mul, amp] of [['triangle', 1, 1], ['sine', 2, 0.3]] as const) {
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.frequency.value = f * mul;
      const v = ctx.createGain();
      v.gain.value = amp;
      osc.connect(v).connect(g);
      osc.start(t);
      osc.stop(t + length + 0.02);
    }
  }
}
