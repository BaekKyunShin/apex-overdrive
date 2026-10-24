import { describe, expect, it } from 'vitest';
import { CARS } from '../data/cars';
import { AudioEngine, EngineVoice, RoadVoice } from './AudioEngine';
import { whooshShape } from './passBy';

const SR = 44100;
const SPEC = CARS.find((c) => c.id === 'porsche-911-gt3-rs')!;

async function render(seconds: number, setup: (a: AudioEngine) => void): Promise<AudioBuffer> {
  const ctx = new OfflineAudioContext(2, Math.round(SR * seconds), SR);
  setup(new AudioEngine(ctx));
  return ctx.startRendering();
}

/** 구간(초) RMS(두 채널 평균). */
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

function channelRms(buf: AudioBuffer, ch: number, t0: number, t1: number): number {
  const d = buf.getChannelData(ch);
  let sum = 0;
  const a = Math.floor(t0 * SR);
  const b = Math.floor(t1 * SR);
  for (let i = a; i < b; i++) sum += d[i]! * d[i]!;
  return Math.sqrt(sum / (b - a));
}

function peak(buf: AudioBuffer): number {
  let p = 0;
  for (let c = 0; c < buf.numberOfChannels; c++) for (const v of buf.getChannelData(c)) p = Math.max(p, Math.abs(v));
  return p;
}

const db = (x: number, ref: number): number => 20 * Math.log10(x / ref);

/** 시속 200km 풀가속 엔진(기준 크기). */
function engine(a: AudioEngine): void {
  new EngineVoice(a, SPEC).update(7200, 1, false, false, 1 / 60);
}

describe('속도감 소리 크기(오프라인 렌더)', () => {
  it('고속 바람·노면 소리는 엔진보다 작지만 들리고, 서 있으면 조용하다', async () => {
    const eng = rms(await render(1.6, engine), 1, 1.5);
    const fast = rms(await render(1.6, (a) => new RoadVoice(a).update(0, 0, 200 / 3.6)), 1, 1.5);
    const still = rms(await render(1.6, (a) => new RoadVoice(a).update(0, 0, 0)), 1, 1.5);
    console.log(`엔진 RMS ${eng.toFixed(3)}, 바람·노면(200km/h) ${db(fast, eng).toFixed(1)}dB, 정지 ${db(Math.max(still, 1e-9), eng).toFixed(1)}dB`);
    expect(db(fast, eng)).toBeGreaterThan(-20);
    expect(db(fast, eng)).toBeLessThan(-5);
    expect(db(Math.max(still, 1e-9), eng)).toBeLessThan(-45);
  });

  it('바람은 빨라질수록 커진다(시속 120 → 240km에서 6dB 넘게)', async () => {
    const at = async (kmh: number): Promise<number> => rms(await render(1.4, (a) => new RoadVoice(a).update(0, 0, kmh / 3.6)), 0.9, 1.3);
    expect(db(await at(240), await at(120))).toBeGreaterThan(6);
  });

  it('가로등 휙 소리는 엔진보다 조금 작게 또렷이 들리고, 왼쪽 물체는 왼쪽 채널이 크다', async () => {
    const eng = rms(await render(1.6, engine), 1, 1.5);
    const s = whooshShape({ kind: 'lamp', pan: -0.85, distance: 3, speed: 200 / 3.6, overtaken: false });
    const buf = await render(0.8, (a) => a.whoosh(s, 0.2));
    const w = rms(buf, 0.2, 0.2 + s.attack + s.release);
    console.log(`휙(가로등 3m, 200km/h) ${db(w, eng).toFixed(1)}dB, 길이 ${((s.attack + s.release) * 1000).toFixed(0)}ms`);
    expect(db(w, eng)).toBeGreaterThan(-16);
    expect(db(w, eng)).toBeLessThan(-2);
    expect(channelRms(buf, 0, 0.2, 0.5)).toBeGreaterThan(channelRms(buf, 1, 0.2, 0.5) * 2);
    // 끝나면 조용하다
    expect(rms(buf, 0.65, 0.8)).toBeLessThan(w * 0.05);
  });

  it('니트로 폭발음은 짧고 굵게, 클리핑 없이', async () => {
    const eng = rms(await render(1.6, engine), 1, 1.5);
    const buf = await render(1, (a) => a.boost(0.1));
    const b = rms(buf, 0.1, 0.5);
    console.log(`니트로 폭발음 ${db(b, eng).toFixed(1)}dB`);
    expect(db(b, eng)).toBeGreaterThan(-12);
    expect(db(b, eng)).toBeLessThan(2);
    expect(rms(buf, 0.85, 1)).toBeLessThan(b * 0.05);
  });

  it('엔진 + 바람·노면 + 휙 여러 개 + 니트로를 한꺼번에 내도 출력이 넘치지 않는다', async () => {
    const buf = await render(1.2, (a) => {
      engine(a);
      new RoadVoice(a).update(0.3, 1, 300 / 3.6);
      for (let k = 0; k < 6; k++) a.whoosh(whooshShape({ kind: 'car', pan: k % 2 ? 0.85 : -0.85, distance: 1, speed: 30, overtaken: false }), 0.3 + k * 0.01);
      a.boost(0.3);
    });
    const p = peak(buf);
    expect(Number.isFinite(p)).toBe(true);
    expect(p).toBeLessThan(1);
  });
});
