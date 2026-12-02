import { describe, expect, it } from 'vitest';
import { shouldAutoPause, shouldConfirmLeave, watchPage, type GuardState } from './pageGuard';

const RACING: GuardState = { racing: true, underway: true, menuOpen: false, automated: false };

describe('자동 일시정지·떠나기 확인 규칙', () => {
  it('레이스 중에 자리를 뜨면 멈춘다(시네마틱·카운트다운 포함)', () => {
    expect(shouldAutoPause(RACING)).toBe(true);
    expect(shouldAutoPause({ ...RACING, underway: false })).toBe(true);
  });

  it('레이스 중이 아니면(메뉴 배경·결과) 멈추지 않는다', () => {
    expect(shouldAutoPause({ ...RACING, racing: false, underway: false })).toBe(false);
  });

  it('이미 멈춰 있으면(일시정지 화면이 떠 있으면) 다시 멈추지 않는다', () => {
    expect(shouldAutoPause({ ...RACING, menuOpen: true })).toBe(false);
  });

  it('자동 주행·배속 시험에는 적용하지 않는다(창이 뒤에 있어도 끝까지 달려야 한다)', () => {
    expect(shouldAutoPause({ ...RACING, automated: true })).toBe(false);
    expect(shouldConfirmLeave({ ...RACING, automated: true })).toBe(false);
  });

  it('떠나기 확인: 출발 신호 뒤 달리는 중에만(멈춰 둔 레이스도 포함), 출발 전·결과·메뉴에서는 묻지 않는다', () => {
    expect(shouldConfirmLeave(RACING)).toBe(true);
    expect(shouldConfirmLeave({ ...RACING, menuOpen: true })).toBe(true);
    expect(shouldConfirmLeave({ ...RACING, underway: false })).toBe(false);
    expect(shouldConfirmLeave({ ...RACING, racing: false, underway: false })).toBe(false);
  });
});

/** 문서·창 흉내: 이벤트를 직접 쏜다. */
function page(): { doc: EventTarget & { visibilityState: string }; win: EventTarget } {
  return { doc: Object.assign(new EventTarget(), { visibilityState: 'visible' }), win: new EventTarget() };
}

function leave(win: EventTarget): { asked: boolean } {
  const e = new Event('beforeunload', { cancelable: true });
  win.dispatchEvent(e);
  return { asked: e.defaultPrevented };
}

describe('탭·창 이벤트 연결', () => {
  it('탭을 떠나면(숨김) 멈춘다. 돌아올 때(보임)는 아무것도 하지 않는다', () => {
    const { doc, win } = page();
    let pauses = 0;
    watchPage(doc, win, { state: () => RACING, pause: () => pauses++ });
    doc.visibilityState = 'hidden';
    doc.dispatchEvent(new Event('visibilitychange'));
    expect(pauses).toBe(1);
    doc.visibilityState = 'visible';
    doc.dispatchEvent(new Event('visibilitychange'));
    expect(pauses).toBe(1);
  });

  it('창이 포커스를 잃으면 멈춘다', () => {
    const { doc, win } = page();
    let pauses = 0;
    watchPage(doc, win, { state: () => RACING, pause: () => pauses++ });
    win.dispatchEvent(new Event('blur'));
    expect(pauses).toBe(1);
  });

  it('그때그때의 상태를 본다: 메뉴에서는 멈추지 않고, 한 번 멈춘 뒤에는 다시 부르지 않는다', () => {
    const { doc, win } = page();
    let state: GuardState = { ...RACING, racing: false, underway: false };
    let pauses = 0;
    watchPage(doc, win, {
      state: () => state,
      pause: () => {
        pauses++;
        state = { ...state, menuOpen: true };
      },
    });
    win.dispatchEvent(new Event('blur'));
    expect(pauses).toBe(0);
    state = RACING;
    win.dispatchEvent(new Event('blur'));
    doc.visibilityState = 'hidden';
    doc.dispatchEvent(new Event('visibilitychange'));
    expect(pauses).toBe(1);
  });

  it('레이스 중 페이지를 떠나려 하면 확인을 띄우고, 아니면 그냥 보낸다', () => {
    const { doc, win } = page();
    let state: GuardState = RACING;
    watchPage(doc, win, { state: () => state, pause: () => undefined });
    expect(leave(win).asked).toBe(true);
    state = { ...RACING, racing: false, underway: false };
    expect(leave(win).asked).toBe(false);
    state = { ...RACING, automated: true };
    expect(leave(win).asked).toBe(false);
  });

  it('브라우저가 전체 화면을 끄면(사파리·파이어폭스의 Esc) 레이스 중일 때 멈춘다', () => {
    const { doc, win } = page();
    const fullscreen = new EventTarget();
    let state: GuardState = RACING;
    let pauses = 0;
    watchPage(doc, win, { state: () => state, pause: () => pauses++ }, fullscreen);
    fullscreen.dispatchEvent(new Event('browserexit'));
    expect(pauses).toBe(1);
    state = { ...RACING, racing: false, underway: false };
    fullscreen.dispatchEvent(new Event('browserexit'));
    expect(pauses).toBe(1);
  });

  it('연결을 끊으면 더 듣지 않는다', () => {
    const { doc, win } = page();
    const fullscreen = new EventTarget();
    let pauses = 0;
    const off = watchPage(doc, win, { state: () => RACING, pause: () => pauses++ }, fullscreen);
    off();
    win.dispatchEvent(new Event('blur'));
    fullscreen.dispatchEvent(new Event('browserexit'));
    expect(pauses).toBe(0);
    expect(leave(win).asked).toBe(false);
  });
});
