import { clamp, smoothstep } from '../core/math';
import type { CarSpec } from '../sim/vehicle/types';
import { ENGINE_VOICES, engineBands, synthEngineLoop } from './engineSynth';

const SYNTH_RATE = 32000;

function noiseBuffer(ctx: BaseAudioContext, seconds: number): AudioBuffer {
  const buf = ctx.createBuffer(1, Math.round(ctx.sampleRate * seconds), ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return buf;
}

/** Web Audio 전체 그래프: 마스터 → 컴프레서 → 출력. 첫 사용자 입력 뒤에 만든다. */
export class AudioEngine {
  readonly ctx: AudioContext;
  readonly master: GainNode;
  readonly engineBus: GainNode;
  readonly sfxBus: GainNode;
  readonly noise: AudioBuffer;

  constructor() {
    this.ctx = new AudioContext({ latencyHint: 'interactive' });
    const comp = this.ctx.createDynamicsCompressor();
    comp.threshold.value = -10;
    comp.knee.value = 8;
    comp.ratio.value = 4;
    comp.attack.value = 0.004;
    comp.release.value = 0.2;
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.85;
    this.master.connect(comp).connect(this.ctx.destination);
    this.engineBus = this.ctx.createGain();
    this.engineBus.gain.value = 0.7;
    this.engineBus.connect(this.master);
    this.sfxBus = this.ctx.createGain();
    this.sfxBus.gain.value = 0.8;
    this.sfxBus.connect(this.master);
    this.noise = noiseBuffer(this.ctx, 2);
  }

  /** 일시정지 동안 소리를 멈춘다. */
  suspend(): void {
    if (this.ctx.state === 'running') void this.ctx.suspend();
  }

  resume(): void {
    if (this.ctx.state !== 'running') void this.ctx.resume();
  }

  /** 충돌음: 짧은 잡음 + 낮은 쿵. strength 0~1. */
  impact(strength: number): void {
    const s = clamp(strength, 0, 1);
    if (s < 0.03) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.playbackRate.value = 0.7 + Math.random() * 0.3;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 900 + s * 2600;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.9 * s, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.12 + s * 0.25);
    src.connect(lp).connect(g).connect(this.sfxBus);
    src.start(now, Math.random() * 1.5);
    src.stop(now + 0.5);
    const thump = ctx.createOscillator();
    thump.frequency.setValueAtTime(95, now);
    thump.frequency.exponentialRampToValueAtTime(42, now + 0.25);
    const tg = ctx.createGain();
    tg.gain.setValueAtTime(1.1 * s, now);
    tg.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
    thump.connect(tg).connect(this.sfxBus);
    thump.start(now);
    thump.stop(now + 0.35);
  }
}

interface BandSources {
  rpm: number;
  on: AudioBufferSourceNode;
  off: AudioBufferSourceNode;
  onGain: GainNode;
  offGain: GainNode;
}

/** 엔진 소리: rpm 구간 루프들을 동시에 돌리며 가까운 두 구간을 크로스페이드한다. */
export class EngineVoice {
  private readonly audio: AudioEngine;
  private readonly bands: BandSources[] = [];
  private readonly out: GainNode;
  private readonly idle: number;
  private readonly redline: number;
  private readonly turbo: boolean;
  private whistle?: OscillatorNode;
  private whistleGain?: GainNode;
  private load = 0;
  private boost = 0;
  private lastThrottle = 0;

  constructor(audio: AudioEngine, spec: CarSpec) {
    this.audio = audio;
    const ctx = audio.ctx;
    const e = spec.engine;
    this.idle = e.electric ? 600 : e.idleRpm;
    this.redline = e.redlineRpm;
    this.turbo = e.turbo;
    this.out = ctx.createGain();
    this.out.gain.value = 0;
    this.out.connect(audio.engineBus);
    const voice = ENGINE_VOICES[e.sound];
    const start = ctx.currentTime + 0.05;
    for (const rpm of engineBands(this.idle, this.redline)) {
      const make = (load: 'on' | 'off'): [AudioBufferSourceNode, GainNode] => {
        const data = synthEngineLoop(voice, rpm, load, SYNTH_RATE);
        const buf = ctx.createBuffer(1, data.length, SYNTH_RATE);
        buf.copyToChannel(data, 0);
        const src = ctx.createBufferSource();
        src.buffer = buf;
        src.loop = true;
        const g = ctx.createGain();
        g.gain.value = 0;
        src.connect(g).connect(this.out);
        src.start(start);
        return [src, g];
      };
      const [on, onGain] = make('on');
      const [off, offGain] = make('off');
      this.bands.push({ rpm, on, off, onGain, offGain });
    }
    if (this.turbo) {
      this.whistle = ctx.createOscillator();
      this.whistle.type = 'sine';
      this.whistleGain = ctx.createGain();
      this.whistleGain.gain.value = 0;
      this.whistle.connect(this.whistleGain).connect(this.out);
      this.whistle.start(start);
    }
    this.out.gain.setTargetAtTime(1, start, 0.15);
  }

