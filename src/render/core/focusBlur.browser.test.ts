import { BoxGeometry, Color, Mesh, MeshBasicMaterial, PerspectiveCamera, PlaneGeometry, Scene, ShaderMaterial } from 'three';
import { describe, expect, it } from 'vitest';
import { RenderPipeline } from './pipeline';
import { qualitySettings } from './quality';

const W = 480;
const H = 320;

interface Shot {
  px: Uint8Array;
  glError: number;
  calls: number;
  programs: number;
}

interface Opts {
  /** 패스를 넣을지(파이프라인 옵션). */
  pass: boolean;
  /** 세기(0 = 꺼짐). */
  strength?: number;
  /** 먼 배경: 가는 세로 줄무늬(true) 또는 민 색. */
  stripes?: boolean;
  /** 그리기 전에 켜고 끄기를 되풀이한다. */
  toggle?: number;
  /** 그리기 전에 해상도 단계를 한 번 바꿨다 되돌린다. */
  resize?: boolean;
  /** 그리기 전에 끄고 버퍼를 내놓았다가(레이스) 다시 켠다(메뉴로 돌아옴). */
  release?: boolean;
}

/**
 * 카메라 앞 6m에 빨간 상자(초점 안), 30m에 배경 판(초점 밖). 초점: 8m부터 흐려져 26m에서 완전히.
 */
function render(o: Opts): Shot {
  const canvas = document.createElement('canvas');
  const scene = new Scene();
  scene.background = new Color(0.02, 0.05, 0.3);
  const far = new Mesh(
    new PlaneGeometry(60, 40),
    o.stripes
      ? new ShaderMaterial({
          vertexShader: 'varying vec2 vUv;\nvoid main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
          fragmentShader: 'varying vec2 vUv;\nvoid main() { gl_FragColor = vec4(vec3(step(0.5, fract(vUv.x * 240.0)) * 0.8 + 0.02), 1.0); }',
        })
      : new MeshBasicMaterial({ color: new Color(0.02, 0.05, 0.3) }),
  );
  far.position.set(0, 0, -30);
  scene.add(far);
  const box = new Mesh(new BoxGeometry(2, 2, 0.4), new MeshBasicMaterial({ color: new Color(0.9, 0.02, 0.02) }));
  box.position.set(0, 0, -6);
  scene.add(box);
  const camera = new PerspectiveCamera(40, W / H, 0.2, 500);
  camera.position.set(0, 0, 0);
  camera.lookAt(0, 0, -10);
  camera.updateMatrixWorld();
  const p = new RenderPipeline(canvas, scene, camera, qualitySettings('low'), { preserveDrawingBuffer: true, focus: o.pass, speedEffect: false });
  p.setSize(W, H, 1);
  p.finish.grain = 0;
  p.bloom.intensity = 0;
  p.setFocus(8, 18, o.strength ?? 0);
  p.render(1 / 60);
  const programs = p.renderer.info.programs?.length ?? 0;
  for (let k = 0; k < (o.toggle ?? 0); k++) {
    p.setFocus(8, 18, k % 2 ? (o.strength ?? 0) : 0);
    p.render(1 / 60);
  }
  if (o.resize) {
    p.setSize(W / 2, H / 2, 1);
    p.render(1 / 60);
    p.setSize(W, H, 1);
  }
  if (o.release) {
    p.clearFocus();
    p.render(1 / 60);
  }
  p.setFocus(8, 18, o.strength ?? 0);
  p.render(1 / 60);
  const gl = p.renderer.getContext();
  const px = new Uint8Array(W * H * 4);
  gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px);
  const shot = { px, glError: gl.getError(), calls: p.renderer.info.render.calls, programs: (p.renderer.info.programs?.length ?? 0) - programs };
  p.dispose();
  return shot;
}

const at = (s: Shot, x: number, y: number): [number, number, number] => [s.px[(y * W + x) * 4]!, s.px[(y * W + x) * 4 + 1]!, s.px[(y * W + x) * 4 + 2]!];

function maxDiff(a: Shot, b: Shot, x0 = 0, y0 = 0, x1 = W, y1 = H): number {
  let m = 0;
  for (let y = y0; y < y1; y++)
    for (let x = x0; x < x1; x++) {
      const [p, q] = [at(a, x, y), at(b, x, y)];
      for (let k = 0; k < 3; k++) m = Math.max(m, Math.abs(p[k]! - q[k]!));
    }
  return m;
}

/** 가로 줄(y)에서 이웃 픽셀 밝기 차의 평균(줄무늬가 또렷할수록 크다). x0~x1 구간. */
function contrast(s: Shot, y: number, x0: number, x1: number): number {
  let sum = 0;
  for (let x = x0; x < x1 - 1; x++) sum += Math.abs(at(s, x + 1, y)[1] - at(s, x, y)[1]);
  return sum / (x1 - x0 - 1);
}

