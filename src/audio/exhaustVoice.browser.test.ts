import { describe, expect, it } from 'vitest';
import { CARS } from '../data/cars';
import { AudioEngine, EngineVoice } from './AudioEngine';
import { ExhaustEvents, ExhaustVoice } from './exhaustVoice';

const SR = 44100;
const NA = CARS.find((c) => c.id === 'porsche-911-gt3-rs')!;
const TURBO = CARS.find((c) => c.id === 'nissan-gtr-nismo')!;

async function render(seconds: number, setup: (a: AudioEngine) => void): Promise<AudioBuffer> {
  const ctx = new OfflineAudioContext(2, Math.round(SR * seconds), SR);
  setup(new AudioEngine(ctx));
  return ctx.startRendering();
}

function rms(buf: AudioBuffer, t0: number, t1: number): number {
  const a = Math.floor(t0 * SR);
  const b = Math.min(buf.length, Math.floor(t1 * SR));
  let sum = 0;
  for (let c = 0; c < buf.numberOfChannels; c++) {
    const d = buf.getChannelData(c);
    for (let i = a; i < b; i++) sum += d[i]! * d[i]!;
  }
  return Math.sqrt(sum / ((b - a) * buf.numberOfChannels));
}

/** win초 창으로 자른 RMS 열(소리 크기 곡선). */
function envelope(buf: AudioBuffer, t0: number, t1: number, win: number): number[] {
  const out: number[] = [];
  for (let t = t0; t + win <= t1 + 1e-9; t += win) out.push(rms(buf, t, t + win));
  return out;
}

function peak(buf: AudioBuffer): number {
  let p = 0;
  for (let c = 0; c < buf.numberOfChannels; c++) for (const v of buf.getChannelData(c)) p = Math.max(p, Math.abs(v));
  return p;
}

const db = (x: number, ref: number): number => 20 * Math.log10(Math.max(x, 1e-9) / ref);

/** 풀가속 고회전 엔진 크기(기준). */
async function engineLevel(): Promise<number> {
  return rms(await render(1.6, (a) => new EngineVoice(a, NA).update(8000, 1, false, false, 1 / 60)), 1, 1.5);
}

const spec = (c: typeof NA) => ({ electric: c.engine.electric, turbo: c.engine.turbo, cylinders: c.engine.cylinders, redlineRpm: c.engine.redlineRpm });

/** 0.5초 풀가속 뒤 가속을 뗐을 때 사건 일정을 그대로 소리로 낸다(엔진 소리 없이). */
function crackle(a: AudioEngine, liftAt = 0.5, seconds = 2.5): void {
  const ex = new ExhaustVoice(a, spec(NA));
  const ev = new ExhaustEvents(3);
  const dt = 1 / 60;
  for (let t = 0; t < seconds; t += dt) {
    const f = ev.update(dt, { rpm: 8400, throttle: t < liftAt ? 1 : 0, gear: 4, redline: NA.engine.redlineRpm, electric: false, limiter: false });
    for (const v of f.pops) ex.pop(v, t);
  }
}

