import { describe, expect, it } from 'vitest';
import {
  GLYPH,
  KERN_APEX,
  KERN_OVER,
  LOGO_COLORS,
  LOGO_INK,
  TRI,
  X_GLYPH,
  apexLayout,
  horizontalLayout,
  horizontalSvg,
  iconSvg,
  layoutWord,
  logoSvg,
  stackedLayout,
  stackedSvg,
} from './logo';

const DARK = LOGO_COLORS.dark;
const count = (s: string, part: string): number => s.split(part).length - 1;
const maskIds = (s: string): string[] => [...s.matchAll(/<mask id="([^"]+)"/g)].map((m) => m[1]!);

describe('layoutWord (낱말 폭·글자 자리)', () => {
  it('APEX: 글자 폭 + 쌍별 간격(AP 7 · PE 13 · EX 12) = 485', () => {
    const w = layoutWord('APEX', KERN_APEX);
    expect(w.letters.map((l) => l.ch)).toEqual(['A', 'P', 'E', 'X']);
    expect(w.letters.map((l) => l.x)).toEqual([0, 127, 253, 369]);
    expect(w.w).toBe(485);
  });

  it('OVERDRIVE: 글자 폭 944 + 쌍별 간격 72 = 1016', () => {
    const w = layoutWord('OVERDRIVE', KERN_OVER, 14);
    expect(w.letters).toHaveLength(9);
    expect(w.w).toBe(1016);
    // 같은 쌍(VE)은 두 번 다 같은 간격.
    const x = w.letters.map((l) => l.x);
    expect(x[2]! - (x[1]! + GLYPH.V.w)).toBe(6);
    expect(x[8]! - (x[7]! + GLYPH.V.w)).toBe(6);
  });

  it('쌍별 간격이 없으면 기본 간격을 쓴다', () => {
    expect(layoutWord('AP').w).toBe(GLYPH.A.w + 12 + GLYPH.P.w);
    expect(layoutWord('AP', {}, 20).w).toBe(GLYPH.A.w + 20 + GLYPH.P.w);
    expect(layoutWord('I').w).toBe(GLYPH.I.w);
  });

  it('없는 글자는 바로 알린다(조용히 빈칸으로 두지 않는다)', () => {
    expect(() => layoutWord('APEZ')).toThrow(/Z/);
  });
});

describe('세 가지 형태', () => {
  it('세로 로고: 둘째 줄(OVERDRIVE × 0.37)을 넓게 벌려 첫 줄 폭에 맞춘다', () => {
    const l = stackedLayout();
    const [top, bottom] = l.rows;
    expect(top!.word.w).toBe(485);
    expect(bottom!.scale).toBe(0.37);
    expect(bottom!.word.w * bottom!.scale).toBeCloseTo(top!.word.w, 9);
    expect(l.w).toBe(485);
    // 글자 사이 8곳이 똑같이 벌어진다.
    const base = layoutWord('OVERDRIVE', KERN_OVER, 14);
    const extra = (485 / 0.37 - 1016) / 8;
    bottom!.word.letters.forEach((g, i) => expect(g.x).toBeCloseTo(base.letters[i]!.x + extra * i, 9));
  });

  it('세로 로고: 둘째 줄은 첫 줄 아래 21, 전체 높이 100 + 21 + 37', () => {
    const l = stackedLayout();
    expect(l.rows[0]).toMatchObject({ x: 0, y: 0, scale: 1 });
    expect(l.rows[1]).toMatchObject({ x: 0, y: 121 });
    expect(l.h).toBeCloseTo(158, 9);
  });

  it('가로 로고: APEX + 46 + OVERDRIVE, 같은 높이', () => {
    const l = horizontalLayout();
    expect(l.rows.map((r) => [r.x, r.y, r.scale])).toEqual([
      [0, 0, 1],
      [531, 0, 1],
    ]);
    expect(l.w).toBe(485 + 46 + 1016);
    expect(l.h).toBe(100);
  });

  it('APEX 낱말만(자사 광고판): 첫 줄과 같은 글자 자리', () => {
    const l = apexLayout();
    expect(l.rows).toHaveLength(1);
    expect(l.rows[0]!.word).toEqual(stackedLayout().rows[0]!.word);
    expect([l.w, l.h]).toEqual([485, 100]);
  });
});