  update(rpm: number, throttle: number, limiter: boolean, shifting: boolean, dt: number): void {
    const ctx = this.audio.ctx;
    const now = ctx.currentTime;
    const r = clamp(rpm, this.idle, this.redline * 1.05);
    const idleness = 1 - smoothstep(this.idle, this.idle * 1.7, r);
    const target = Math.max(throttle, idleness * 0.6);
    this.load += (target - this.load) * (1 - Math.exp(-dt * (target > this.load ? 14 : 7)));
    const level = (0.55 + 0.45 * smoothstep(this.idle, this.redline, r)) * (limiter ? 0.35 : 1) * (shifting ? 0.55 : 1);

    let i = 0;
    while (i < this.bands.length - 2 && r >= this.bands[i + 1]!.rpm) i++;
    const a = this.bands[i]!;
    const b = this.bands[i + 1] ?? a;
    const t = b === a ? 0 : clamp((r - a.rpm) / (b.rpm - a.rpm), 0, 1);
    for (const band of this.bands) {
      let w = 0;
      if (band === a) w = Math.cos((t * Math.PI) / 2);
      else if (band === b) w = Math.sin((t * Math.PI) / 2);
      const rate = r / band.rpm;
      band.on.playbackRate.setTargetAtTime(rate, now, 0.015);
      band.off.playbackRate.setTargetAtTime(rate, now, 0.015);
      band.onGain.gain.setTargetAtTime(w * this.load * level, now, 0.02);
      band.offGain.gain.setTargetAtTime(w * (1 - this.load) * level, now, 0.02);
    }

    if (this.whistle && this.whistleGain) {
      const want = throttle * smoothstep(this.redline * 0.25, this.redline * 0.8, r);
      this.boost += (want - this.boost) * (1 - Math.exp(-dt * (want > this.boost ? 2.5 : 6)));
      this.whistle.frequency.setTargetAtTime(1800 + this.boost * 3800, now, 0.05);
      this.whistleGain.gain.setTargetAtTime(this.boost * 0.035, now, 0.05);
      if (this.lastThrottle > 0.7 && throttle < 0.2 && this.boost > 0.4) this.blowOff(this.boost);
    }
    this.lastThrottle = throttle;
  }

  private blowOff(boost: number): void {
    const ctx = this.audio.ctx;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.audio.noise;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 1.5;
    bp.frequency.setValueAtTime(3200, now);
    bp.frequency.exponentialRampToValueAtTime(700, now + 0.4);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.18 * boost, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
    src.connect(bp).connect(g).connect(this.out);
    src.start(now, Math.random());
    src.stop(now + 0.5);
  }

  dispose(): void {
    const now = this.audio.ctx.currentTime;
    this.out.gain.setTargetAtTime(0, now, 0.05);
    const stopAt = now + 0.3;
    for (const b of this.bands) {
      b.on.stop(stopAt);
      b.off.stop(stopAt);
    }
    this.whistle?.stop(stopAt);
    setTimeout(() => this.out.disconnect(), 400);
  }
}

/** 타이어 스퀼 + 노면 럼블 + 바람. */
export class RoadVoice {
  private readonly audio: AudioEngine;
  private readonly squealGain: GainNode;
  private readonly squealFilter: BiquadFilterNode;
  private readonly rumbleGain: GainNode;
  private readonly windGain: GainNode;

  constructor(audio: AudioEngine) {
    this.audio = audio;
    const ctx = audio.ctx;
    const loop = (rate: number): AudioBufferSourceNode => {
      const s = ctx.createBufferSource();
      s.buffer = audio.noise;
      s.loop = true;
      s.playbackRate.value = rate;
      s.start(ctx.currentTime, Math.random());
      return s;
    };
    this.squealFilter = ctx.createBiquadFilter();
    this.squealFilter.type = 'bandpass';
    this.squealFilter.frequency.value = 1100;
    this.squealFilter.Q.value = 7;
    const squealTone = ctx.createBiquadFilter();
    squealTone.type = 'peaking';
    squealTone.frequency.value = 2200;
    squealTone.Q.value = 6;
    squealTone.gain.value = 10;
    this.squealGain = ctx.createGain();
    this.squealGain.gain.value = 0;
    loop(1).connect(this.squealFilter).connect(squealTone).connect(this.squealGain).connect(audio.sfxBus);

    const rumbleLp = ctx.createBiquadFilter();
    rumbleLp.type = 'lowpass';
    rumbleLp.frequency.value = 160;
    this.rumbleGain = ctx.createGain();
    this.rumbleGain.gain.value = 0;
    loop(0.6).connect(rumbleLp).connect(this.rumbleGain).connect(audio.sfxBus);

    const windLp = ctx.createBiquadFilter();
    windLp.type = 'lowpass';
    windLp.frequency.value = 700;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0;
    loop(0.8).connect(windLp).connect(this.windGain).connect(audio.sfxBus);
  }

  update(skid: number, rumble: number, speed: number): void {
    const now = this.audio.ctx.currentTime;
    const sp = Math.abs(speed);
    const squeal = Math.pow(clamp(skid, 0, 1), 1.4) * smoothstep(2, 12, sp);
    this.squealGain.gain.setTargetAtTime(squeal * 0.5, now, 0.03);
    this.squealFilter.frequency.setTargetAtTime(900 + skid * 500 + sp * 2, now, 0.05);
    this.rumbleGain.gain.setTargetAtTime(clamp(rumble, 0, 1) * smoothstep(3, 30, sp) * 0.9, now, 0.05);
    this.windGain.gain.setTargetAtTime(Math.pow(sp / 90, 2) * 0.32, now, 0.1);
  }
}
