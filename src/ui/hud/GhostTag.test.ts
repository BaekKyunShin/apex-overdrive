import { describe, expect, it } from 'vitest';
import { TAG_FAR_M, TAG_FAR_SCALE, TAG_NEAR_M, tagPlacement } from './GhostTag';

const VP = { w: 1600, h: 900 };
const at = (x: number, y: number, z = 0.5): { x: number; y: number; z: number } => ({ x, y, z });

describe('tagPlacement(반투명한 차 이름표 자리)', () => {
  it('정규화 좌표를 화면 픽셀로: 가운데 = 화면 가운데, (−1, 1) = 왼쪽 위, (1, −1) = 오른쪽 아래', () => {
    expect(tagPlacement(at(0, 0), 20, VP)).toMatchObject({ x: 800, y: 450 });
    expect(tagPlacement(at(-1, 1), 20, VP)).toMatchObject({ x: 0, y: 0 });
    expect(tagPlacement(at(1, -1), 20, VP)).toMatchObject({ x: 1600, y: 900 });
  });

  it('화면 밖이면 숨긴다: |x| > 1, |y| > 1, 깊이가 (−1, 1) 밖(카메라 뒤는 z > 1)', () => {
    expect(tagPlacement(at(1.001, 0), 20, VP)).toBeNull();
    expect(tagPlacement(at(-1.001, 0), 20, VP)).toBeNull();
    expect(tagPlacement(at(0, 1.001), 20, VP)).toBeNull();
    expect(tagPlacement(at(0, -1.001), 20, VP)).toBeNull();
    expect(tagPlacement(at(0, 0, 1), 20, VP)).toBeNull();
    expect(tagPlacement(at(0, 0, 1.4), 20, VP)).toBeNull();
    expect(tagPlacement(at(0, 0, -1), 20, VP)).toBeNull();
    expect(tagPlacement(at(0, 0, 0.999), 20, VP)).not.toBeNull();
  });

  it('15 m 안이면 숨긴다(15 m부터 보인다, 크기 1)', () => {
    expect(TAG_NEAR_M).toBe(15);
    expect(tagPlacement(at(0, 0), 14.99, VP)).toBeNull();
    expect(tagPlacement(at(0, 0), 15, VP)?.scale).toBe(1);
  });

  it('15 → 120 m 사이 크기가 1 → 0.92로 고르게 줄고(멀어도 글자 12px 안팎), 120 m를 넘으면 숨긴다', () => {
    expect(TAG_FAR_M).toBe(120);
    expect(TAG_FAR_SCALE).toBe(0.92);
    expect(tagPlacement(at(0, 0), 67.5, VP)?.scale).toBeCloseTo(0.96, 9);
    expect(tagPlacement(at(0, 0), 120, VP)?.scale).toBeCloseTo(0.92, 9);
    expect(tagPlacement(at(0, 0), 120.01, VP)).toBeNull();
  });

  it('NaN 좌표·거리는 숨긴다', () => {
    expect(tagPlacement(at(Number.NaN, 0), 20, VP)).toBeNull();
    expect(tagPlacement(at(0, 0), Number.NaN, VP)).toBeNull();
  });
});
