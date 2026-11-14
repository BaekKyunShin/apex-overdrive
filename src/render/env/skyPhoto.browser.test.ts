import { Mesh, MeshBasicMaterial, OrthographicCamera, PlaneGeometry, Scene, TextureLoader, WebGLRenderer, type Texture } from 'three';
import { describe, expect, it } from 'vitest';
import { SKY_STRIPS, SkyPhotoUpload, configureSkyPhoto, decodeSkyPhoto } from './skyPhoto';

const W = 256;
const H = 64;
const URL = `${import.meta.env.BASE_URL}assets/sky/sunset.webp`;

function makeRenderer(): WebGLRenderer {
  const renderer = new WebGLRenderer({ canvas: document.createElement('canvas'), preserveDrawingBuffer: true });
  renderer.setSize(W, H, false);
  return renderer;
}

/** 텍스처를 화면 가득 사각형에 uv 그대로 그려 픽셀을 읽는다. */
function draw(renderer: WebGLRenderer, map: Texture): Uint8Array {
  const scene = new Scene();
  scene.add(new Mesh(new PlaneGeometry(2, 2), new MeshBasicMaterial({ map })));
  renderer.render(scene, new OrthographicCamera(-1, 1, 1, -1, 0, 1));
  const gl = renderer.getContext();
  const px = new Uint8Array(W * H * 4);
  gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px);
  return px;
}

/** 가로 x0~x1 구간에서 두 그림의 가장 큰 차이. */
function maxDiff(a: Uint8Array, b: Uint8Array, x0 = 0, x1 = W): number {
  let m = 0;
  for (let y = 0; y < H; y++) for (let i = (y * W + x0) * 4; i < (y * W + x1) * 4; i++) m = Math.max(m, Math.abs(a[i]! - b[i]!));
  return m;
}

/** 위아래를 뒤집은 픽셀. */
function flipped(px: Uint8Array): Uint8Array {
  const out = new Uint8Array(px.length);
  for (let y = 0; y < H; y++) out.set(px.subarray(y * W * 4, (y + 1) * W * 4), (H - 1 - y) * W * 4);
  return out;
}

describe('하늘 사진 미리 올리기(decodeSkyPhoto · SkyPhotoUpload)', () => {
  it('다른 스레드에서 디코드해 세로 띠로 자른다: 띠를 이으면 원본 크기다', async () => {
    const parts = await decodeSkyPhoto(URL);
    expect(parts.strips).toHaveLength(SKY_STRIPS);
    expect(parts.width).toBe(8192);
    expect(parts.height).toBe(2048);
    expect(parts.strips.reduce((s, b) => s + b.width, 0)).toBe(parts.width);
    for (const b of parts.strips) {
      expect(b).toBeInstanceOf(ImageBitmap);
      expect(b.height).toBe(parts.height);
      b.close();
    }
  });

  it('띠를 하나씩 올려 다 채운 텍스처는 기존 방식(TextureLoader)과 같은 방향·색으로 그려진다(밉맵 포함)', async () => {
    const renderer = makeRenderer();
    const loaded = configureSkyPhoto(await new TextureLoader().loadAsync(URL), 1);
    const want = draw(renderer, loaded);
    // 하늘 사진은 위(천정)와 아래(지평선)가 다르다: 뒤집히면 이 검사에서 드러난다.
    expect(maxDiff(want, flipped(want))).toBeGreaterThan(30);

    const upload = new SkyPhotoUpload(await decodeSkyPhoto(URL), 1);
    let steps = 0;
    expect(upload.done).toBe(false);
    while (!upload.step(renderer)) steps++;
    // 프레임마다 띠 하나: 띠 수만큼 불러야 끝난다.
    expect(steps + 1).toBe(SKY_STRIPS);
    expect(upload.done).toBe(true);
    expect(renderer.getContext().getError()).toBe(0);
    // 화면(256 × 64)은 사진보다 훨씬 작아 밉맵을 읽는다: 밉맵이 다 채운 뒤에 만들어졌어야 같다.
    expect(maxDiff(want, draw(renderer, upload.texture))).toBeLessThanOrEqual(2);
    // 더 불러도 아무 일도 없다.
    expect(upload.step(renderer)).toBe(true);
    loaded.dispose();
    upload.dispose();
    renderer.dispose();
  });

  it('남은 띠를 한꺼번에 올려도(finish) 같은 그림이고, 올리다 만 것은 버릴 수 있다', async () => {
    const renderer = makeRenderer();
    const loaded = configureSkyPhoto(await new TextureLoader().loadAsync(URL), 1);
    const want = draw(renderer, loaded);
    const upload = new SkyPhotoUpload(await decodeSkyPhoto(URL), 1);
    upload.step(renderer);
    upload.step(renderer);
    upload.finish(renderer);
    expect(upload.done).toBe(true);
    expect(maxDiff(want, draw(renderer, upload.texture))).toBeLessThanOrEqual(2);
    upload.dispose();
    const half = new SkyPhotoUpload(await decodeSkyPhoto(URL), 1);
    half.step(renderer);
    half.dispose();
    expect(half.done).toBe(true);
    expect(renderer.getContext().getError()).toBe(0);
    loaded.dispose();
    renderer.dispose();
  });
});
