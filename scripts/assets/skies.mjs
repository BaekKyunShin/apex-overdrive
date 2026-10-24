// 실사 하늘(Poly Haven HDRI, CC0) → 게임용 위쪽 반구 WebP + 메타(JSON).
// 실행: node scripts/assets/skies.mjs [키...]
// 8비트로 저장하므로 밝기를 scale로 나눠 담고, 게임에서 다시 곱한다(태양 원반만 잘림 — 직사광은 별도 광원).
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { FloatType } from 'three';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';
import { findSun, percentileLuminance } from '../../src/render/env/equirect.ts';
import { CACHE, OUT, ROOT, addCredit, download, ensureDir, polyHavenAuthors } from './lib.mjs';

/** 게임 하늘 키 → Poly Haven HDRI. */
export const SKIES = {
  day: 'kloofendal_48d_partly_cloudy_puresky',
  sunset: 'qwantani_sunset_puresky',
  night: 'qwantani_night_puresky',
  overcast: 'kloofendal_overcast_puresky',
  snow: 'snow_field_puresky',
};

const RES = '8k';
const OUT_W = 8192;

function srgb(x) {
  const v = x <= 0.0031308 ? 12.92 * x : 1.055 * Math.pow(x, 1 / 2.4) - 0.055;
  return Math.max(0, Math.min(255, Math.round(v * 255)));
}

function bandAverage(data, w, h, v0, v1) {
  // v: 0 = 맨 아래, 1 = 천정. 데이터 행 0이 맨 위.
  const r0 = Math.max(0, Math.floor((1 - v1) * h));
  const r1 = Math.min(h, Math.ceil((1 - v0) * h));
  let r = 0;
  let g = 0;
  let b = 0;
  let n = 0;
  for (let row = r0; row < r1; row++) {
    for (let c = 0; c < w; c += 4) {
      const o = (row * w + c) * 4;
      r += data[o];
      g += data[o + 1];
      b += data[o + 2];
      n++;
    }
  }
  return [r / n, g / n, b / n].map((x) => Number(x.toFixed(5)));
}

async function convert(key, id) {
  const url = `https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/${RES}/${id}_${RES}.hdr`;
  const file = await download(url, join(CACHE, 'polyhaven', 'hdri', `${id}_${RES}.hdr`));
  const loader = new HDRLoader().setDataType(FloatType);
  const buf = readFileSync(file);
  const hdr = loader.parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
  const { width: w, height: h, data } = hdr;
  const sun = findSun(data, w, h);
  const scale = percentileLuminance(data, w, h, 0.995) * 1.15;
  const horizon = bandAverage(data, w, h, 0.5, 0.53);
  const zenith = bandAverage(data, w, h, 0.9, 1.0);

  // 위쪽 반구만(행 0 ~ h/2), 가로 OUT_W로 줄이며 박스 평균.
  const outH = OUT_W / 4;
  const sx = w / OUT_W;
  const sy = h / 2 / outH;
  const px = Buffer.alloc(OUT_W * outH * 3);
  for (let y = 0; y < outH; y++) {
    const ry0 = Math.floor(y * sy);
    const ry1 = Math.max(ry0 + 1, Math.floor((y + 1) * sy));
    for (let x = 0; x < OUT_W; x++) {
      const rx0 = Math.floor(x * sx);
      const rx1 = Math.max(rx0 + 1, Math.floor((x + 1) * sx));
      let r = 0;
      let g = 0;
      let b = 0;
      let n = 0;
      for (let yy = ry0; yy < ry1; yy++)
        for (let xx = rx0; xx < rx1; xx++) {
          const o = (yy * w + xx) * 4;
          r += data[o];
          g += data[o + 1];
          b += data[o + 2];
          n++;
        }
      const o = (y * OUT_W + x) * 3;
      px[o] = srgb(r / n / scale);
      px[o + 1] = srgb(g / n / scale);
      px[o + 2] = srgb(b / n / scale);
    }
  }
  const dir = ensureDir(join(OUT, 'sky'));
  await sharp(px, { raw: { width: OUT_W, height: outH, channels: 3 } }).webp({ quality: 90, effort: 5 }).toFile(join(dir, `${key}.webp`));
  // 미리보기(검토용, 캐시에만)
  await sharp(px, { raw: { width: OUT_W, height: outH, channels: 3 } }).resize(1600).jpeg({ quality: 80 }).toFile(join(CACHE, `preview-sky-${key}.jpg`));
  const meta = {
    key,
    id,
    scale: Number(scale.toFixed(4)),
    sun: { elevationDeg: Number(sun.elevationDeg.toFixed(2)), azimuthDeg: Number(sun.azimuthDeg.toFixed(2)), peak: Number(sun.peak.toFixed(2)) },
    horizon,
    zenith,
  };
  // 게임 코드가 동기적으로 읽도록 src/data/skyMeta.json에 모은다.
  const metaFile = join(ROOT, 'src', 'data', 'skyMeta.json');
  const all = existsSync(metaFile) ? JSON.parse(readFileSync(metaFile, 'utf8')) : {};
  all[key] = meta;
  writeFileSync(metaFile, JSON.stringify(all, null, 2) + '\n');
  addCredit({
    key: `sky-${key}`,
    title: id,
    authors: await polyHavenAuthors(id),
    source: `https://polyhaven.com/a/${id}`,
    license: 'CC0',
  });
  console.log(key, id, `scale ${meta.scale}`, `sun el ${sun.elevationDeg.toFixed(1)} az ${sun.azimuthDeg.toFixed(1)}`, `horizon ${horizon}`);
}

const keys = process.argv.slice(2);
for (const [key, id] of Object.entries(SKIES)) {
  if (keys.length && !keys.includes(key)) continue;
  await convert(key, id);
}
