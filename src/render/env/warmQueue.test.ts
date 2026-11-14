import { describe, expect, it } from 'vitest';
import { WarmQueue } from './warmQueue';

describe('미리 올리기 차례(WarmQueue)', () => {
  it('준비된 것을 넣은 차례대로, 쉬는 프레임에 하나씩, 사이를 두고 내보낸다', () => {
    const q = new WarmQueue<string>(1);
    q.add('night');
    q.add('overcast');
    q.add('day');
    // 넣은 직후에는 내보내지 않는다(간격만큼 기다린다).
    expect(q.next(0.5, true)).toBeUndefined();
    expect(q.next(0.6, true)).toBe('night');
    // 한 프레임에 하나만, 다음 것은 다시 간격이 지나야.
    expect(q.next(0.016, true)).toBeUndefined();
    expect(q.next(0.5, true)).toBeUndefined();
    expect(q.next(0.6, true)).toBe('overcast');
    expect(q.next(1.1, true)).toBe('day');
    expect(q.next(5, true)).toBeUndefined();
    expect(q.size).toBe(0);
  });

  it('바쁜 프레임(화면 전환·미리보기 적용 중)에는 내보내지 않고, 쉬게 되면 바로 내보낸다', () => {
    const q = new WarmQueue<string>(1);
    q.add('night');
    expect(q.next(3, false)).toBeUndefined();
    expect(q.next(3, false)).toBeUndefined();
    expect(q.next(0.016, true)).toBe('night');
  });

  it('같은 것을 두 번 넣어도 한 번만 나온다', () => {
    const q = new WarmQueue<string>(0.5);
    q.add('night');
    q.add('night');
    expect(q.size).toBe(1);
    expect(q.next(1, true)).toBe('night');
    expect(q.next(1, true)).toBeUndefined();
  });

  it('비우면 기다리던 것이 나오지 않는다(메뉴를 떠날 때)', () => {
    const q = new WarmQueue<string>(0.5);
    q.add('night');
    q.add('day');
    q.clear();
    expect(q.size).toBe(0);
    expect(q.next(10, true)).toBeUndefined();
    // 다시 넣으면 처음부터 간격을 기다린다.
    q.add('snow');
    expect(q.next(0.2, true)).toBeUndefined();
    expect(q.next(0.4, true)).toBe('snow');
  });
});
