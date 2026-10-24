// 서킷 구조물(관중석·고가도로·출발 게이트·피트 건물) 실사 텍스처(Poly Haven, CC0)
// → public/assets/venue/<key>_{color,normal,orm}.jpg (1024px)
// 실행: node scripts/assets/venue.mjs
// neutral: 색을 무채색으로 바꾸고 평균 밝기를 맞춘다(셰이더에서 칠 색을 곱해 쓰므로). contrast = 명암 폭 배수.
import { join } from 'node:path';
import sharp from 'sharp';
import { CACHE, OUT, addCredit, download, ensureDir, polyHavenAuthors } from './lib.mjs';

const SIZE = 1024;

/** 게임 키 → Poly Haven 텍스처. 실제 한 장 크기는 src/render/track/scenery/venueMaterial.ts의 VENUE_LAYERS. */
const TEXTURES = [
  { key: 'formwork', id: 'concrete_slab_wall' },
  { key: 'steel', id: 'blue_metal_plate', neutral: 0.62, contrast: 1.5 },
  { key: 'roof', id: 'corrugated_iron_02', neutral: 0.6, contrast: 1.2 },
  { key: 'shutter', id: 'painted_metal_shutter', neutral: 0.7, contrast: 1 },
];

/** 무채색 + 평균 밝기(sRGB 0~1)를 target으로(명암은 평균을 중심으로 contrast배). */
async function neutralColor(file, target, contrast) {
  const grey = sharp(file).resize(SIZE, SIZE).greyscale();
  const { channels } = await grey.clone().stats();
  return grey.linear(contrast, target * 255 - contrast * channels[0].mean);
}

const dir = ensureDir(join(OUT, 'venue'));
for (const t of TEXTURES) {
  const files = await (await fetch(`https://api.polyhaven.com/files/${t.id}`)).json();
  const get = async (map) => {
    const info = files[map]?.['2k']?.jpg;
    if (!info) throw new Error(`${t.id}: ${map} 없음`);
    return download(info.url, join(CACHE, 'polyhaven', 'tex', t.id, `${map}.jpg`));
  };
  const base = join(dir, t.key);
  const color = t.neutral ? await neutralColor(await get('Diffuse'), t.neutral, t.contrast) : sharp(await get('Diffuse')).resize(SIZE, SIZE);
  await color.jpeg({ quality: 84, mozjpeg: true }).toFile(`${base}_color.jpg`);
  await sharp(await get('nor_gl')).resize(SIZE, SIZE).jpeg({ quality: 86, mozjpeg: true }).toFile(`${base}_normal.jpg`);
  // arm = AO·거칠기·금속성(glTF ORM과 같은 채널 순서)
  await sharp(await get('arm')).resize(SIZE, SIZE).jpeg({ quality: 84, mozjpeg: true }).toFile(`${base}_orm.jpg`);
  addCredit({ key: `texture-${t.id}`, title: t.id, authors: await polyHavenAuthors(t.id), source: `https://polyhaven.com/a/${t.id}`, license: 'CC0' });
  console.log(t.key, t.id);
}
