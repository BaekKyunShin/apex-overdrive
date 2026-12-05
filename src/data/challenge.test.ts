import { describe, expect, it } from 'vitest';
import { WEATHERS, resolveConditions } from './conditions';
import { SURFACES, SURFACE_RECORD_LABEL, slotKey, surfaceOf } from './challenge';

describe('기록 도전 칸', () => {
  it('날씨를 노면으로 묶는다: 맑음·안개 = 마름, 비 = 젖음, 눈 = 눈', () => {
    expect(surfaceOf('clear')).toBe('dry');
    expect(surfaceOf('fog')).toBe('dry');
    expect(surfaceOf('rain')).toBe('wet');
    expect(surfaceOf('snow')).toBe('snow');
  });

  it('같은 노면으로 묶인 날씨는 접지력이 같다(물리 기준이 바뀌면 여기가 깨진다)', () => {
    for (const s of SURFACES) {
      const grips = WEATHERS.filter((w) => surfaceOf(w) === s).map((w) => resolveConditions('day', w).grip);
      expect(new Set(grips).size, s).toBe(1);
    }
  });

  it('칸 이름은 트랙:노면', () => {
    expect(slotKey('coast', 'wet')).toBe('coast:wet');
  });

  it('노면마다 화면 이름이 있다', () => {
    expect(SURFACE_RECORD_LABEL).toEqual({ dry: '마른 노면 기록', wet: '젖은 노면 기록', snow: '눈 덮인 노면 기록' });
  });
});
