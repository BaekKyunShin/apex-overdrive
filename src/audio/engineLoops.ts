import type { CarSpec } from '../sim/vehicle/types';
import { ENGINE_VOICES, engineBands, synthEngineLoop } from './engineSynth';

/** 엔진 루프를 합성하는 표본화 주파수(재생할 때 컨텍스트가 맞춰 준다). */
export const ENGINE_LOOP_RATE = 32000;

type Engine = CarSpec['engine'];

/** 한 rpm 구간의 루프 한 쌍: 가속(on)·감속(off). */
export interface EngineLoop {
  rpm: number;
  on: Float32Array<ArrayBuffer>;
  off: Float32Array<ArrayBuffer>;
}

/** 루프를 까는 가장 낮은 rpm: 전기 모터는 공회전이 없어 600부터. */
export function engineFloorRpm(engine: Engine): number {
  return engine.electric ? 600 : engine.idleRpm;
}

function loopAt(engine: Engine, rpm: number): EngineLoop {
  const voice = ENGINE_VOICES[engine.sound];
  return { rpm, on: synthEngineLoop(voice, rpm, 'on', ENGINE_LOOP_RATE), off: synthEngineLoop(voice, rpm, 'off', ENGINE_LOOP_RATE) };
}

/** 엔진 소리 한 벌(공회전~레드라인의 rpm 구간마다 한 쌍)을 한꺼번에 만든다. 차 한 대에 수십 ms 걸린다. */
export function synthEngineLoops(engine: Engine): EngineLoop[] {
  return engineBands(engineFloorRpm(engine), engine.redlineRpm).map((rpm) => loopAt(engine, rpm));
}

function keyOf(engine: Engine): string {
  return `${engine.sound}|${engineFloorRpm(engine)}|${engine.redlineRpm}`;
}

/**
 * 엔진 루프를 조각내어 만들고 보관한다: 한 번에 한 구간(수 ms)씩 만들고 사이마다 쉬어(pause) 한 프레임을 길게 막지 않는다.
 * 순수 계산이라 오디오 컨텍스트 없이(첫 입력 전에도) 미리 만들어 둘 수 있다.
 */
export class EngineLoopBank {
  private readonly pause: () => Promise<void>;
  private readonly done = new Map<string, EngineLoop[]>();
  private readonly making = new Map<string, Promise<EngineLoop[]>>();

  constructor(pause: () => Promise<void> = () => new Promise((next) => setTimeout(next, 0))) {
    this.pause = pause;
  }

  /** 다 만들어 둔 것이 있으면 돌려준다. */
  get(engine: Engine): EngineLoop[] | undefined {
    return this.done.get(keyOf(engine));
  }

  /** 만들어 둔 것을 주거나, 없으면 조각내어 만든다(만드는 중이면 그 작업을 기다린다). */
  prepare(engine: Engine): Promise<EngineLoop[]> {
    const key = keyOf(engine);
    const ready = this.done.get(key);
    if (ready) return Promise.resolve(ready);
    let job = this.making.get(key);
    if (!job) {
      job = this.make(engine).then((loops) => {
        this.done.set(key, loops);
        this.making.delete(key);
        return loops;
      });
      this.making.set(key, job);
    }
    return job;
  }

  private async make(engine: Engine): Promise<EngineLoop[]> {
    const loops: EngineLoop[] = [];
    for (const rpm of engineBands(engineFloorRpm(engine), engine.redlineRpm)) {
      await this.pause();
      loops.push(loopAt(engine, rpm));
    }
    return loops;
  }
}
