import { describe, expect, it } from 'vitest';
import { setupKeys } from './setupFocus';

describe('setupKeys — 레이스 설정에서 포커스 자리마다 ←→ · Enter가 하는 일', () => {
  it('값 줄의 고른 값: ←→로 값을 바꾸고, Enter는 출발 버튼으로 옮긴다("출발 준비")', () => {
    expect(setupKeys('value')).toEqual({ sides: '값 바꾸기', enter: '출발 준비' });
  });

  it('값 줄에서 마우스로 올려 두기만 한 값: Enter는 그 값을 고른다', () => {
    expect(setupKeys('candidate')).toEqual({ sides: '값 바꾸기', enter: '선택' });
  });

  it('버튼 줄(출발 · 차 바꾸기): ←→는 버튼 사이 이동, Enter는 그 버튼을 누른다', () => {
    expect(setupKeys('action')).toEqual({ sides: '이동', enter: '선택' });
  });
});