describe('SVG 만들기', () => {
  it('세로 로고: 바탕 없이 글자 13자 + 빨간 삼각형 하나', () => {
    const s = stackedSvg(DARK);
    expect(s.startsWith('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 485 158"')).toBe(true);
    expect(s.endsWith('</svg>')).toBe(true);
    expect(s).toContain('role="img" aria-label="APEX OVERDRIVE"');
    expect(s).not.toContain('<rect x="0"');
    // A·P·E + OVERDRIVE 9자는 path 하나씩, R 둘은 다리가 따로, X는 두 획.
    expect(count(s, `d="${GLYPH.A.d}"`)).toBe(1);
    expect(count(s, `d="${GLYPH.E.d}"`)).toBe(3);
    expect(count(s, `d="${GLYPH.R.extra}"`)).toBe(2);
    expect(count(s, `d="${X_GLYPH.over}"`)).toBe(1);
    expect(count(s, `d="${X_GLYPH.under}"`)).toBe(1);
    expect(count(s, `d="${TRI}"`)).toBe(1);
    expect(count(s, `fill="${DARK.red}"`)).toBe(1);
    expect(s).toContain('translate(0,121) scale(0.37)');
    expect(s).not.toMatch(/NaN|undefined|Infinity/);
  });

  it('가로 로고: 한 줄, OVERDRIVE는 531만큼 오른쪽', () => {
    const s = horizontalSvg(DARK);
    expect(s).toContain('viewBox="0 0 1547 100"');
    expect(s).toContain('translate(531,0)');
    expect(count(s, `d="${TRI}"`)).toBe(1);
    expect(count(s, '<mask ')).toBe(1);
  });

  it('색: 밝은 바탕용은 먹색 글자 + 짙은 빨강', () => {
    const s = stackedSvg(LOGO_COLORS.light);
    expect(LOGO_COLORS.light).toEqual({ fg: '#0b0d11', red: '#e5261b' });
    expect(DARK).toEqual({ fg: '#f4f5f1', red: '#ff3b30' });
    expect(s).toContain('fill="#0b0d11"');
    expect(s).toContain('fill="#e5261b"');
    expect(s).not.toContain(DARK.fg);
    expect(s).not.toContain(DARK.red);
  });

  it('pad: 사방으로 여백만큼 viewBox를 넓힌다', () => {
    expect(stackedSvg({ ...DARK, pad: 20 })).toContain('viewBox="-20 -20 525 198"');
    expect(horizontalSvg({ ...DARK, pad: 10 })).toContain('viewBox="-10 -10 1567 120"');
  });

  it('소수는 여섯째 자리까지만 적는다(둘째 줄 글자 자리: 122 + 36.851351…)', () => {
    const s = stackedSvg(DARK);
    expect(s).toContain('translate(158.851351,0)');
    expect(s).not.toMatch(/\d\.\d{7,}/);
  });

  it('label: null이면 장식(읽지 않음) — 제목 요소 안에 넣을 때', () => {
    const s = stackedSvg({ ...DARK, label: null });
    expect(s).toContain('aria-hidden="true"');
    expect(s).not.toContain('role="img"');
  });

  it('parts: 연출용 이름표(줄·글자 순번·삼각형)를 붙인다. 기본은 붙이지 않는다', () => {
    expect(stackedSvg(DARK)).not.toContain('class=');
    const s = stackedSvg({ ...DARK, parts: true });
    expect(count(s, 'class="lg-ch"')).toBe(13);
    expect(count(s, 'class="lg-tri"')).toBe(1);
    expect([...s.matchAll(/class="lg-row" data-row="(\d)"/g)].map((m) => m[1])).toEqual(['0', '1']);
    // 이름표가 붙은 묶음에는 변환이 없다(둘째 줄의 자리·배율은 바깥 묶음에).
    expect(s).toContain('<g transform="translate(0,121) scale(0.37)"><g class="lg-row" data-row="1">');
    expect(s).not.toMatch(/class="lg-[a-z]+"[^>]* transform=/);
    // 글자 순번: 줄마다 0부터.
    expect([...s.matchAll(/class="lg-ch" style="--i:(\d+)"/g)].map((m) => Number(m[1]))).toEqual([0, 1, 2, 3, 0, 1, 2, 3, 4, 5, 6, 7, 8]);
    // 삼각형은 A 글자 묶음 밖(따로 움직인다).
    expect(s).toMatch(/<\/g><g class="lg-tri">/);
  });

  it('아이콘: 정사각 200, A는 (40, 50), 바탕은 줄 때만(둥근 사각 반지름 23.5%)', () => {
    const s = iconSvg({ ...DARK, bg: LOGO_INK });
    expect(s).toContain('viewBox="0 0 200 200"');
    expect(s).toContain(`<rect x="0" y="0" width="200" height="200" rx="47" fill="${LOGO_INK}"/>`);
    expect(s).toContain('translate(40,50)');
    expect(count(s, `d="${GLYPH.A.d}"`)).toBe(1);
    expect(count(s, `d="${TRI}"`)).toBe(1);
    expect(iconSvg(DARK)).not.toContain('<rect');
    expect(iconSvg({ ...DARK, bg: '#fff', radius: 0.5 })).toContain('rx="100"');
  });
});

describe('X의 mask id', () => {
  it('만들 때마다 다르다(한 문서에 로고가 여럿 있어도 겹치지 않는다)', () => {
    const ids = [stackedSvg(DARK), stackedSvg(DARK), horizontalSvg(DARK), logoSvg(apexLayout(), DARK)].flatMap(maskIds);
    expect(ids).toHaveLength(4);
    expect(new Set(ids).size).toBe(4);
  });

  it('mask 하나에 그것을 쓰는 획도 하나(아래로 지나가는 획)', () => {
    const s = horizontalSvg(DARK);
    const [id] = maskIds(s);
    expect(count(s, `mask="url(#${id})"`)).toBe(1);
    expect(s).toContain(`d="${X_GLYPH.under}" fill="${DARK.fg}" mask="url(#${id})"`);
    expect(s).toContain(`<path d="${X_GLYPH.cut}" fill="#000"/>`);
  });

  it('id를 주면 그대로 쓴다(내보내는 파일이 실행마다 같도록)', () => {
    const a = stackedSvg({ ...DARK, id: 'apex-x' });
    expect(maskIds(a)).toEqual(['apex-x']);
    expect(stackedSvg({ ...DARK, id: 'apex-x' })).toBe(a);
  });

  it('X가 여럿이면 id 뒤에 순번이 붙는다', () => {
    const s = logoSvg({ w: 244, h: 100, rows: [{ x: 0, y: 0, scale: 1, tri: false, word: layoutWord('XX') }] }, { ...DARK, id: 'm' });
    expect(maskIds(s)).toEqual(['m', 'm-1']);
  });
});