describe('배기 손맛 소리 크기(오프라인 렌더)', () => {
  it('오버런 팡팡: 하나하나는 엔진만큼 또렷하게 튀고, 전체로는 엔진보다 작으며, 2초 안에 조용해진다', async () => {
    const eng = await engineLevel();
    const buf = await render(2.5, (a) => crackle(a));
    const env = envelope(buf, 0.5, 1.9, 0.01);
    const loudest = Math.max(...env);
    const overall = rms(buf, 0.5, 1.8);
    console.log(`팡팡 봉우리(10ms) ${db(loudest, eng).toFixed(1)}dB, 크래클 전체 ${db(overall, eng).toFixed(1)}dB, 끝 ${db(rms(buf, 2.1, 2.5), eng).toFixed(1)}dB`);
    expect(db(loudest, eng)).toBeGreaterThan(-8);
    expect(db(loudest, eng)).toBeLessThan(4);
    expect(db(overall, eng)).toBeGreaterThan(-22);
    expect(db(overall, eng)).toBeLessThan(-6);
    expect(db(rms(buf, 2.1, 2.5), eng)).toBeLessThan(-45);
    // 가속 중(뗀 순간 전)에는 조용하다.
    expect(db(rms(buf, 0, 0.45), eng)).toBeLessThan(-45);
  });

  it('레브 리미터: 엔진 소리를 초당 약 13번 끊었다 붙인다(깊이 6dB 넘게), 리미터 없으면 고르다', async () => {
    const at = (bounce: boolean) =>
      render(1.6, (a) => {
        const e = new EngineVoice(a, NA);
        e.update(NA.engine.redlineRpm, 1, true, false, 1 / 60);
        const ex = new ExhaustVoice(a, spec(NA));
        ex.attach(e.gate);
        if (bounce) ex.bounce(0.6, 1.5);
      });
    const depth = (env: number[]): number => {
      const s = [...env].sort((x, y) => x - y);
      return db(s[Math.floor(s.length * 0.9)]!, s[Math.floor(s.length * 0.1)]!);
    };
    const on = envelope(await at(true), 0.7, 1.4, 0.005);
    const off = envelope(await at(false), 0.7, 1.4, 0.005);
    // 끊김 주기: 소리 크기 곡선의 자기상관이 가장 큰 지연
    const mean = on.reduce((s, v) => s + v, 0) / on.length;
    let bestLag = 0;
    let best = -Infinity;
    for (let lag = 8; lag <= 30; lag++) {
      let r = 0;
      for (let i = 0; i + lag < on.length; i++) r += (on[i]! - mean) * (on[i + lag]! - mean);
      if (r > best) {
        best = r;
        bestLag = lag;
      }
    }
    // 붙는 순간의 크기는 리미터 없는 같은 rpm 엔진과 크게 다르지 않아야 '멀리서 나는 소리'가 되지 않는다.
    const normal = rms(await render(1.6, (a) => new EngineVoice(a, NA).update(NA.engine.redlineRpm, 1, false, false, 1 / 60)), 1, 1.5);
    const loudOn = [...on].sort((x, y) => x - y)[Math.floor(on.length * 0.9)]!;
    console.log(`리미터 바운스 주기 ${bestLag * 5}ms, 깊이 ${depth(on).toFixed(1)}dB(없을 때 ${depth(off).toFixed(1)}dB), 붙는 순간 ${db(loudOn, normal).toFixed(1)}dB`);
    expect(bestLag * 5).toBeGreaterThan(60);
    expect(bestLag * 5).toBeLessThan(95);
    expect(depth(on)).toBeGreaterThan(6);
    expect(depth(off)).toBeLessThan(4);
    expect(db(loudOn, normal)).toBeGreaterThan(-6);
  });

  it('올려 변속 부앙: 엔진이 잠깐 끊겼다가(−5dB 넘게) 부풀며 돌아오고(+1.5dB 넘게) 곧 제 크기로', async () => {
    const buf = await render(1.8, (a) => {
      const e = new EngineVoice(a, NA);
      e.update(8800, 1, false, false, 1 / 60);
      const ex = new ExhaustVoice(a, spec(NA));
      ex.attach(e.gate);
      ex.upshift(0.98, 8800, 0.8);
    });
    const steady = rms(buf, 0.55, 0.78);
    const dip = rms(buf, 0.825, 0.865);
    const swell = rms(buf, 0.9, 0.97);
    const after = rms(buf, 1.35, 1.6);
    console.log(`변속: 끊김 ${db(dip, steady).toFixed(1)}dB, 부풂 ${db(swell, steady).toFixed(1)}dB, 뒤 ${db(after, steady).toFixed(1)}dB`);
    expect(db(dip, steady)).toBeLessThan(-5);
    expect(db(swell, steady)).toBeGreaterThan(2);
    expect(Math.abs(db(after, steady))).toBeLessThan(1.5);
  });

  it('터보 블로오프 투투투: 0.3초 안에 끝나는 떨리는 바람, 엔진보다 작게', async () => {
    const eng = await engineLevel();
    const buf = await render(0.8, (a) => new ExhaustVoice(a, spec(TURBO)).flutter(0.13, 0.2));
    const level = rms(buf, 0.2, 0.46);
    const env = envelope(buf, 0.2, 0.46, 0.006);
    let bumps = 0;
    for (let i = 1; i + 1 < env.length; i++) if (env[i]! > env[i - 1]! && env[i]! >= env[i + 1]! && env[i]! > Math.max(...env) * 0.2) bumps++;
    console.log(`블로오프 ${db(level, eng).toFixed(1)}dB, 떨림 ${bumps}번`);
    expect(db(level, eng)).toBeGreaterThan(-26);
    expect(db(level, eng)).toBeLessThan(-8);
    expect(bumps).toBeGreaterThanOrEqual(3);
    expect(db(rms(buf, 0.55, 0.8), eng)).toBeLessThan(-50);
  });

  it('엔진 + 리미터 + 변속 + 팡팡을 한꺼번에 내도 출력이 넘치지 않는다', async () => {
    const buf = await render(2.5, (a) => {
      const e = new EngineVoice(a, TURBO);
      e.update(TURBO.engine.redlineRpm, 1, true, false, 1 / 60);
      const ex = new ExhaustVoice(a, spec(TURBO));
      ex.attach(e.gate);
      ex.bounce(0.3, 0.9);
      ex.upshift(1, TURBO.engine.redlineRpm, 1);
      crackle(a, 1.2, 2.5);
      for (let k = 0; k < 6; k++) ex.pop(1, 1.5 + k * 0.01);
    });
    const p = peak(buf);
    expect(Number.isFinite(p)).toBe(true);
    expect(p).toBeLessThan(1);
  });
});
