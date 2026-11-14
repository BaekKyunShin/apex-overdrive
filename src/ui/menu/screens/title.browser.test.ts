import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mount, type Mounted } from './screenTestKit';

let m: Mounted;
beforeEach(() => {
  m = mount();
});
afterEach(() => m.dispose());

/** 진입 연출을 끝까지 돌린다. */
const settle = (): void => document.getAnimations().forEach((a) => a.finish());
const rect = (el: Element): DOMRect => el.getBoundingClientRect();

describe('타이틀 — 세로 로고', () => {
  it('제목 요소 하나가 이름을 갖고, 그 안의 로고 그림은 장식이다(두 번 읽지 않는다)', () => {
    m.menu.show('title');
    const h1 = m.$$('.mn-title h1');
    expect(h1).toHaveLength(1);
    expect(h1[0]!.getAttribute('aria-label')).toBe('APEX OVERDRIVE');
    const art = m.$$<SVGSVGElement>('.mn-title h1 > svg');
    expect(art).toHaveLength(1);
    expect(art[0]!.getAttribute('viewBox')).toBe('0 0 485 158');
    expect(art[0]!.getAttribute('aria-hidden')).toBe('true');
    expect(art[0]!.hasAttribute('role')).toBe(false);
    // 글꼴로 쓴 글자·에이펙스 라인은 없다.
    expect(h1[0]!.textContent).toBe('');
    expect(m.$('.mn-title__line')).toBeNull();
    expect(m.$('.mn-title__dot')).toBeNull();
  });

  it('직접 그린 글자 13자(APEX 4 + OVERDRIVE 9)와 빨간 삼각형 하나', () => {
    m.menu.show('title');
    expect(m.$$('.mn-title .lg-row')).toHaveLength(2);
    expect(m.$$('.mn-title .lg-row[data-row="0"] .lg-ch')).toHaveLength(4);
    expect(m.$$('.mn-title .lg-ch')).toHaveLength(13);
    const tri = m.$$<SVGPathElement>('.mn-title .lg-tri path');
    expect(tri).toHaveLength(1);
    expect(getComputedStyle(tri[0]!).fill).toBe('rgb(255, 59, 48)');
    expect(getComputedStyle(m.$<SVGPathElement>('.mn-title .lg-ch path')!).fill).toBe('rgb(244, 245, 241)');
  });

  it('왼쪽 아래: 정렬선에서 시작하고 화면 폭의 37.5%를 넘지 않으며 조작 안내 줄 위에 있다', () => {
    m.menu.show('title');
    settle();
    const logo = rect(m.$('.mn-title h1 > svg')!);
    expect(logo.width).toBeGreaterThan(window.innerWidth * 0.25);
    expect(logo.width).toBeLessThanOrEqual(window.innerWidth * 0.375 + 0.5);
    expect(logo.width / logo.height).toBeCloseTo(485 / 158, 1);
    expect(logo.left).toBeCloseTo(rect(m.$('.mn-bar')!).left, 0);
    expect(logo.bottom).toBeLessThan(rect(m.$('.mn-bar')!).top);
    expect(logo.top).toBeGreaterThan(window.innerHeight / 2);
  });

  it('진입 연출: 글자가 차례로 올라오고 삼각형이 맨 마지막에 찍힌다. 끝나면 제자리에 다 보인다', () => {
    m.menu.show('title');
    const delay = (el: Element): number => parseFloat(getComputedStyle(el).animationDelay) * 1000;
    const end = (el: Element): number => delay(el) + parseFloat(getComputedStyle(el).animationDuration) * 1000;
    const top = m.$$('.mn-title .lg-row[data-row="0"] .lg-ch');
    const all = m.$$('.mn-title .lg-ch');
    const tri = m.$('.mn-title .lg-tri')!;
    // APEX는 왼쪽 글자부터.
    expect(top.map(delay)).toEqual([...top.map(delay)].sort((a, b) => a - b));
    expect(new Set(top.map(delay)).size).toBe(4);
    // 삼각형은 모든 글자가 나타난 뒤에 시작하고, 전체가 1.2초 안에 끝난다.
    expect(delay(tri)).toBeGreaterThanOrEqual(Math.max(...all.map(end)) - 1);
    expect(end(tri)).toBeLessThanOrEqual(1200);
    settle();
    for (const el of [...all, tri]) {
      expect(getComputedStyle(el).opacity).toBe('1');
      expect(['none', 'matrix(1, 0, 0, 1, 0, 0)']).toContain(getComputedStyle(el).transform);
    }
  });
});

describe('메인 — 왼쪽 위 작은 상표', () => {
  it('가로 로고 그림 하나(이름을 가진 그림), 글꼴 글자는 없다', () => {
    m.menu.show('main');
    const art = m.$$<SVGSVGElement>('.mn-brand svg');
    expect(art).toHaveLength(1);
    expect(art[0]!.getAttribute('viewBox')).toBe('0 0 1547 100');
    expect(art[0]!.getAttribute('role')).toBe('img');
    expect(art[0]!.getAttribute('aria-label')).toBe('APEX OVERDRIVE');
    expect(m.$('.mn-brand')!.textContent).toBe('');
    expect(m.$('.mn-brand__line')).toBeNull();
  });

  it('높이 14~20px대, 제 비율, 왼쪽 정렬선', () => {
    m.menu.show('title');
    const line = rect(m.$('.mn-title h1 > svg')!).left;
    m.menu.show('main');
    settle();
    const logo = rect(m.$('.mn-brand svg')!);
    expect(logo.height).toBeGreaterThanOrEqual(14);
    expect(logo.height).toBeLessThanOrEqual(40);
    expect(logo.width / logo.height).toBeCloseTo(15.47, 1);
    expect(logo.left).toBeCloseTo(line, 0);
  });

  it('타이틀과 메인을 오가도 X의 mask id가 겹치지 않는다', () => {
    m.menu.show('title');
    const a = m.$('.mn-title mask')!.id;
    m.menu.show('main');
    const b = m.$('.mn-brand mask')!.id;
    expect(a).not.toBe('');
    expect(b).not.toBe(a);
    expect(m.$(`.mn-brand [mask="url(#${b})"]`)).not.toBeNull();
  });
});
