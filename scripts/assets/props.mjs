// 보도 소품 실사 에셋(Poly Haven·ambientCG, CC0) → 게임용으로 가볍게.
// 실행: node scripts/assets/props.mjs
//  - 모델: 필요한 노드만 골라 바닥 중심을 원점에 맞추고, 재질(=텍스처 층)별로 합쳐 삼각형을 줄인 뒤 meshopt 압축 GLB로.
//    재질 이름이 곧 텍스처 층 이름이다(뒤에 '#glow'가 붙으면 밤에 빛나는 부분).
//  - 텍스처: 층마다 색(512, webp)·노멀(512)·ORM(256: R 차폐, G 거칠기, B 금속성). 실행 중 텍스처 배열 한 벌로 묶는다.
//  - 결과: public/assets/props/*.glb, public/assets/props/tex/*.webp, src/data/propMeta.json
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { meshopt, prune, simplify, weld } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import { CACHE, OUT, ROOT, addCredit, download, ensureDir, getJson, polyHavenAuthors } from './lib.mjs';

const COLOR = 512;
const NORMAL = 512;
const ORM = 256;

/** 게임 모델 → Poly Haven 원본 노드·재질(→ 층)·목표 삼각형 수(가까이 tris, 멀리 lod). */
const MODELS = [
  { key: 'hydrant_a', id: 'fire_hydrant', nodes: /^fire_hydrant(_cap_0\d)?$/, layers: { fire_hydrant: 'hydrant' }, tris: 1800, lod: 420 },
  { key: 'hydrant_b', id: 'fire_hydrant', nodes: /^fire_hydrant(_cap_0\d)?_aged$/, layers: { fire_hydrant_aged: 'hydrant_aged' }, tris: 1800, lod: 420 },
  {
    key: 'bench',
    id: 'modular_street_seating',
    nodes: /^(crossbar|legs_single|legs_double|suspended_support_01|back_support_[lr]|arm_rest_0[12]|seat|seat_back)$/,
    layers: { modular_street_seating_armrests: 'bench_arm', modular_street_seating_supports: 'bench_support', modular_street_seating_timber: 'bench_timber' },
    tris: 2600,
    lod: 800,
  },
  { key: 'planter_1', id: 'planter_box_01', nodes: /./, layers: { planter_box_01: 'planter_1' }, tris: 800, lod: 240 },
  { key: 'planter_2', id: 'planter_box_02', nodes: /./, layers: { planter_box_02: 'planter_2' }, tris: 800, lod: 240 },
  { key: 'planter_3', id: 'planter_box_03', nodes: /./, layers: { planter_box_03: 'planter_3' }, tris: 1100, lod: 340 },
  {
    key: 'lamp',
    id: 'street_lamp_01',
    nodes: /./,
    layers: { street_lamp_01: 'lamp', street_lamp_01_glass: 'lamp#glow', street_lamp_01_bulb: 'lamp#glow' },
    tris: 2600,
    lod: 640,
  },
  { key: 'fern_a', id: 'fern_02', nodes: /^fern_02_a$/, layers: { fern_02: 'fern' }, tris: 700, lod: 260 },
  { key: 'fern_b', id: 'fern_02', nodes: /^fern_02_b$/, layers: { fern_02: 'fern' }, tris: 1300, lod: 480 },
  { key: 'fern_d', id: 'fern_02', nodes: /^fern_02_d$/, layers: { fern_02: 'fern' }, tris: 700, lod: 260 },
];

/** 직접 만드는 소품(신호등·볼라드·휴지통·표지판)과 화분 흙에 쓰는 타일 재질. */
const TILES = [
  { layer: 'powder', source: 'ambientcg', id: 'Metal027' },
  { layer: 'paint', source: 'ambientcg', id: 'Metal016' },
  { layer: 'galv', source: 'ambientcg', id: 'Metal041A' },
  { layer: 'soil', source: 'polyhaven', id: 'farm_soil' },
];

/** 거리 이름 표지판(가상의 거리, 4줄). */
const STREETS = ['HARBOR BLVD', 'NEON AVE', 'APEX ST', 'MARINA DR'];

const outDir = ensureDir(join(OUT, 'props'));
const texDir = ensureDir(join(outDir, 'tex'));

