import { describe, expect, it } from 'vitest';
import { LOGO_SIZE } from './logo';
import { loadLogoImage, logoImage, logoUrl } from './logoImage';

describe('로고 그림 불러오기', () => {
  it('주소는 배포 기준 경로(BASE_URL) 아래 assets/brand/logo.svg', () => {
    expect(logoUrl()).toBe(`${import.meta.env.BASE_URL}assets/brand/logo.svg`);
  });

  it('한 번만 받아 같은 그림을 돌려준다. 받은 뒤에는 바로 꺼내 쓸 수 있다', async () => {
    const a = loadLogoImage();
    const b = loadLogoImage();
    expect(b).toBe(a);
    const img = await a;
    expect(logoImage()).toBe(img);
    expect(img.complete).toBe(true);
    expect(img.naturalWidth / img.naturalHeight).toBeCloseTo(LOGO_SIZE.w / LOGO_SIZE.h, 1);
  });
});
