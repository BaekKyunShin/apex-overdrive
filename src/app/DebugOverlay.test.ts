import { describe, expect, it } from 'vitest';
import { formatResolution } from './DebugOverlay';

describe('formatResolution(F3 해상도 줄)', () => {
  it('픽셀 비율·실제 그리는 크기·MSAA·자동 조절 단계(지금/맨 아래)', () => {
    expect(formatResolution({ pixelRatio: 1.25, msaa: 2, width: 2000, height: 1125, level: 3, levels: 6, auto: true, testing: false })).toBe(
      'RES 1.25x 2000x1125 MSAA2 AUTO 3/5',
    );
  });

  it('자동 조절을 끄면 FIXED, 한 단계 올려 보는 중이면 TRY', () => {
    expect(formatResolution({ pixelRatio: 1.5, msaa: 4, width: 2400, height: 1350, level: 0, levels: 6, auto: false, testing: false })).toBe(
      'RES 1.50x 2400x1350 MSAA4 FIXED',
    );
    expect(formatResolution({ pixelRatio: 1.375, msaa: 2, width: 2200, height: 1237, level: 2, levels: 6, auto: true, testing: true })).toBe(
      'RES 1.38x 2200x1237 MSAA2 AUTO 2/5 TRY',
    );
  });

  it('단계가 하나뿐이면(품질 낮음·일반 화면) 자동 조절 표시 없이', () => {
    expect(formatResolution({ pixelRatio: 1, msaa: 0, width: 1600, height: 900, level: 0, levels: 1, auto: true, testing: false })).toBe('RES 1.00x 1600x900 MSAA0');
  });
});