async function polyHavenModel(id) {
  const files = await getJson(`https://api.polyhaven.com/files/${id}`);
  const g = files.gltf['2k'].gltf;
  const dir = join(CACHE, 'polyhaven', 'models', id, '2k');
  const main = await download(g.url, join(dir, `${id}.gltf`));
  for (const [rel, f] of Object.entries(g.include ?? {})) await download(f.url, join(dir, rel));
  return { files, main };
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

/** 원본 문서에서 고른 노드의 삼각형을 월드 좌표로 모아 층 이름별로 묶는다. */
function gather(src, spec) {
  const groups = new Map();
  for (const node of src.getRoot().listNodes()) {
    const mesh = node.getMesh();
    if (!mesh || !spec.nodes.test(node.getName())) continue;
    const m = node.getWorldMatrix();
    for (const prim of mesh.listPrimitives()) {
      const name = spec.layers[prim.getMaterial()?.getName() ?? ''];
      if (!name) continue;
      let g = groups.get(name);
      if (!g) groups.set(name, (g = { pos: [], nor: [], uv: [], idx: [] }));
      const pos = prim.getAttribute('POSITION');
      const nor = prim.getAttribute('NORMAL');
      const uv = prim.getAttribute('TEXCOORD_0');
      const base = g.pos.length / 3;
      const e = [];
      for (let i = 0; i < pos.getCount(); i++) {
        pos.getElement(i, e);
        g.pos.push(...xform(m, e[0], e[1], e[2], 1));
        nor.getElement(i, e);
        const n = xform(m, e[0], e[1], e[2], 0);
        const l = Math.hypot(n[0], n[1], n[2]) || 1;
        g.nor.push(n[0] / l, n[1] / l, n[2] / l);
        uv.getElement(i, e);
        g.uv.push(e[0], e[1]);
      }
      const idx = prim.getIndices();
      if (idx) for (let i = 0; i < idx.getCount(); i++) g.idx.push(base + idx.getScalar(i));
      else for (let i = 0; i < pos.getCount(); i++) g.idx.push(base + i);
    }
  }
  if (!groups.size) throw new Error(`${spec.key}: 고른 노드가 없음`);
  // 바닥 중심을 원점으로
  let min = [Infinity, Infinity, Infinity];
  let max = [-Infinity, -Infinity, -Infinity];
  for (const g of groups.values()) {
    for (let i = 0; i < g.pos.length; i += 3) {
      for (let k = 0; k < 3; k++) {
        min[k] = Math.min(min[k], g.pos[i + k]);
        max[k] = Math.max(max[k], g.pos[i + k]);
      }
    }
  }
  const off = [(min[0] + max[0]) / 2, min[1], (min[2] + max[2]) / 2];
  for (const g of groups.values()) for (let i = 0; i < g.pos.length; i += 3) for (let k = 0; k < 3; k++) g.pos[i + k] -= off[k];
  return { groups, size: [max[0] - min[0], max[1] - min[1], max[2] - min[2]] };
}

/** 모은 삼각형 → 목표 수까지 줄인 meshopt 압축 GLB. error는 허용 오차(모델 크기 대비). */
async function writeLevel(io, key, groups, target, error) {
  const doc = new Document();
  const buffer = doc.createBuffer();
  const mesh = doc.createMesh(key);
  for (const [name, g] of groups) {
    const prim = doc
      .createPrimitive()
      .setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(new Float32Array(g.pos)).setBuffer(buffer))
      .setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setArray(new Float32Array(g.nor)).setBuffer(buffer))
      .setAttribute('TEXCOORD_0', doc.createAccessor().setType('VEC2').setArray(new Float32Array(g.uv)).setBuffer(buffer))
      .setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint32Array(g.idx)).setBuffer(buffer))
      .setMaterial(doc.createMaterial(name));
    mesh.addPrimitive(prim);
  }
  doc.createScene().addChild(doc.createNode(key).setMesh(mesh));
  const before = triCount(doc);
  const ratio = Math.min(1, target / before);
  // 텍스처가 없는 재질이라 prune이 uv를 지우지 않게 keepAttributes.
  await doc.transform(weld(), ...(ratio < 1 ? [simplify({ simplifier: MeshoptSimplifier, ratio, error })] : []), prune({ keepAttributes: true }));
  const tris = triCount(doc);
  await doc.transform(meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  await io.write(join(outDir, `${key}.glb`), doc);
  return { before, tris };
}

async function buildModel(io, spec) {
  const { main } = await polyHavenModel(spec.id);
  const src = await io.read(main);
  const { groups, size } = gather(src, spec);
  const near = await writeLevel(io, spec.key, groups, spec.tris, 0.006);
  const far = await writeLevel(io, `${spec.key}_lod1`, groups, spec.lod, 0.08);
  console.log(`${spec.key.padEnd(10)} ${near.before} → ${near.tris} / ${far.tris} tris, size ${size.map((v) => v.toFixed(2)).join('×')} m`);
  return { tris: near.tris, size: size.map((v) => +v.toFixed(3)), lod1: { file: `${spec.key}_lod1.glb`, tris: far.tris } };
}

/** 같은 층 텍스처를 한 번만 만든다. */
const doneLayers = new Set();

async function writeLayer(layer, { color, normal, orm, alpha }) {
  if (doneLayers.has(layer)) return;
  doneLayers.add(layer);
  const base = join(texDir, layer);
  let img = sharp(color).resize(COLOR, COLOR).removeAlpha();
  if (alpha) img = img.joinChannel(await sharp(alpha).resize(COLOR, COLOR).greyscale().toBuffer());
  await img.webp({ quality: 82, alphaQuality: 90 }).toFile(`${base}_color.webp`);
  await sharp(normal).resize(NORMAL, NORMAL).removeAlpha().webp({ quality: 88 }).toFile(`${base}_normal.webp`);
  await sharp(orm).resize(ORM, ORM).removeAlpha().webp({ quality: 85 }).toFile(`${base}_orm.webp`);
}

