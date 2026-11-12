import { existsSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { CARS } from './cars';
import { CAR_THUMB, carThumbBox, carThumbUrl } from './carThumbs';

/** 한 장 용량 한도(바이트). 띠에 12장이 한꺼번에 뜬다. */
const MAX_BYTES = 60_000;
const file = (id: string): string => fileURLToPath(new URL(`../../public/assets/cars/thumbs/${id}.webp`, import.meta.url));

/** 불투명한(알파 200 이상) 픽셀의 경계: 차체만 잡히고 옅은 접지 그림자는 빠진다. */
async function solidBounds(id: string): Promise<{ x0: number; x1: number; y0: number; y1: number }> {
  const { data, info } = await sharp(file(id)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  let x0 = info.width;
  let x1 = 0;
  let y0 = info.height;
  let y1 = 0;
  for (let y = 0; y < info.height; y++) {
    for (let x = 0; x < info.width; x++) {
      if (data[(y * info.width + x) * 4 + 3]! < 200) continue;
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x + 1);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y + 1);
    }
  }
  return { x0, x1, y0, y1 };
}

describe('carThumbUrl', () => {
  it('points at the baked side-view image of that car', () => {
    expect(carThumbUrl('porsche-911-gt3-rs')).toMatch(/assets\/cars\/thumbs\/porsche-911-gt3-rs\.webp$/);
  });
});

describe('CAR_THUMB', () => {
  it('describes a wide frame whose ground line sits near the bottom', () => {
    expect(CAR_THUMB.width).toBeGreaterThanOrEqual(900);
    expect(CAR_THUMB.width).toBeLessThanOrEqual(1024);
    // 레티나에서 절반 크기로 쓰므로 치수·접지선은 짝수.
    expect(CAR_THUMB.width % 2).toBe(0);
    expect(CAR_THUMB.height % 2).toBe(0);
    expect(CAR_THUMB.groundY % 2).toBe(0);
    expect(CAR_THUMB.groundY).toBeGreaterThan(CAR_THUMB.height * 0.8);
    expect(CAR_THUMB.groundY).toBeLessThan(CAR_THUMB.height);
  });

  it('lets the longest car nearly fill the width at the shared scale', () => {
    const longest = Math.max(...CARS.map((c) => c.dims.length));
    const px = longest * CAR_THUMB.pxPerMeter;
    expect(px).toBeLessThan(CAR_THUMB.width);
    expect(px).toBeGreaterThan(CAR_THUMB.width * 0.9);
  });
});

describe('baked car thumbnails', () => {
  it('covers all 12 cars', () => {
    expect(CARS).toHaveLength(12);
    for (const car of CARS) expect(existsSync(file(car.id)), car.id).toBe(true);
  });

  it.each(CARS.map((c) => c.id))('%s: frame size, alpha and file size', async (id) => {
    const meta = await sharp(file(id)).metadata();
    expect(meta.format).toBe('webp');
    expect(meta.width).toBe(CAR_THUMB.width);
    expect(meta.height).toBe(CAR_THUMB.height);
    expect(meta.hasAlpha).toBe(true);
    expect(statSync(file(id)).size).toBeLessThanOrEqual(MAX_BYTES);
  });

  it.each(CARS.map((c) => [c.id, c.dims.length] as const))('%s: wheels on the ground line, same scale, nothing cut off', async (id, length) => {
    const b = await solidBounds(id);
    // 바퀴 접지선이 모두 같은 높이.
    expect(Math.abs(b.y1 - CAR_THUMB.groundY)).toBeLessThanOrEqual(1);
    // 같은 축척: 그려진 길이 = 실제 길이 × 픽셀/미터(가까운 쪽 모서리가 원근으로 조금 커 보이는 만큼만 허용).
    const drawn = (b.x1 - b.x0) / CAR_THUMB.pxPerMeter;
    expect(drawn).toBeGreaterThan(length * 0.985);
    expect(drawn).toBeLessThan(length * 1.04);
    // 잘림 없음(가장자리에 여백), 가로 가운데.
    expect(b.x0).toBeGreaterThanOrEqual(4);
    expect(b.x1).toBeLessThanOrEqual(CAR_THUMB.width - 4);
    expect(b.y0).toBeGreaterThanOrEqual(4);
    expect(Math.abs((b.x0 + b.x1) / 2 - CAR_THUMB.width / 2)).toBeLessThanOrEqual(2);
    // 메타의 차체 경계가 실제 그림과 맞는다(UI가 차체에 맞춰 자를 때 쓰는 값).
    const box = carThumbBox(id)!;
    expect(Math.abs(box.x0 - b.x0)).toBeLessThanOrEqual(2);
    expect(Math.abs(box.x1 - b.x1)).toBeLessThanOrEqual(2);
    expect(Math.abs(box.y0 - b.y0)).toBeLessThanOrEqual(2);
  });

  it('has no box for an unknown car', () => {
    expect(carThumbBox('no-such-car')).toBeUndefined();
  });

  it('is credited as a derivative of the car models, under the same licenses', () => {
    const path = fileURLToPath(new URL('../../public/assets/credits.json', import.meta.url));
    const credits = JSON.parse(readFileSync(path, 'utf8')) as { key: string; authors: string[]; license: string }[];
    const thumbs = credits.find((e) => e.key === 'car-thumbs')!;
    expect(thumbs).toBeDefined();
    for (const car of CARS) {
      const model = credits.find((e) => e.key === `car-${car.id}`)!;
      for (const author of model.authors) expect(thumbs.authors).toContain(author);
      expect(thumbs.license).toContain(model.license);
    }
  });
});