/** 빨간 상자가 차지하는 화면 범위(빨강이 강한 픽셀). */
function boxBounds(s: Shot): { x0: number; x1: number; y0: number; y1: number } {
  const b = { x0: W, x1: -1, y0: H, y1: -1 };
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const [r, g, bl] = at(s, x, y);
      // 톤매핑을 거친 빨강: 다른 두 채널보다 뚜렷이 크다(배경은 파랑·회색).
      if (r - g > 50 && r - bl > 50) {
        b.x0 = Math.min(b.x0, x);
        b.x1 = Math.max(b.x1, x);
        b.y0 = Math.min(b.y0, y);
        b.y1 = Math.max(b.y1, y);
      }
    }
  return b;
}

describe('메뉴 배경 얕은 피사계 심도(FocusBlur)', () => {
  it('세기 0이면 꺼진다: 패스를 뺀 화면과 같고, 그리기 횟수도 같다(레이스 중 비용 0)', () => {
    const none = render({ pass: false, stripes: true });
    const off = render({ pass: true, strength: 0, stripes: true });
    expect(off.glError).toBe(0);
    expect(maxDiff(none, off)).toBe(0);
    expect(off.calls).toBe(none.calls);
  });

  it('켜면 먼 배경의 가는 무늬가 뭉개지고, 초점 안의 상자는 그대로다', () => {
    const off = render({ pass: true, strength: 0, stripes: true });
    const on = render({ pass: true, strength: 1, stripes: true });
    expect(on.glError).toBe(0);
    const b = boxBounds(off);
    expect(b.x1 - b.x0).toBeGreaterThan(80);
    // 상자 위쪽 배경 줄: 줄무늬 대비가 크게 줄어든다.
    const y = Math.max(4, b.y0 - 30);
    expect(contrast(off, y, 8, W - 8)).toBeGreaterThan(20);
    expect(contrast(on, y, 8, W - 8)).toBeLessThan(contrast(off, y, 8, W - 8) * 0.25);
    // 상자 안쪽(가장자리 2px 안)은 한 단계도 달라지지 않는다.
    expect(maxDiff(off, on, b.x0 + 2, b.y0 + 2, b.x1 - 1, b.y1 - 1)).toBeLessThanOrEqual(1);
    // 그리기 4회(반 해상도 모으기·흐리기·메우기 + 합치기)만 는다.
    expect(on.calls - off.calls).toBe(4);
  });

  it('후광 없음: 민 배경 앞에서는 켜도 화면이 그대로다(상자 색이 배경으로, 배경이 상자 위로 번지지 않는다)', () => {
    const off = render({ pass: true, strength: 0 });
    const on = render({ pass: true, strength: 1 });
    const b = boxBounds(off);
    expect(b.x1 - b.x0).toBeGreaterThan(80);
    // 상자 둘레 24px 띠(번짐 반지름의 여러 배): 배경에 빨강이 섞이면 여기서 드러난다.
    expect(maxDiff(off, on, b.x0 - 24, b.y0 - 24, b.x1 + 25, b.y1 + 25)).toBeLessThanOrEqual(2);
    expect(maxDiff(off, on)).toBeLessThanOrEqual(2);
  });

  it('켜고 끄기를 되풀이해도 셰이더를 다시 만들지 않고, 결과는 한 번 켠 것과 같다', () => {
    const once = render({ pass: true, strength: 1, stripes: true });
    const toggled = render({ pass: true, strength: 1, stripes: true, toggle: 6 });
    expect(toggled.glError).toBe(0);
    // 처음 켠 프레임 뒤로는 프로그램 수가 늘지 않는다.
    expect(toggled.programs).toBe(0);
    expect(maxDiff(once, toggled)).toBeLessThanOrEqual(1);
  });

  it('해상도 단계가 바뀌었다 돌아와도(해상도 자동 조절) 같은 화면이고 GL 오류가 없다', () => {
    const steady = render({ pass: true, strength: 1, stripes: true });
    const resized = render({ pass: true, strength: 1, stripes: true, resize: true });
    expect(resized.glError).toBe(0);
    expect(maxDiff(steady, resized)).toBeLessThanOrEqual(1);
  });

  it('레이스로 넘어가며 버퍼를 내놓았다가 메뉴로 돌아와 다시 켜도 같은 화면이고 셰이더를 다시 만들지 않는다', () => {
    const steady = render({ pass: true, strength: 1, stripes: true });
    const back = render({ pass: true, strength: 1, stripes: true, release: true });
    expect(back.glError).toBe(0);
    expect(back.programs).toBe(0);
    expect(maxDiff(steady, back)).toBeLessThanOrEqual(1);
  });

  it('세기를 낮추면 덜 흐리다(화면 전환 동안 0에서 부드럽게 커진다)', () => {
    const off = render({ pass: true, strength: 0, stripes: true });
    const half = render({ pass: true, strength: 0.35, stripes: true });
    const full = render({ pass: true, strength: 1, stripes: true });
    const y = 6;
    const [c0, c1, c2] = [contrast(off, y, 8, W - 8), contrast(half, y, 8, W - 8), contrast(full, y, 8, W - 8)];
    expect(c1).toBeLessThan(c0);
    expect(c2).toBeLessThan(c1);
  });
});
