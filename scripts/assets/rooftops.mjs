// 옥상·설비·상가 차양용 실사 텍스처(ambientCG·Poly Haven, CC0) → public/assets/rooftop/<key>_{color,normal,orm}.jpg
// 실행: node scripts/assets/rooftops.mjs
// ORM = R 주변광 차폐, G 거칠기, B 금속성(glTF 규칙). 콘크리트 층은 public/assets/textures/concrete_*를 그대로 쓴다.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import sharp from 'sharp';
import { CACHE, OUT, addCredit, download, ensureDir, polyHavenAuthors } from './lib.mjs';

const SIZE = 512;

/** 게임 키 → 원본. 층 순서는 src/render/track/scenery/rooftopTextures.ts의 ROOF_LAYERS와 같다. */
const SETS = [
  { key: 'roof', src: 'ambientcg', id: 'Gravel040' },
  { key: 'metal', src: 'ambientcg', id: 'Metal016' },
  { key: 'corrugated', src: 'ambientcg', id: 'CorrugatedSteel005' },
  { key: 'wood', src: 'polyhaven', id: 'planks_brown_10' },
  { key: 'grass', src: 'ambientcg', id: 'Grass004' },
];

async function ambientSet(id) {
  const dir = join(CACHE, 'ambientcg', `${id}_1K`);
  if (!existsSync(dir)) {
    const zip = await download(`https://ambientcg.com/get?file=${id}_1K-JPG.zip`, join(CACHE, 'ambientcg', `${id}_1K-JPG.zip`));
    ensureDir(dir);
    execFileSync('unzip', ['-q', '-o', zip, '-d', dir]);
  }
  const f = (map) => {
    const p = join(dir, `${id}_1K-JPG_${map}.jpg`);
    return existsSync(p) ? p : null;
  };
  return { color: f('Color'), normal: f('NormalGL'), ao: f('AmbientOcclusion'), rough: f('Roughness'), metal: f('Metalness') };
}

async function polyHavenSet(id) {
  const files = await (await fetch(`https://api.polyhaven.com/files/${id}`)).json();
  const get = async (map) => {
    const info = files[map]?.['1k']?.jpg;
    if (!info) return null;
    return download(info.url, join(CACHE, 'polyhaven', 'tex', id, `1k_${map}.jpg`));
  };
  return { color: await get('Diffuse'), normal: await get('nor_gl'), arm: await get('arm') };
}

async function gray(file, fallback) {
  if (!file) return Buffer.alloc(SIZE * SIZE, fallback);
  return sharp(file).resize(SIZE, SIZE).greyscale().raw().toBuffer();
}

const outDir = ensureDir(join(OUT, 'rooftop'));
for (const s of SETS) {
  const base = join(outDir, s.key);
  if (s.src === 'ambientcg') {
    const m = await ambientSet(s.id);
    await sharp(m.color).resize(SIZE, SIZE).jpeg({ quality: 86 }).toFile(`${base}_color.jpg`);
    await sharp(m.normal).resize(SIZE, SIZE).jpeg({ quality: 90 }).toFile(`${base}_normal.jpg`);
    const ao = await gray(m.ao, 255);
    const rough = await gray(m.rough, 200);
    const metal = await gray(m.metal, 0);
    const orm = Buffer.alloc(SIZE * SIZE * 3);
    for (let i = 0; i < SIZE * SIZE; i++) {
      orm[i * 3] = ao[i];
      orm[i * 3 + 1] = rough[i];
      orm[i * 3 + 2] = metal[i];
    }
    await sharp(orm, { raw: { width: SIZE, height: SIZE, channels: 3 } }).jpeg({ quality: 90 }).toFile(`${base}_orm.jpg`);
    addCredit({ key: `rooftop-${s.id}`, title: s.id, authors: ['ambientCG (Lennart Demes)'], source: `https://ambientcg.com/a/${s.id}`, license: 'CC0' });
  } else {
    const m = await polyHavenSet(s.id);
    await sharp(m.color).resize(SIZE, SIZE).jpeg({ quality: 86 }).toFile(`${base}_color.jpg`);
    await sharp(m.normal).resize(SIZE, SIZE).jpeg({ quality: 90 }).toFile(`${base}_normal.jpg`);
    await sharp(m.arm).resize(SIZE, SIZE).jpeg({ quality: 90 }).toFile(`${base}_orm.jpg`);
    addCredit({ key: `rooftop-${s.id}`, title: s.id, authors: await polyHavenAuthors(s.id), source: `https://polyhaven.com/a/${s.id}`, license: 'CC0' });
  }
  console.log(s.key, s.id);
}
