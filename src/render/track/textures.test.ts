import { describe, expect, it } from 'vitest';
import { makeAsphaltTexture } from './textures';

describe('makeAsphaltTexture', () => {
  const tex = makeAsphaltTexture(256);
  const data = tex.image.data as Uint8Array;
  const size = 256;
  const lum = (u: number, v: number): number => {
    const x = Math.floor(u * (size - 1));
    const y = Math.floor(v * (size - 1));
    const i = (y * size + x) * 4;
    return data[i]! + data[i + 1]! + data[i + 2]!;
  };

  it('is a repeating square RGBA texture', () => {
    expect(tex.image.width).toBe(size);
    expect(tex.image.height).toBe(size);
    expect(data.length).toBe(size * size * 4);
  });

  it('paints bright edge lines near both road edges', () => {
    expect(lum(0.035, 0.5)).toBeGreaterThan(lum(0.25, 0.5) + 200);
    expect(lum(0.965, 0.5)).toBeGreaterThan(lum(0.75, 0.5) + 200);
  });

  it('paints a dashed center line', () => {
    expect(lum(0.5, 0.15)).toBeGreaterThan(lum(0.5, 0.7) + 200);
  });
});
