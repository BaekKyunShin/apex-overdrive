// 건물 외벽 실사 텍스처(ambientCG, CC0) → 1024px 색·노멀·ORM·발광 JPG + 메타(src/data/facadeMeta.json).
// 실행: node scripts/assets/facades.mjs
// ORM = R 주변광 차폐, G 거칠기, B 금속성(glTF 규칙). 발광은 밤 창문 불빛(C 변형 또는 색 지도에서 만든 창 마스크).
import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import sharp from 'sharp';
import { CACHE, OUT, ROOT, addCredit, download, ensureDir } from './lib.mjs';

const SIZE = 1024;

/** 게임 외벽 목록. tile = 텍스처 한 장이 덮는 실제 크기(m), grid = 창 칸 수(가로, 세로) — 밤 불빛을 칸마다 켜고 끄는 데 쓴다. */
const FACADES = [
  { key: 'glass', id: 'Facade001', tile: [26, 26], grid: [8, 8], emit: 'cells' },
  { key: 'office', id: 'Facade006', tile: [25, 25], grid: [10, 7], emit: 'darkWindows' },
  { key: 'brick', id: 'Facade018A', night: 'Facade018C', tile: [20, 20], grid: [6, 6] },
  { key: 'stone', id: 'Facade019A', night: 'Facade019C', tile: [20, 20], grid: [6, 6] },
  { key: 'pillar', id: 'Facade020A', night: 'Facade020C', tile: [20, 20], grid: [6, 6] },
];

async function fetchSet(id) {
  const dir = join(CACHE, 'ambientcg', id);
  if (!existsSync(dir)) {
    const zip = await download(`https://ambientcg.com/get?file=${id}_2K-JPG.zip`, join(CACHE, 'ambientcg', `${id}.zip`));
    ensureDir(dir);
    execFileSync('unzip', ['-q', '-o', zip, '-d', dir]);
  }
  return (map) => {
    const f = join(dir, `${id}_2K-JPG_${map}.jpg`);
    return existsSync(f) ? f : null;
  };
}

async function gray(file, fallback) {
  if (!file) return Buffer.alloc(SIZE * SIZE, fallback);
  return sharp(file).resize(SIZE, SIZE).greyscale().raw().toBuffer();
}

const outDir = ensureDir(join(OUT, 'facades'));
const meta = [];
for (const f of FACADES) {
  const day = await fetchSet(f.id);
  const base = join(outDir, f.key);
  await sharp(day('Color')).resize(SIZE, SIZE).jpeg({ quality: 86 }).toFile(`${base}_color.jpg`);
  await sharp(day('NormalGL')).resize(SIZE, SIZE).jpeg({ quality: 90 }).toFile(`${base}_normal.jpg`);
  const ao = await gray(day('AmbientOcclusion'), 255);
  const rough = await gray(day('Roughness'), 200);
  const metal = await gray(day('Metalness'), 0);
  const orm = Buffer.alloc(SIZE * SIZE * 3);
  for (let i = 0; i < SIZE * SIZE; i++) {
    orm[i * 3] = ao[i];
    orm[i * 3 + 1] = rough[i];
    orm[i * 3 + 2] = metal[i];
  }
  await sharp(orm, { raw: { width: SIZE, height: SIZE, channels: 3 } }).jpeg({ quality: 90 }).toFile(`${base}_orm.jpg`);

  // 밤 창문 불빛
  let emit;
  if (f.night) {
    const night = await fetchSet(f.night);
    emit = await sharp(night('Emission')).resize(SIZE, SIZE).removeAlpha().raw().toBuffer();
  } else if (f.emit === 'darkWindows') {
    // 밝은 띠(벽) 사이 어두운 유리를 창으로 본다.
    const lum = await gray(day('Color'), 0);
    emit = Buffer.alloc(SIZE * SIZE * 3);
    for (let i = 0; i < SIZE * SIZE; i++) {
      const w = lum[i] < 150 ? 255 : 0;
      emit[i * 3] = w;
      emit[i * 3 + 1] = Math.round(w * 0.86);
      emit[i * 3 + 2] = Math.round(w * 0.66);
    }
  } else {
    // 통유리: 색 지도의 어두운 창틀선을 빼고 칸 전체를 은은하게.
    const lum = await gray(day('Color'), 0);
    emit = Buffer.alloc(SIZE * SIZE * 3);
    for (let i = 0; i < SIZE * SIZE; i++) {
      const w = lum[i] > 40 ? 230 : 0;
      emit[i * 3] = w;
      emit[i * 3 + 1] = Math.round(w * 0.9);
      emit[i * 3 + 2] = Math.round(w * 0.78);
    }
  }
  await sharp(emit, { raw: { width: SIZE, height: SIZE, channels: 3 } }).jpeg({ quality: 85 }).toFile(`${base}_emit.jpg`);

  meta.push({ key: f.key, id: f.id, night: f.night ?? null, tile: f.tile, grid: f.grid });
  for (const id of [f.id, f.night].filter(Boolean)) {
    addCredit({ key: `facade-${id}`, title: id, authors: ['ambientCG (Lennart Demes)'], source: `https://ambientcg.com/a/${id}`, license: 'CC0' });
  }
  console.log(f.key, f.id, f.night ?? '');
}
writeFileSync(join(ROOT, 'src', 'data', 'facadeMeta.json'), JSON.stringify(meta, null, 2) + '\n');
