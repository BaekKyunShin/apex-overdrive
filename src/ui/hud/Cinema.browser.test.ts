import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CinemaOverlay } from './Cinema';
import { ControlsHint } from './ControlsHint';
import { Hud } from './Hud';

let host: HTMLDivElement;
const q = <T extends Element = HTMLElement>(sel: string): T => host.querySelector<T>(sel)!;

beforeEach(() => {
  host = document.createElement('div');
  host.style.cssText = 'position:relative;width:1280px;height:720px';
  document.body.appendChild(host);
});

afterEach(() => {
  host.remove();
});

describe('연출 층(레터박스·타이틀·검은 화면)', () => {
  it('레터박스 두께와 검은 화면을 그대로 그린다', () => {
    const c = new CinemaOverlay(host);
    c.update({ letterbox: 1, title: 0, fade: 0.5, skippable: true });
    expect(q('.cine__bar--top').style.transform).toBe('scaleY(1)');
    expect(q('.cine__bar--bottom').style.transform).toBe('scaleY(1)');
    expect(q('.cine__fade').style.opacity).toBe('0.5');
    expect(q('.cine-skip').classList.contains('is-on')).toBe(true);
    c.update({ letterbox: 0, title: 0, fade: 0, skippable: false });
    expect(q('.cine__bar--top').style.transform).toBe('scaleY(0)');
    expect(q('.cine-skip').classList.contains('is-on')).toBe(false);
  });

  it('타이틀 카드: 트랙 이름·시간대·날씨, 0.5를 넘으면 나타난다', () => {
    const c = new CinemaOverlay(host);
    c.setTitle({ name: 'Neo City Circuit', nameKo: '네오 시티 서킷', lengthKm: 3.36, laps: 3, cars: 8, timeOfDay: 'sunset', weather: 'rain' });
    const card = q('.cine-title');
    expect(card.textContent).toContain('Neo City Circuit');
    expect(card.textContent).toContain('네오 시티 서킷');
    expect(card.textContent).toContain('노을');
    expect(card.textContent).toContain('비');
    expect(card.textContent).toContain('3.4');
    c.update({ letterbox: 1, title: 0.6, fade: 0, skippable: true });
    expect(card.classList.contains('is-on')).toBe(true);
    c.update({ letterbox: 1, title: 0.2, fade: 0, skippable: true });
    expect(card.classList.contains('is-on')).toBe(false);
  });

  it('결승 자막: 1위는 금색과 WINNER, 축하 색종이를 뿌리고 clear로 모두 걷는다', () => {
    const c = new CinemaOverlay(host);
    c.showFinish(1, 8, '4:32.118', '1:28.402');
    const cap = q('.cine-cap');
    expect(cap.classList.contains('is-gold')).toBe(true);
    expect(cap.textContent).toContain('WINNER');
    expect(cap.textContent).toContain('4:32.118');
    c.celebrate(1);
    const pieces = host.querySelectorAll('.cine-confetti__piece').length;
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) expect(pieces).toBeGreaterThan(20);
    c.clear();
    expect(host.querySelectorAll('.cine-confetti__piece')).toHaveLength(0);
    expect(cap.classList.contains('is-on')).toBe(false);
  });

  it('결승 자막의 최고 랩 라벨은 한글, 순위 낱말은 영어 그대로', () => {
    const c = new CinemaOverlay(host);
    c.showFinish(2, 8, '4:32.118', '1:28.402');
    const cap = q('.cine-cap');
    expect(cap.textContent).toContain('최고 랩');
    expect(cap.textContent).not.toContain('BEST LAP');
    expect(cap.textContent).toContain('FINISH');
    expect(cap.textContent).toContain('2ND PLACE');
    expect(cap.textContent).toContain('1:28.402');
  });

  it('4위 이하는 축하 없이 순위만', () => {
    const c = new CinemaOverlay(host);
    c.showFinish(5, 8, '4:40.000');
    expect(q('.cine-cap').className).not.toMatch(/is-(gold|silver|bronze)/);
    c.celebrate(5);
    expect(host.querySelectorAll('.cine-confetti__piece')).toHaveLength(0);
  });
});

