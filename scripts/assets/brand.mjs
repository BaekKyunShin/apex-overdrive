// ALL OUT GT 로고 파일 정리: 원본은 public/assets/brand/logo.svg(확정 디자인 — 크롬 ALL OUT + 빨간 GT 판, 어두운 바탕용).
// 이 스크립트는 원본이 로고 모듈(src/core/brand/logo.ts)의 크기·이름과 맞는지 확인하고,
// 밝은 바탕(README 밝은 테마 등)용으로 같은 로고를 먹색 둥근 판 위에 얹은 public/assets/brand/logo-plate.svg를 만든다(모양·색은 원본 그대로).
// 파비콘(public/favicon.*, icon-*.png, apple-touch-icon.png)·공유 이미지(public/og-*.jpg)·logo-1600.png는 디자인 완성본 파일이라 만들지 않는다.
// 로고 글자는 Saira(SIL Open Font License) 윤곽을 path로 바꾼 것이다. 자체 제작물이라 credits.json 항목은 없다.
// 실행: node scripts/assets/brand.mjs   (원본 로고를 바꾸면 다시 돌려 결과를 커밋한다)
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { LOGO_NAME, LOGO_PATH, LOGO_SIZE } from '../../src/core/brand/logo.ts';
import { ROOT } from './lib.mjs';

const src = readFileSync(join(ROOT, 'public', LOGO_PATH), 'utf8');
const open = /^<svg\b[^>]*>/.exec(src)?.[0];
if (!open || !src.trimEnd().endsWith('</svg>')) throw new Error('logo.svg: <svg> 뿌리 요소를 찾지 못했다');
const expect = (cond, msg) => {
  if (!cond) throw new Error(`logo.svg와 logo.ts가 다르다: ${msg}`);
};
expect(open.includes(`viewBox="0 0 ${LOGO_SIZE.w} ${LOGO_SIZE.h}"`), `viewBox ≠ 0 0 ${LOGO_SIZE.w} ${LOGO_SIZE.h}`);
expect(open.includes(`aria-label="${LOGO_NAME}"`), `aria-label ≠ ${LOGO_NAME}`);
const inner = src.trimEnd().slice(open.length, -'</svg>'.length);

// 먹색 판(UI 토큰 --ink). 칠한 그림은 상자의 x 6.5~789 · y 0~251.4라(아래는 그림자 자리) 그림 둘레 여백이 같도록 위를 더 둔다.
const INK = '#0b0d11';
const pad = { left: 48, top: 52 };
const W = 892;
const H = 356;
const plate =
  `<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${LOGO_NAME}" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">` +
  `<rect width="${W}" height="${H}" rx="36" fill="${INK}"/>` +
  `<svg x="${pad.left}" y="${pad.top}" width="${LOGO_SIZE.w}" height="${LOGO_SIZE.h}" viewBox="0 0 ${LOGO_SIZE.w} ${LOGO_SIZE.h}" overflow="visible">${inner}</svg>` +
  `</svg>\n`;
writeFileSync(join(ROOT, 'public', 'assets', 'brand', 'logo-plate.svg'), plate);
console.log('svg logo-plate.svg', `${plate.length} B`);
