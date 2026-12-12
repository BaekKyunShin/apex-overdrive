import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LOGO_NAME, LOGO_PATH, LOGO_SIZE } from './logo';

/** 로고 원본(확정 디자인 파일, 런타임이 이 파일을 그대로 읽는다). */
const svg = readFileSync(new URL(`../../../public/${LOGO_PATH}`, import.meta.url), 'utf8');

describe('로고 ALL OUT GT', () => {
  it('게임 이름', () => {
    expect(LOGO_NAME).toBe('ALL OUT GT');
  });

  it('원본 파일은 public 아래 assets/brand/logo.svg', () => {
    expect(LOGO_PATH).toBe('assets/brand/logo.svg');
  });

  it('원본 파일의 크기·viewBox가 LOGO_SIZE와 같다(화면·간판이 이 비율로 자리를 잡는다)', () => {
    expect(svg).toContain(`width="${LOGO_SIZE.w}" height="${LOGO_SIZE.h}"`);
    expect(svg).toContain(`viewBox="0 0 ${LOGO_SIZE.w} ${LOGO_SIZE.h}"`);
  });

  it('원본 파일이 이름을 읽어 준다', () => {
    expect(svg).toContain(`aria-label="${LOGO_NAME}"`);
  });

  it('글꼴·외부 파일 없이 그림만으로 그린다(어디서 불러도 같은 모양)', () => {
    expect(svg).not.toMatch(/<text|<image|<use|@import|href="http/);
  });
});
