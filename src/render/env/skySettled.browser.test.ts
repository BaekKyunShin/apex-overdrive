import { Scene, WebGLRenderer } from 'three';
import { describe, expect, it } from 'vitest';
import { resolveConditions } from '../../data/conditions';
import { qualitySettings } from '../core/quality';
import { Environment } from './environment';

async function until(done: () => boolean, ms = 30_000): Promise<void> {
  const start = performance.now();
  while (!done()) {
    if (performance.now() - start > ms) throw new Error('시간 초과');
    await new Promise((r) => setTimeout(r, 20));
  }
}

describe('하늘 사진이 자리 잡았는지(Environment.skySettled — 첫 화면을 열 때 기다린다)', () => {
  it('사진을 받는 동안(계산 하늘)은 거짓, 받아서 하늘에 끼우면 참. 이미 받아 둔 하늘로 바꾸면 곧바로 참', async () => {
    const renderer = new WebGLRenderer({ canvas: document.createElement('canvas') });
    renderer.setSize(64, 64, false);
    const env = new Environment(new Scene(), renderer, qualitySettings('low'));
    env.apply(resolveConditions('sunset', 'clear'));
    expect(env.skySettled).toBe(false);
    await until(() => env.skySettled);
    expect(env.heldSkies).toContain('sunset');

    // 아직 안 받은 하늘로 바꾸면 다시 거짓이 됐다가 받으면 참.
    env.apply(resolveConditions('night', 'clear'));
    expect(env.skySettled).toBe(false);
    await until(() => env.skySettled);

    // 받아 둔 하늘로 돌아가면 곧바로 참.
    env.apply(resolveConditions('sunset', 'clear'));
    expect(env.skySettled).toBe(true);
    renderer.dispose();
  }, 60_000);
});
