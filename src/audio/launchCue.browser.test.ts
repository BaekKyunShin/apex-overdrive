import { describe, expect, it } from 'vitest';
import { CARS } from '../data/cars';
import { AudioEngine, EngineVoice } from './AudioEngine';
import { LAUNCH_CUE, launchCue } from './launchCue';

const SR = 44100;
const SPEC = CARS.find((c) => c.id === 'porsche-911-gt3-rs')!;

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

/** 일정한 엔진 소리 2.5초. cueAt(초)을 주면 그 순간 GO(launchCue)를 건다. */
async function render(cueAt?: number): Promise<AudioBuffer> {
  const ctx = new OfflineAudioContext(2, SR * 2.5, SR);
  const audio = new AudioEngine(ctx);
  new EngineVoice(audio, SPEC).update(4500, 1, false, false, 1 / 60);
  if (cueAt !== undefined)
    void ctx.suspend(cueAt).then(() => {
      launchCue(audio);
      void ctx.resume();
    });
  return ctx.startRendering();
}

describe('GO 순간 엔진 굉음 강조(소리 접점)', () => {
  it('GO 직후 엔진 소리가 잠깐 커졌다가 원래 크기로 돌아온다', async () => {
    const cued = await render(0.5);
    const plain = await render();
    const at = LAUNCH_CUE.attack + 0.5;
    const swell = rms(cued, at + 0.05, at + 0.3) / rms(plain, at + 0.05, at + 0.3);
    const after = rms(cued, 2.1, 2.4) / rms(plain, 2.1, 2.4);
    console.log(`GO 강조 ${swell.toFixed(2)}배, 2초 뒤 ${after.toFixed(2)}배`);
    expect(swell).toBeGreaterThan(1.25);
    expect(after).toBeGreaterThan(0.9);
    expect(after).toBeLessThan(1.12);
  });
});
