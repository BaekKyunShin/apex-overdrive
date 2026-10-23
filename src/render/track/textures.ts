import { DataTexture, LinearMipmapLinearFilter, RepeatWrapping, RGBAFormat, SRGBColorSpace } from 'three';
import { createRng } from '../../core/rng';

/**
 * 아스팔트 + 차선 텍스처(u = 도로 폭 방향 0~1, v = 진행 8m 한 칸).
 * 가장자리 흰 실선, 중앙 점선(3m 칠·5m 빔).
 */
export function makeAsphaltTexture(size = 512, seed = 7): DataTexture {
  const rng = createRng(seed);
  const data = new Uint8Array(size * size * 4);
  // 거친 입자 + 부드러운 큰 얼룩(격자 값을 이중선형 보간, 가장자리는 반복되게 감쌈)
  const N = 12;
  const blot = new Float32Array(N * N).map(() => rng.next());
  const at = (i: number, j: number): number => blot[((j + N) % N) * N + ((i + N) % N)]!;
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const fx = u * N;
      const fy = v * N;
      const ix = Math.floor(fx);
      const iy = Math.floor(fy);
      const tx = fx - ix;
      const ty = fy - iy;
      const top = at(ix, iy) + (at(ix + 1, iy) - at(ix, iy)) * tx;
      const bottom = at(ix, iy + 1) + (at(ix + 1, iy + 1) - at(ix, iy + 1)) * tx;
      const patch = (top + (bottom - top) * ty) * 12;
      const grain = rng.next() * 26;
      let c = 38 + grain + patch;
      const edge = (u > 0.025 && u < 0.045) || (u > 0.955 && u < 0.975);
      const center = u > 0.493 && u < 0.507 && v < 0.375;
      if (edge || center) c = 205 + rng.next() * 30;
      const i = (y * size + x) * 4;
      data[i] = c;
      data[i + 1] = c;
      data[i + 2] = c + 2;
      data[i + 3] = 255;
    }
  }
  const tex = new DataTexture(data, size, size, RGBAFormat);
  tex.wrapS = RepeatWrapping;
  tex.wrapT = RepeatWrapping;
  tex.colorSpace = SRGBColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = LinearMipmapLinearFilter;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}
