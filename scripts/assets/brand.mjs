// APEX OVERDRIVE 로고 이미지 내보내기: 게임이 쓰는 공용 로고 모듈(src/core/brand/logo.ts)의 좌표로 SVG·PNG를 만든다.
// → public/assets/brand/logo-{stacked,horizontal}-{dark,light}.svg (바탕 없음. dark = 어두운 바탕용 밝은 글자, light = 밝은 바탕용 먹색 글자)
//   public/assets/brand/icon.svg (먹색 둥근 사각 바탕 + A + 빨간 삼각형) · public/favicon.svg (같은 그림, 브라우저 탭 아이콘)
//   public/assets/brand/logo-stacked-dark.png (가로 2400px, 투명) · icon-1024.png
// 실행: node scripts/assets/brand.mjs   (자체 제작물이라 credits.json 항목은 없다. 로고를 고치면 다시 돌려 결과를 커밋한다)
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { LOGO_COLORS, LOGO_INK, horizontalSvg, iconSvg, stackedLayout, stackedSvg } from '../../src/core/brand/logo.ts';
import { OUT, ROOT, ensureDir } from './lib.mjs';

const DIR = ensureDir(join(OUT, 'brand'));
/** X의 mask id: 파일이 실행마다 같도록 정해 둔다. */
const ID = 'apex-x';

const icon = iconSvg({ ...LOGO_COLORS.dark, bg: LOGO_INK });
const files = {
  'logo-stacked-dark.svg': stackedSvg({ ...LOGO_COLORS.dark, id: ID }),
  'logo-stacked-light.svg': stackedSvg({ ...LOGO_COLORS.light, id: ID }),
  'logo-horizontal-dark.svg': horizontalSvg({ ...LOGO_COLORS.dark, id: ID }),
  'logo-horizontal-light.svg': horizontalSvg({ ...LOGO_COLORS.light, id: ID }),
  'icon.svg': icon,
};

for (const [name, svg] of Object.entries(files)) {
  writeFileSync(join(DIR, name), svg + '\n');
  console.log('svg', name, `${svg.length} B`);
}
writeFileSync(join(ROOT, 'public', 'favicon.svg'), icon + '\n');
console.log('svg', 'favicon.svg');

/** SVG를 가로 width px로 래스터화한다(크기를 SVG에 적어 그 해상도로 바로 그리게 한다). */
async function png(name, svg, width, aspect) {
  const height = Math.round(width / aspect);
  const sized = svg.replace('<svg ', `<svg width="${width}" height="${height}" `);
  const info = await sharp(Buffer.from(sized)).png({ compressionLevel: 9 }).toFile(join(DIR, name));
  console.log('png', name, `${info.width}x${info.height}`, `${(info.size / 1024).toFixed(1)} KB`);
}

const stacked = stackedLayout();
await png('logo-stacked-dark.png', files['logo-stacked-dark.svg'], 2400, stacked.w / stacked.h);
await png('icon-1024.png', icon, 1024, 1);
