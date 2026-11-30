// 방파석 실사 바위(Poly Haven, CC0) → 바다 안벽 앞 인스턴싱용으로 가볍게. 실행: node scripts/assets/rocks.mjs
//  - 모델: 모든 메시를 모아 부피 가운데를 원점에, 가장 긴 변을 1m로 맞추고(게임이 크기를 정한다) 삼각형을 줄여 meshopt 압축 GLB로.
//  - 텍스처: 색(512, webp)·노멀(512, OpenGL)·ORM(256: R 차폐, G 거칠기, B 금속성).
//  - 결과: public/assets/props/rock_*.glb, public/assets/props/tex/rock_*_{color,normal,orm}.webp, src/data/rockMeta.json
//  - 출처는 public/assets/credits.json(게임 크레딧 화면)에 자동으로 넣는다.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { meshopt, prune, simplify, weld } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import { CACHE, OUT, ROOT, addCredit, download, ensureDir, getJson, polyHavenAuthors } from './lib.mjs';

const COLOR = 512;
const NORMAL = 512;
const ORM = 256;

/**
 * 게임 바위 → Poly Haven 원본·목표 삼각형 수. 둘 다 각진 회색 풍화암(방파제 사석처럼 보이는 것)으로 골랐다 —
 * 이끼·지의류가 낀 바위(boulder_01 등)는 물 닿는 높이에서 어색하고, 사막 바위(namaqualand)는 붉다.
 * 원본은 작은 돌(17~32cm)이라 게임에서 1~2.8m로 키운다(모양은 크기와 무관, 텍스처 512면 그 크기에서 충분).
 * 삼각형 520개: 해안 따라 수백 개를 인스턴싱하므로 가볍게(1m 넘는 바위를 5m 밖에서 보면 각이 티 나지 않는다).
 */
const ROCKS = [
  { key: 'rock_a', id: 'rock_07', tris: 520 },
  { key: 'rock_b', id: 'rock_09', tris: 520 },
];

const outDir = ensureDir(join(OUT, 'props'));
const texDir = ensureDir(join(outDir, 'tex'));

async function polyHavenModel(id) {
  const files = await getJson(`https://api.polyhaven.com/files/${id}`);
  const g = files.gltf['1k'].gltf;
  const dir = join(CACHE, 'polyhaven', 'models', id, '1k');
  const main = await download(g.url, join(dir, `${id}.gltf`));
  for (const [rel, f] of Object.entries(g.include ?? {})) await download(f.url, join(dir, rel));
  return main;
}

/** 열 우선 4×4 행렬로 점·방향 변환. */
function xform(m, x, y, z, w) {
  return [m[0] * x + m[4] * y + m[8] * z + m[12] * w, m[1] * x + m[5] * y + m[9] * z + m[13] * w, m[2] * x + m[6] * y + m[10] * z + m[14] * w];
}

function triCount(doc) {
  let t = 0;
  for (const mesh of doc.getRoot().listMeshes()) for (const p of mesh.listPrimitives()) t += (p.getIndices()?.getCount() ?? p.getAttribute('POSITION').getCount()) / 3;
  return Math.round(t);
}

