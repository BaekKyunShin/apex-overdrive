import type { Scene, WebGLRenderer } from 'three';
import { describe, expect, it } from 'vitest';
import { Game } from './Game';
import { parseLaunchParams } from './launchParams';

const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

interface Inside {
  scene: Scene;
  renderer: WebGLRenderer;
  env: { releaseSkies(): void };
}

/** GPU 자원 수가 1초 동안 그대로일 때까지(텍스처·하늘 사진이 늦게 올라오는 것을 기다린다). */
async function settle(r: WebGLRenderer): Promise<{ geometries: number; textures: number }> {
  let last = '';
  let still = 0;
  for (let k = 0; k < 60 && still < 4; k++) {
    await wait(250);
    const now = `${r.info.memory.geometries}/${r.info.memory.textures}`;
    still = now === last ? still + 1 : 0;
    last = now;
  }
  return { geometries: r.info.memory.geometries, textures: r.info.memory.textures };
}

describe('Game.setTrack — 실행 중 트랙 바꾸기', () => {
  it('도심 → 해안 → 도심: 트랙·장면이 바뀌고, 두 번 왕복해도 GPU 자원이 늘지 않는다', { timeout: 300_000 }, async () => {
    const canvas = document.createElement('canvas');
    const ui = document.createElement('div');
    document.body.append(canvas, ui);
    // 차는 직접 만든 모델로(실사 모델을 받는 동안 자원 수가 흔들리지 않게: 개발 모델 경로는 워크트리에 없어 바로 실패한다).
    const game = new Game(canvas, ui, parseLaunchParams('?track=city&quality=medium&devmodel=1'));
    const { scene, renderer, env } = game as unknown as Inside;
    game.showMenu();
    // 메뉴는 레이스 설정에서 넘겨 볼 다른 하늘 사진을 뒤에서 조금씩 올린다: 자원 수가 계속 늘어 누수와 섞이므로 멈춘다.
    env.releaseSkies();
    game.start();
    expect(game.trackId).toBe('city');
    const base = await settle(renderer);
    console.log('[trackswap] base', base);

    const swaps: number[] = [];
    for (const id of ['coast', 'city', 'coast', 'city']) {
      const t0 = performance.now();
      game.setTrack(id);
      swaps.push(performance.now() - t0);
      expect(game.trackId).toBe(id);
      expect(scene.getObjectByName(`track:${id}`)).toBeDefined();
      expect(scene.getObjectByName(`track:${id === 'city' ? 'coast' : 'city'}`)).toBeUndefined();
      console.log('[trackswap] settled', id, await settle(renderer));
    }
    console.log('[trackswap] ms', swaps.map((t) => Math.round(t)).join(' '));

    const after = await settle(renderer);
    console.log('[trackswap] memory', base, after);
    expect(after.geometries).toBeGreaterThanOrEqual(base.geometries * 0.95);
    expect(after.geometries).toBeLessThanOrEqual(base.geometries * 1.05);
    expect(after.textures).toBeGreaterThanOrEqual(base.textures * 0.95);
    expect(after.textures).toBeLessThanOrEqual(base.textures * 1.05);
  });

  it('같은 트랙·없는 트랙이면 아무것도 하지 않는다', { timeout: 60_000 }, async () => {
    const canvas = document.createElement('canvas');
    const ui = document.createElement('div');
    document.body.append(canvas, ui);
    const game = new Game(canvas, ui, parseLaunchParams('?track=coast&quality=low&devmodel=1'));
    const { scene } = game as unknown as Inside;
    game.showMenu();
    const group = scene.getObjectByName('track:coast');
    expect(group).toBeDefined();
    game.setTrack('coast');
    game.setTrack('nowhere');
    expect(game.trackId).toBe('coast');
    expect(scene.getObjectByName('track:coast')).toBe(group);
  });
});