describe('조작 안내 키캡', () => {
  it('키캡 한 줄을 만들고 켜고 끈다', () => {
    const hint = new ControlsHint(host);
    expect(host.querySelectorAll('.ctl-hint .keys__cap').length).toBeGreaterThan(6);
    expect(hint.visible).toBe(false);
    hint.setVisible(true);
    expect(q('.ctl-hint').classList.contains('is-on')).toBe(true);
    hint.setVisible(false);
    expect(q('.ctl-hint').classList.contains('is-on')).toBe(false);
  });
});

describe('HUD 출발 신호등·결과표', () => {
  let hud: Hud;
  beforeEach(() => {
    hud = new Hud(host);
  });
  afterEach(() => hud.dispose());

  it('카운트다운 중에만 보이고, 3D 신호등이 화면에 보이면 흐리게 숨긴다', () => {
    hud.setStart(0, false, 1 / 60);
    expect(q('.hud-lights').hidden).toBe(true);
    hud.setStart(3, true, 1 / 60);
    expect(q('.hud-lights').hidden).toBe(false);
    expect(host.querySelectorAll('.hud-lights__lamp.is-on')).toHaveLength(3);
    expect(q('.hud-lights').classList.contains('is-subtle')).toBe(false);
    hud.setStart(3, true, 1 / 60, true);
    expect(q('.hud-lights').classList.contains('is-subtle')).toBe(true);
  });

  it('신호등이 모두 꺼지면 GO를 잠깐 보이고, 새 레이스면 지운다', () => {
    hud.setStart(5, true, 1 / 60);
    hud.setStart(0, false, 1 / 60);
    expect(q('.hud-lights__go').hidden).toBe(false);
    hud.resetStart();
    expect(q('.hud-lights__go').hidden).toBe(true);
    hud.setStart(0, false, 1 / 60);
    expect(q('.hud-lights__go').hidden).toBe(true);
  });

  it('결과표: 큰 순위, 1위와의 차, 전체 최고 랩 표시, 상위 3위 색', () => {
    hud.showResults(
      [
        { position: 1, name: 'A', timeMs: 270_000, bestLapMs: 88_000, isPlayer: false },
        { position: 2, name: 'Me', timeMs: 271_234, bestLapMs: 87_500, isPlayer: true },
        { position: 3, name: 'C', isPlayer: false },
      ],
      'RACE RESULT',
      { position: 2, total: 3, subtitle: '네오 시티 서킷 · 3랩' },
    );
    expect(host.querySelectorAll('.hud-results__row')).toHaveLength(3);
    expect(q('.hud-results').classList.contains('is-silver')).toBe(true);
    expect(q('.hud-results__place').textContent).toBe('P2/3');
    const times = [...host.querySelectorAll('.hud-results__time')].map((e) => e.textContent);
    expect(times).toEqual(['4:30.000', '+1.234', 'DNF']);
    expect(q('.hud-results__row.is-player .hud-results__best').classList.contains('is-fastest')).toBe(true);
  });

  it('결과표 제목: 4위 아래는 한글 기본 제목, 상위 3위는 영어 낱말', () => {
    const row = { position: 1, name: 'A', timeMs: 270_000, bestLapMs: 88_000, isPlayer: true };
    hud.showResults([row], undefined, { position: 4, total: 8 });
    expect(q('.hud-results__title').textContent).toBe('레이스 결과');
    hud.showResults([row], undefined, { position: 1, total: 8 });
    expect(q('.hud-results__title').textContent).toBe('VICTORY');
    hud.showResults([row]);
    expect(q('.hud-results__title').textContent).toBe('레이스 결과');
  });

  it('결과표 이름 칸: 상대는 팀 색 띠 + 드라이버 이름 + 작은 차 이름, 내 줄은 차 이름만', () => {
    hud.showResults(
      [
        { position: 1, name: 'Nissan GT-R NISMO', driver: 'Kai Velasco', tag: 'VEL', color: 'rgb(255, 128, 0)', timeMs: 270_000, bestLapMs: 88_000, isPlayer: false },
        { position: 2, name: 'Porsche 911 GT3 RS', driver: 'Me', tag: 'YOU', color: 'rgb(1, 2, 3)', timeMs: 271_234, bestLapMs: 87_500, isPlayer: true },
        { position: 3, name: 'Nissan GT-R NISMO', tag: 'NOV', timeMs: 272_000, isPlayer: false },
        { position: 4, name: 'Audi R8 V10 performance', timeMs: 273_000, isPlayer: false },
      ],
      undefined,
      { position: 2, total: 4 },
    );
    const cells = [...host.querySelectorAll<HTMLElement>('.hud-results__name')];
    const part = (i: number, cls: string): string | undefined => cells[i]!.querySelector(`.hud-results__${cls}`)?.textContent ?? undefined;
    expect([part(0, 'driver'), part(0, 'car')]).toEqual(['Kai Velasco', 'Nissan GT-R NISMO']);
    expect(getComputedStyle(cells[0]!.querySelector<HTMLElement>('.hud-results__team')!).backgroundColor).toBe('rgb(255, 128, 0)');
    // 내 줄은 지금처럼 차 이름만(띠·드라이버 없음)
    expect(cells[1]!.textContent).toBe('Porsche 911 GT3 RS');
    expect(cells[1]!.querySelector('.hud-results__team')).toBeNull();
    // 이름이 없으면 약칭, 둘 다 없으면 차 이름만
    expect([part(2, 'driver'), part(2, 'car')]).toEqual(['NOV', 'Nissan GT-R NISMO']);
    expect(cells[3]!.textContent).toBe('Audi R8 V10 performance');
    expect(q('.hud-results__cols').textContent).toContain('드라이버');
  });

  it('드라이버 정보가 없는 결과표는 지금처럼 차 이름 칸', () => {
    hud.showResults([{ position: 1, name: 'A', timeMs: 270_000, isPlayer: true }], undefined, { position: 1, total: 1 });
    expect([...q('.hud-results__cols').children].map((c) => c.textContent)).toEqual(['순위', '차', '기록', '최고 랩']);
  });

  it('결과표가 뜨면 레터박스를 걷고, 닫으면 돌려놓는다(아래 조작 안내 줄을 가리지 않게)', () => {
    const c = new CinemaOverlay(host);
    c.update({ letterbox: 0.55, title: 0, fade: 0, skippable: false });
    const bars = [q('.cine__bar--top'), q('.cine__bar--bottom')];
    const scale = (bar: HTMLElement): number => {
      // 걷히는 전환이 끝난 값을 본다(스타일을 한 번 읽어야 전환이 시작된다).
      void getComputedStyle(bar).transform;
      for (const a of bar.getAnimations()) a.finish();
      return new DOMMatrix(getComputedStyle(bar).transform).d;
    };
    for (const bar of bars) expect(scale(bar)).toBeCloseTo(0.55);
    hud.showResults([{ position: 1, name: 'A', timeMs: 270_000, isPlayer: true }], undefined, { position: 1, total: 1 });
    for (const bar of bars) expect(scale(bar)).toBe(0);
    hud.hideResults();
    for (const bar of bars) expect(scale(bar)).toBeCloseTo(0.55);
  });

  it('연출 중에는 결과표만 남기고 주행 HUD를 걷는다', () => {
    hud.setCinema(true);
    expect(q('.hud').classList.contains('is-cinema')).toBe(true);
    hud.setCinema(false);
    expect(q('.hud').classList.contains('is-cinema')).toBe(false);
  });
});