/** Poly Haven 모델 재질의 텍스처(문서에 들어 있는 jpg) → 층. */
async function modelLayers(io, spec) {
  const { files, main } = await polyHavenModel(spec.id);
  const src = await io.read(main);
  for (const mat of src.getRoot().listMaterials()) {
    const name = spec.layers[mat.getName()];
    if (!name || name.includes('#')) continue;
    const img = (t) => Buffer.from(t.getImage());
    let alpha;
    if (mat.getAlphaMode() === 'MASK') {
      const a = files.Alpha?.['2k']?.png ?? files.Alpha?.['2k']?.jpg;
      alpha = await download(a.url, join(CACHE, 'polyhaven', 'models', spec.id, `alpha_2k.${a.url.split('.').pop()}`));
    }
    await writeLayer(name, { color: img(mat.getBaseColorTexture()), normal: img(mat.getNormalTexture()), orm: img(mat.getMetallicRoughnessTexture()), alpha });
  }
}

async function ambientCgLayer(layer, id) {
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
  const gray = async (file, fill) => (file ? sharp(file).resize(ORM, ORM).greyscale().raw().toBuffer() : Buffer.alloc(ORM * ORM, fill));
  const ao = await gray(f('AmbientOcclusion'), 255);
  const rough = await gray(f('Roughness'), 128);
  const metal = await gray(f('Metalness'), 0);
  const orm = Buffer.alloc(ORM * ORM * 3);
  for (let i = 0; i < ORM * ORM; i++) {
    orm[i * 3] = ao[i];
    orm[i * 3 + 1] = rough[i];
    orm[i * 3 + 2] = metal[i];
  }
  await writeLayer(layer, { color: f('Color'), normal: f('NormalGL'), orm: await sharp(orm, { raw: { width: ORM, height: ORM, channels: 3 } }).png().toBuffer() });
  addCredit({ key: `prop-${id}`, title: id, authors: ['ambientCG (Lennart Demes)'], source: `https://ambientcg.com/a/${id}`, license: 'CC0' });
}

async function polyHavenTextureLayer(layer, id) {
  const files = await getJson(`https://api.polyhaven.com/files/${id}`);
  const get = (map) => download(files[map]['1k'].jpg.url, join(CACHE, 'polyhaven', 'tex', id, `${map}_1k.jpg`));
  await writeLayer(layer, { color: await get('Diffuse'), normal: await get('nor_gl'), orm: await get('arm') });
  addCredit({ key: `prop-${id}`, title: id, authors: await polyHavenAuthors(id), source: `https://polyhaven.com/a/${id}`, license: 'CC0' });
}

/** 거리 이름 표지판: 4줄(512×128씩), 초록 바탕·흰 글자·흰 테두리. 노멀은 평평, 반사 시트라 약간 매끈. */
async function signLayer() {
  const rows = STREETS.map(
    (name, k) => `
    <g transform="translate(0 ${k * 128})">
      <rect x="0" y="0" width="512" height="128" fill="#0b5d2e"/>
      <rect x="9" y="9" width="494" height="110" rx="10" fill="none" stroke="#f4f4ee" stroke-width="5"/>
      <text x="256" y="86" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-weight="700" font-size="60" fill="#f4f4ee" letter-spacing="2">${name}</text>
    </g>`,
  );
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512">${rows.join('')}</svg>`;
  const color = await sharp(Buffer.from(svg)).png().toBuffer();
  const normal = await sharp({ create: { width: 8, height: 8, channels: 3, background: { r: 128, g: 128, b: 255 } } }).png().toBuffer();
  const orm = await sharp({ create: { width: 8, height: 8, channels: 3, background: { r: 255, g: 90, b: 0 } } }).png().toBuffer();
  await writeLayer('sign', { color, normal, orm });
}

await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready, MeshoptSimplifier.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });

const models = {};
for (const spec of MODELS) {
  models[spec.key] = { file: `${spec.key}.glb`, ...(await buildModel(io, spec)) };
  await modelLayers(io, spec);
}
for (const id of new Set(MODELS.map((m) => m.id))) {
  addCredit({ key: `prop-${id}`, title: id, authors: await polyHavenAuthors(id), source: `https://polyhaven.com/a/${id}`, license: 'CC0' });
}
for (const t of TILES) {
  if (t.source === 'ambientcg') await ambientCgLayer(t.layer, t.id);
  else await polyHavenTextureLayer(t.layer, t.id);
}
await signLayer();

const meta = { layers: [...doneLayers], models };
const metaFile = join(ROOT, 'src', 'data', 'propMeta.json');
mkdirSync(dirname(metaFile), { recursive: true });
writeFileSync(metaFile, JSON.stringify(meta, null, 2) + '\n');
console.log('layers', meta.layers.join(', '));