/** 원본의 모든 삼각형을 월드 좌표로 모아 부피 가운데를 원점에, 가장 긴 변을 1m로. */
function gather(src) {
  const pos = [];
  const nor = [];
  const uv = [];
  const idx = [];
  let material;
  for (const node of src.getRoot().listNodes()) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    const m = node.getWorldMatrix();
    for (const prim of mesh.listPrimitives()) {
      material ??= prim.getMaterial();
      const p = prim.getAttribute('POSITION');
      const n = prim.getAttribute('NORMAL');
      const t = prim.getAttribute('TEXCOORD_0');
      const base = pos.length / 3;
      const e = [];
      for (let i = 0; i < p.getCount(); i++) {
        p.getElement(i, e);
        pos.push(...xform(m, e[0], e[1], e[2], 1));
        n.getElement(i, e);
        const v = xform(m, e[0], e[1], e[2], 0);
        const l = Math.hypot(v[0], v[1], v[2]) || 1;
        nor.push(v[0] / l, v[1] / l, v[2] / l);
        t.getElement(i, e);
        uv.push(e[0], e[1]);
      }
      const ix = prim.getIndices();
      if (ix) for (let i = 0; i < ix.getCount(); i++) idx.push(base + ix.getScalar(i));
      else for (let i = 0; i < p.getCount(); i++) idx.push(base + i);
    }
  }
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < pos.length; i += 3) {
    for (let k = 0; k < 3; k++) {
      min[k] = Math.min(min[k], pos[i + k]);
      max[k] = Math.max(max[k], pos[i + k]);
    }
  }
  const size = [0, 1, 2].map((k) => max[k] - min[k]);
  const s = 1 / Math.max(...size);
  const c = [0, 1, 2].map((k) => (min[k] + max[k]) / 2);
  for (let i = 0; i < pos.length; i += 3) for (let k = 0; k < 3; k++) pos[i + k] = (pos[i + k] - c[k]) * s;
  return { pos, nor, uv, idx, material, size: size.map((v) => v * s) };
}

async function writeModel(io, key, g, target) {
  const doc = new Document();
  const buffer = doc.createBuffer();
  const prim = doc
    .createPrimitive()
    .setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(new Float32Array(g.pos)).setBuffer(buffer))
    .setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setArray(new Float32Array(g.nor)).setBuffer(buffer))
    .setAttribute('TEXCOORD_0', doc.createAccessor().setType('VEC2').setArray(new Float32Array(g.uv)).setBuffer(buffer))
    .setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint32Array(g.idx)).setBuffer(buffer))
    .setMaterial(doc.createMaterial(key));
  doc.createScene().addChild(doc.createNode(key).setMesh(doc.createMesh(key).addPrimitive(prim)));
  const before = triCount(doc);
  const ratio = Math.min(1, target / before);
  await doc.transform(weld(), ...(ratio < 1 ? [simplify({ simplifier: MeshoptSimplifier, ratio, error: 0.01 })] : []), prune({ keepAttributes: true }));
  const tris = triCount(doc);
  await doc.transform(meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  await io.write(join(outDir, `${key}.glb`), doc);
  return { before, tris };
}

async function writeTextures(key, material) {
  const img = (t) => Buffer.from(t.getImage());
  const base = join(texDir, key);
  await sharp(img(material.getBaseColorTexture())).resize(COLOR, COLOR).removeAlpha().webp({ quality: 82 }).toFile(`${base}_color.webp`);
  await sharp(img(material.getNormalTexture())).resize(NORMAL, NORMAL).removeAlpha().webp({ quality: 88 }).toFile(`${base}_normal.webp`);
  await sharp(img(material.getMetallicRoughnessTexture())).resize(ORM, ORM).removeAlpha().webp({ quality: 85 }).toFile(`${base}_orm.webp`);
}

await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready, MeshoptSimplifier.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });

const meta = {};
for (const r of ROCKS) {
  const src = await io.read(await polyHavenModel(r.id));
  const g = gather(src);
  const { before, tris } = await writeModel(io, r.key, g, r.tris);
  await writeTextures(r.key, g.material);
  meta[r.key] = { file: `${r.key}.glb`, source: r.id, tris, size: g.size.map((v) => +v.toFixed(3)) };
  console.log(`${r.key} (${r.id}) ${before} → ${tris} tris, size ${g.size.map((v) => v.toFixed(2)).join('×')}`);
  addCredit({ key: `prop-${r.id}`, title: r.id, authors: await polyHavenAuthors(r.id), source: `https://polyhaven.com/a/${r.id}`, license: 'CC0' });
}
const metaFile = join(ROOT, 'src', 'data', 'rockMeta.json');
mkdirSync(dirname(metaFile), { recursive: true });
writeFileSync(metaFile, JSON.stringify(meta, null, 2) + '\n');
