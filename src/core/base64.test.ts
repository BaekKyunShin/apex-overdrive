import { describe, expect, it } from 'vitest';
import { fromBase64, toBase64 } from './base64';

describe('base64', () => {
  it('바이트 배열을 손실 없이 오간다(큰 배열 포함)', () => {
    const bytes = new Uint8Array(100_000).map((_, i) => (i * 7919) & 255);
    expect(fromBase64(toBase64(bytes))).toEqual(bytes);
  });
  it('깨진 글자는 예외', () => {
    expect(() => fromBase64('@@@')).toThrow();
  });
});
