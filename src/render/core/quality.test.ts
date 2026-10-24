import { describe, expect, it } from 'vitest';
import { QUALITY_LEVELS, qualitySettings } from './quality';

describe('qualitySettings', () => {
  it('단계가 높을수록 MSAA·그림자·픽셀 비율이 커진다', () => {
    const [low, mid, high] = QUALITY_LEVELS.map((l) => qualitySettings(l));
    expect(low!.msaa).toBe(0);
    expect(mid!.msaa).toBe(2);
    expect(high!.msaa).toBe(4);
    expect(low!.shadowMapSize).toBeLessThan(mid!.shadowMapSize);
    expect(mid!.shadowMapSize).toBeLessThanOrEqual(high!.shadowMapSize);
    expect(low!.maxPixelRatio).toBeLessThan(high!.maxPixelRatio);
    expect(low!.maxParticles).toBeLessThan(high!.maxParticles);
  });

  it('모르는 값이나 빈 값은 높음으로 처리한다', () => {
    expect(qualitySettings(undefined).level).toBe('high');
    expect(qualitySettings('ultra').level).toBe('high');
  });

  it('반환값을 고쳐도 원본 표가 바뀌지 않는다', () => {
    const a = qualitySettings('low');
    a.msaa = 8;
    expect(qualitySettings('low').msaa).toBe(0);
  });
});

describe('앰비언트 오클루전', () => {
  it('낮음에서는 끄고, 중간·높음에서는 켠다', () => {
    expect(qualitySettings('low').ao).toBe(false);
    expect(qualitySettings('medium').ao).toBe(true);
    expect(qualitySettings('high').ao).toBe(true);
  });
});
