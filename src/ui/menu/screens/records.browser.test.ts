import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mount, press, repeatKey, type Mounted } from './screenTestKit';

let m: Mounted;
beforeEach(() => {
  m = mount();
});
afterEach(() => m.dispose());

const lap = { carId: 'porsche-911-gt3-rs', timeOfDay: 'sunset', weather: 'rain' } as const;

describe('기록 — 빈 상태', () => {
  it('메뉴에서 고를 수 있는 트랙만, 빈 시간과 무엇을 하면 채워지는지를 보여 준다', () => {
    m.menu.show('records');
    // 트랙 머리는 킷 부품(메인·레이스 설정과 같은 모양): 지도 + 이름 + 영문·길이.
    expect(m.texts('.mn-record .k-track__name')).toEqual(['크레센트 베이 서킷', '네오 시티 서킷']);
    expect(m.texts('.mn-record .k-track__sub')).toEqual(['Crescent Bay Circuit · 3.5 km', 'Neo City Circuit · 3.3 km']);
    expect(m.$$('.mn-record .k-track__map')).toHaveLength(2);
    const time = m.$('.mn-record__v')!;
    expect(time.textContent).toBe('--:--.---');
    expect(time.classList.contains('is-empty')).toBe(true);
    expect(m.$('.mn-record__invite')!.textContent).toContain('완주하면');
    expect(m.$('.mn-record__thumb')).toBeNull();
    expect(m.$('.mn-record__cells')).toBeNull();
  });

  it('권하는 버튼이 포커스를 받고(흰 판 하나), Enter로 그 트랙을 고른 채 레이스 설정으로 간다', async () => {
    m.save.update((d) => (d.last.trackId = 'proving'));
    m.menu.show('records');
    expect(m.focused()?.textContent).toBe('레이스 설정으로');
    expect(m.$$('.k-plate.is-on')).toHaveLength(1);
    // 판은 스크롤되는 목록 안에 있어 버튼과 함께 움직인다.
    expect(m.$('.k-plate')!.parentElement).toBe(m.$('.mn-rec__list'));
    await press('{Enter}');
    expect(m.screen()).toBe('setup');
    // 기록이 없는 첫 트랙 = 해안 코스.
    expect(m.save.data.last.trackId).toBe('coast');
  });

  it('통산 통계는 0으로 세 칸(승률은 없다)', () => {
    m.menu.show('records');
    expect(m.texts('.mn-rec__totals .k-cell__k')).toEqual(['레이스', '우승', '주행 거리']);
  });
});

