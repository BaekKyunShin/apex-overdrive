import { ClampToEdgeWrapping, DataTexture, LinearFilter, LinearMipmapLinearFilter, RGBAFormat, RepeatWrapping, SRGBColorSpace, Texture, UnsignedByteType, Vector2, type WebGLRenderer } from 'three';

/**
 * 하늘 사진(위쪽 반구 정방형, 8192 × 2048) 텍스처 설정과, 멈춤 없이 미리 올려 두기.
 * 사진 한 장은 GPU에서 밉맵까지 약 89MB다.
 *
 * <img>로 받은 텍스처(TextureLoader)는 처음 그리는 프레임에 주 스레드에서 디코드하고 통째로 올려 120ms쯤 멈춘다.
 * 미리 올릴 때는 (1) 다른 스레드에서 디코드하고(createImageBitmap) (2) 세로 띠로 나눠 프레임마다 한 띠씩 올린다(띠 하나 5ms쯤).
 */

/** 나눠 올리는 세로 띠 수. */
export const SKY_STRIPS = 16;

/** 하늘 사진 텍스처 공통 설정: sRGB, 가로는 이어 붙고(방위) 세로는 끝을 늘인다(고도). */
export function configureSkyPhoto<T extends Texture>(t: T, anisotropy: number): T {
  t.colorSpace = SRGBColorSpace;
  t.wrapS = RepeatWrapping;
  t.wrapT = ClampToEdgeWrapping;
  t.anisotropy = anisotropy;
  return t;
}

/** 디코드한 하늘 사진: 세로 띠(왼쪽부터)로 잘라 둔 비트맵. */
export interface SkyPhotoParts {
  width: number;
  height: number;
  strips: ImageBitmap[];
}

/**
 * 사진을 받아 다른 스레드에서 디코드하고 세로 띠로 잘라 둔다. 주 스레드는 멈추지 않는다.
 * 비트맵은 디코드할 때 위아래를 뒤집어 둔다(비트맵은 올릴 때 flipY를 적용할 수 없다) → 기존 방식과 같은 방향으로 그려진다.
 */
export async function decodeSkyPhoto(url: string, strips = SKY_STRIPS): Promise<SkyPhotoParts> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`하늘 사진을 못 받았습니다: ${url}`);
  const full = await createImageBitmap(await response.blob(), { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  const { width, height } = full;
  const n = Math.max(1, Math.min(strips, width));
  const edge = (i: number): number => Math.round((i * width) / n);
  try {
    const parts = await Promise.all(Array.from({ length: n }, (_, i) => createImageBitmap(full, edge(i), 0, edge(i + 1) - edge(i), height)));
    return { width, height, strips: parts };
  } finally {
    full.close();
  }
}

const at = new Vector2();

/**
 * 디코드해 둔 하늘 사진을 여러 프레임에 걸쳐 GPU에 올린다: step()을 부를 때마다 띠 하나.
 * 다 올린 뒤(done)에야 texture를 하늘에 쓴다. 밉맵은 마지막 띠를 올린 뒤 한 번만 만든다.
 */
export class SkyPhotoUpload {
  readonly texture: DataTexture;
  private readonly strips: ImageBitmap[];
  private next = 0;
  private x = 0;

  constructor(parts: SkyPhotoParts, anisotropy: number) {
    // 저장 공간만 잡고(데이터 없음) 띠를 나중에 채운다.
    const t = configureSkyPhoto(new DataTexture(null, parts.width, parts.height, RGBAFormat, UnsignedByteType), anisotropy);
    t.minFilter = LinearMipmapLinearFilter;
    t.magFilter = LinearFilter;
    t.generateMipmaps = true;
    t.flipY = false;
    t.source.dataReady = false;
    t.needsUpdate = true;
    this.texture = t;
    this.strips = parts.strips;
  }

  get done(): boolean {
    return this.next >= this.strips.length;
  }

  /** 띠 하나를 올린다(첫 번째에는 저장 공간도 잡는다). 다 올렸으면 true. */
  step(renderer: WebGLRenderer): boolean {
    if (this.done) return true;
    const t = this.texture;
    if (this.next === 0) renderer.initTexture(t);
    const part = this.strips[this.next]!;
    const src = new Texture(part);
    src.flipY = false;
    src.colorSpace = t.colorSpace;
    src.generateMipmaps = false;
    src.needsUpdate = true;
    this.next++;
    // 밉맵은 전체가 다 올라간 뒤 한 번만 만든다(띠마다 만들면 8192 × 2048을 매번 다시 줄인다).
    t.generateMipmaps = this.done;
    renderer.copyTextureToTexture(src, t, null, at.set(this.x, 0));
    t.generateMipmaps = true;
    this.x += part.width;
    src.dispose();
    part.close();
    return this.done;
  }

  /** 남은 띠를 한꺼번에 올린다(기다릴 수 없을 때). */
  finish(renderer: WebGLRenderer): void {
    while (!this.step(renderer));
  }

  /** 올리다 만 것을 버린다: 남은 비트맵과 텍스처를 내놓는다. */
  dispose(): void {
    for (let i = this.next; i < this.strips.length; i++) this.strips[i]!.close();
    this.next = this.strips.length;
    this.texture.dispose();
  }
}
