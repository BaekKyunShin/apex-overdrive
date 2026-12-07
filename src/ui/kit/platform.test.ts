import { describe, expect, it } from 'vitest';
import { isMac, retryKeyLabel } from './platform';

describe('platform', () => {
  it('맥을 알아본다(userAgentData 우선, 없으면 platform)', () => {
    expect(isMac({ userAgentData: { platform: 'macOS' }, platform: '' })).toBe(true);
    expect(isMac({ userAgentData: { platform: 'Windows' }, platform: 'MacIntel' })).toBe(false);
    expect(isMac({ platform: 'MacIntel' })).toBe(true);
    expect(isMac({ platform: 'Win32' })).toBe(false);
    expect(isMac({ platform: 'iPhone' })).toBe(false);
    expect(isMac({})).toBe(false);
  });

  it('다시 시작 키캡: 맥은 delete(맥 자판의 Backspace 자리 글자), 그 밖은 Backspace', () => {
    expect(retryKeyLabel(true)).toBe('delete');
    expect(retryKeyLabel(false)).toBe('Backspace');
  });
});
