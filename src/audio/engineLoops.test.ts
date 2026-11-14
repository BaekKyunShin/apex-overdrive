import { describe, expect, it } from 'vitest';
import { CARS } from '../data/cars';
import { EngineLoopBank, ENGINE_LOOP_RATE, synthEngineLoops } from './engineLoops';
import { ENGINE_VOICES, engineBands, synthEngineLoop } from './engineSynth';

const F6 = CARS.find((c) => c.id === 'porsche-911-gt3-rs')!.engine;
const V8 = CARS.find((c) => c.id === 'ford-mustang-gt500')!.engine;
const EV = CARS.find((c) => c.id === 'porsche-taycan-turbo-gt')!.engine;

describe('엔진 루프 한 벌', () => {
  it('공회전부터 레드라인까지 rpm 구간마다 가속(on)·감속(off) 루프 한 쌍', () => {
    const loops = synthEngineLoops(F6);
    expect(loops.map((l) => l.rpm)).toEqual(engineBands(F6.idleRpm, F6.redlineRpm));
    const mid = loops[3]!;
    expect(mid.on).toEqual(synthEngineLoop(ENGINE_VOICES[F6.sound], mid.rpm, 'on', ENGINE_LOOP_RATE));
    expect(mid.off).toEqual(synthEngineLoop(ENGINE_VOICES[F6.sound], mid.rpm, 'off', ENGINE_LOOP_RATE));
  });

  it('전기차는 공회전이 없어 600rpm부터 깐다', () => {
    expect(synthEngineLoops(EV)[0]!.rpm).toBe(600);
  });
});

describe('엔진 루프 조각내어 만들기', () => {
  it('한 번에 한 구간씩 만들고 사이마다 쉰다(한 프레임을 길게 막지 않는다). 결과는 한꺼번에 만든 것과 같다', async () => {
    let pauses = 0;
    const bank = new EngineLoopBank(() => {
      pauses++;
      return Promise.resolve();
    });
    expect(bank.get(F6)).toBeUndefined();
    const loops = await bank.prepare(F6);
    expect(loops).toEqual(synthEngineLoops(F6));
    expect(pauses).toBe(loops.length);
    expect(bank.get(F6)).toBe(loops);
  });

  it('한 번 만든 것은 다시 만들지 않고, 만드는 중에 또 달라고 하면 같은 작업을 기다린다', async () => {
    let pauses = 0;
    const bank = new EngineLoopBank(() => {
      pauses++;
      return Promise.resolve();
    });
    const [a, b] = await Promise.all([bank.prepare(V8), bank.prepare(V8)]);
    expect(a).toBe(b);
    const made = pauses;
    expect(await bank.prepare(V8)).toBe(a);
    expect(pauses).toBe(made);
  });

  it('엔진이 다르면 따로 만든다', async () => {
    const bank = new EngineLoopBank(() => Promise.resolve());
    const a = await bank.prepare(F6);
    const b = await bank.prepare(V8);
    expect(a).not.toBe(b);
    expect(b[0]!.on).not.toEqual(a[0]!.on);
  });
});
