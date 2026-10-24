import { EffectComposer, RenderPass } from 'postprocessing';
import { Color, HalfFloatType, Mesh, MeshBasicMaterial, PerspectiveCamera, PlaneGeometry, Scene, WebGLRenderer } from 'three';
import { describe, expect, it } from 'vitest';
import { AutoExposure, type AutoExposureSettings } from './autoExposure';
import { AutoExposurePass } from './autoExposurePass';

const S: AutoExposureSettings = { refLog2: -1, strength: 1, minEv: -2, maxEv: 2, tauUp: 0.5, tauDown: 0.3 };

/** 회색 배경 장면을 GPU 자동 노출 패스에 통과시키는 작은 시험대. */
function rig(gray: number) {
  const canvas = document.createElement('canvas');
  const renderer = new WebGLRenderer({ canvas });
  renderer.setSize(192, 108, false);
  const scene = new Scene();
  const bg = new Color().setRGB(gray, gray, gray);
  scene.background = bg;
  const camera = new PerspectiveCamera(50, 192 / 108, 0.1, 100);
  camera.position.z = 3;
  const composer = new EffectComposer(renderer, { frameBufferType: HalfFloatType });
  composer.addPass(new RenderPass(scene, camera));
  const pass = new AutoExposurePass();
  composer.addPass(pass);
  return {
    renderer,
    scene,
    pass,
    setGray: (g: number) => bg.setRGB(g, g, g),
    frame: (dt: number) => composer.render(dt),
    read: () => pass.read(renderer),
    dispose: () => {
      composer.dispose();
      renderer.dispose();
    },
  };
}

describe('AutoExposurePass(GPU 눈 적응)', () => {
  it('이 브라우저에서 쓸 수 있고 GL 오류가 없다', () => {
    const r = rig(0.25);
    expect(AutoExposurePass.supported(r.renderer)).toBe(true);
    r.pass.configure(1, S);
    r.frame(1 / 60);
    expect(r.renderer.getContext().getError()).toBe(0);
    r.dispose();
  });

  it('고른 HDR 밝기를 log2로 잰다(0.25 → −2, 4 → +2)', () => {
    const r = rig(0.25);
    r.pass.configure(1, S);
    r.frame(1 / 60);
    expect(r.read().metered).toBeCloseTo(-2, 1);
    r.setGray(4);
    // 측광은 2프레임에 한 번
    r.frame(1 / 60);
    r.frame(1 / 60);
    expect(r.read().metered).toBeCloseTo(2, 1);
    r.dispose();
  });

  it('측광은 2프레임에 한 번, 적응은 매 프레임(그리기 1회·2회 번갈아)', () => {
    const r = rig(0.25);
    r.pass.configure(1, S);
    r.frame(1 / 60);
    const calls = (): number => r.renderer.info.render.calls;
    r.renderer.info.autoReset = false;
    r.renderer.info.reset();
    r.frame(1 / 60);
    const skipped = calls();
    r.renderer.info.reset();
    r.frame(1 / 60);
    const updated = calls();
    expect(updated - skipped).toBe(1);
    r.dispose();
  });

  it('설정 직후 첫 프레임은 적응 없이 바로 목표로 맞춘다', () => {
    const r = rig(0.25);
    r.pass.configure(1, S);
    r.frame(1 / 60);
    // 목표 = 1 × (−1 − (−2)) = +1
    expect(r.read().ev).toBeCloseTo(1, 1);
    r.dispose();
  });

  it('적응은 CPU 기준 모델(AutoExposure)과 같다(시간 상수·프레임률 무관)', () => {
    const r = rig(0.25);
    r.pass.configure(1, S);
    const cpu = new AutoExposure();
    cpu.configure(1, S);
    r.frame(1 / 60);
    cpu.update(1 / 60, r.read().metered);
    // 장면이 2스톱 어두워짐(0.0625 → log2 −4): 노출을 매 프레임 천천히 올린다. 30fps·60fps를 섞어도 같은 식.
    // (측광은 2프레임에 한 번이라 사이 프레임은 직전 측광값으로 적응한다 — CPU 모델에도 GPU가 쓴 측광값을 넣는다.)
    r.setGray(0.0625);
    for (let i = 0; i < 24; i++) {
      const dt = i % 3 === 0 ? 1 / 30 : 1 / 60;
      r.frame(dt);
      cpu.update(dt, r.read().metered);
      expect(r.read().ev).toBeCloseTo(cpu.ev, 2);
    }
    expect(r.read().ev).toBeGreaterThan(1.3);
    expect(r.read().ev).toBeLessThan(2);
    r.dispose();
  });

  it('붙잡기(번개)를 켜면 노출 보정이 그대로다', () => {
    const r = rig(0.25);
    r.pass.configure(1, S);
    r.frame(1 / 60);
    const before = r.read().ev;
    r.pass.state.hold = true;
    r.setGray(4);
    for (let i = 0; i < 10; i++) r.frame(1 / 60);
    expect(r.read().ev).toBeCloseTo(before, 3);
    r.pass.state.hold = false;
    r.frame(1 / 60);
    r.frame(1 / 60);
    expect(r.read().ev).toBeLessThan(before);
    r.dispose();
  });

  it('가운데 밝은 물체는 측광값을 올린다(가운데 가중)', () => {
    const plain = rig(0.1);
    plain.pass.configure(1, S);
    plain.frame(1 / 60);
    const lit = rig(0.1);
    lit.scene.add(new Mesh(new PlaneGeometry(1.6, 1.2), new MeshBasicMaterial({ color: new Color().setRGB(1.6, 1.6, 1.6) })));
    lit.pass.configure(1, S);
    lit.frame(1 / 60);
    expect(lit.read().metered).toBeGreaterThan(plain.read().metered + 0.5);
    plain.dispose();
    lit.dispose();
  });
});