describe('기록 — 기록이 있을 때', () => {
  beforeEach(() => {
    m.save.recordLap('coast', 83184, lap);
    m.save.recordLap('city', 64512, lap);
    m.save.recordRace({ position: 1, distanceM: 9900 });
    m.save.recordRace({ position: 3, distanceM: 9900 });
  });

  it('랩 타임 · 그 기록을 낸 차(이름 + 옆모습 그림) · 조건 칸을 보여 준다', () => {
    m.menu.show('records');
    const time = m.$('.mn-record__v')!;
    expect(time.textContent).toBe('1:23.184');
    expect(time.classList.contains('is-empty')).toBe(false);
    expect(m.$('.mn-record__carname')!.textContent).toBe('Porsche911 GT3 RS');
    expect(m.$<HTMLImageElement>('.mn-record__thumb')!.src).toContain('/assets/cars/thumbs/porsche-911-gt3-rs.webp');
    // 첫 칸(도심 서킷)의 조건 칸.
    expect(m.texts('.mn-record__cells .k-cell__k').slice(0, 4)).toEqual(['시간대', '날씨', '평균 속도', '날짜']);
    expect(m.texts('.mn-record__cells .k-cell__v').slice(0, 2)).toEqual(['노을', '비']);
    expect(m.$('.mn-record__invite')).toBeNull();
  });

  it('랩 타임이 이 화면에서 가장 큰 글자다', () => {
    m.menu.show('records');
    const size = (el: Element): number => parseFloat(getComputedStyle(el).fontSize);
    const lapSize = size(m.$('.mn-record__v')!);
    for (const el of m.$$('.mn-screen *')) {
      if (el.classList.contains('mn-record__v') || !el.textContent?.trim()) continue;
      expect(size(el), el.className).toBeLessThan(lapSize);
    }
  });

  it('통산 통계에 실제 값으로 계산한 승률이 들어간다', () => {
    m.menu.show('records');
    expect(m.texts('.mn-rec__totals .k-cell__k')).toEqual(['레이스', '우승', '승률', '주행 거리']);
    // 단위 띄어쓰기: %는 붙이고 라틴 단위는 한 칸 띄운다.
    expect(m.texts('.mn-rec__totals .k-cell__v')).toEqual(['2', '1', '50%', '19.8 km']);
  });

  it('읽는 화면이라 포커스 판이 없고, Enter는 레이스 설정으로 · Esc는 메인으로', async () => {
    m.menu.show('records');
    expect(m.focused()).toBeNull();
    expect(m.$$('.k-plate.is-on')).toHaveLength(0);
    expect(m.prompts()).toContain('레이스 설정');
    await press('{Enter}');
    expect(m.screen()).toBe('setup');
    m.menu.show('records');
    await press('{Escape}');
    expect(m.screen()).toBe('main');
  });

  it('꾹 누른 Enter(메인에서 넘어올 때의 반복 입력)로는 넘어가지 않는다', () => {
    m.menu.show('records');
    repeatKey('Enter');
    expect(m.screen()).toBe('records');
  });

  it('조작 안내 줄의 "레이스 설정"을 눌러도 된다', async () => {
    m.menu.show('records');
    m.$$<HTMLButtonElement>('.mn-bar button').find((b) => b.textContent?.includes('레이스 설정'))!.click();
    expect(m.screen()).toBe('setup');
  });

  it('메뉴에서 고를 수 없는 트랙도 기록이 있으면 한 칸 더 나온다', () => {
    m.save.recordLap('proving', 61240, { carId: 'bugatti-chiron-super-sport', timeOfDay: 'night', weather: 'clear' });
    m.menu.show('records');
    expect(m.texts('.mn-record .k-track__name')).toEqual(['크레센트 베이 서킷', '네오 시티 서킷', '프루빙 그라운드']);
    expect(m.texts('.mn-record__v')).toEqual(['1:23.184', '1:04.512', '1:01.240']);
  });
});

describe('기록 — 화면보다 길 때', () => {
  it('목록만 스크롤된다: 방향키로 움직이고 조작 안내 줄에 알린다. 통산 통계는 제자리', async () => {
    m.save.recordLap('city', 83184, lap);
    m.save.recordLap('proving', 61240, lap);
    // 낮은 화면: 두 칸이 다 들어가지 않는다.
    m.host.style.inset = '0 0 auto 0';
    m.host.style.height = '460px';
    m.menu.show('records');
    const list = m.$('.mn-rec__list')!;
    expect(list.scrollHeight).toBeGreaterThan(list.clientHeight);
    expect(m.prompts()).toContain('스크롤');
    expect(list.classList.contains('is-more')).toBe(true);
    const career = m.$('.mn-rec__career')!.getBoundingClientRect();
    expect(career.bottom).toBeLessThanOrEqual(m.host.getBoundingClientRect().bottom);
    await press('{ArrowDown}');
    expect(list.scrollTop).toBeGreaterThan(0);
    await press('{ArrowUp}');
    expect(list.scrollTop).toBe(0);
  });

  it('다 들어가면 스크롤 안내가 없다', () => {
    m.save.recordLap('city', 83184, lap);
    m.menu.show('records');
    expect(m.prompts()).not.toContain('스크롤');
    expect(m.$('.mn-rec__list')!.classList.contains('is-more')).toBe(false);
  });
});

describe('기록 — 저장할 수 없는 브라우저', () => {
  it('경고를 주의색으로 보여 준다', () => {
    m.save.persistent = false;
    m.menu.show('records');
    const warn = m.$('.mn-warn')!;
    expect(warn.textContent).toContain('저장할 수 없어');
    expect(getComputedStyle(warn).color).toBe('rgb(255, 210, 63)');
  });
});
