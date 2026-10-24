// 실사 차 모델(Sketchfab) 내려받기·검사. 토큰: .env.local 의 SKETCHFAB_TOKEN=...
// 실행: node scripts/assets/cars.mjs [차 id...]        → .assets-cache/sketchfab/<id>/ 에 원본, <id>.inspect.json 에 구조 요약
import { existsSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { CACHE, addCredit, download, ensureDir, getJson, localEnv } from './lib.mjs';

/** 게임 차 id → Sketchfab 모델 uid. 같은 제작자(Ddiaz Design) 위주로 골라 구조가 비슷하다. */
export const CAR_MODELS = {
  'mazda-rx7': '60b2b5e9f5ce45cbb41832793d0e0e68',
  'ford-mustang-gt500': '5e864cfc33294b34b7a43c96646bc9f4',
  'bmw-m4-csl': 'cbd90adb3b2c4af28da1ede516d55b79',
  'porsche-taycan-turbo-gt': '4e1abafe7cf5413587a421377624ba08',
  'nissan-gtr-nismo': '20a14338df064c06a3606bab6894adbc',
  'audi-r8-v10': 'a8bac7478ad74ef885d5812f56d40715',
  'porsche-911-gt3-rs': 'f17a982d5d8a4d97baef4b00b51a4e9a',
  'mercedes-amg-gt-black-series': 'a1c89ee2c731474dacc20701555915c5',
  'ferrari-812-competizione': '2a1c6415c50048e0abdca02067fae59d',
  'mclaren-720s': '738727995dd7489086975659fe852637',
  'lamborghini-aventador-svj': '1910d24bbad34fdda0c4fe30f01b3cc1',
  'bugatti-chiron-super-sport': '6a7520f6853f433eb200ed10fef96f94',
};

export function sourceFile(id) {
  const dir = join(CACHE, 'sketchfab', id);
  if (!existsSync(dir)) return null;
  const glb = readdirSync(dir).find((f) => f.endsWith('.glb'));
  if (glb) return join(dir, glb);
  return existsSync(join(dir, 'scene.gltf')) ? join(dir, 'scene.gltf') : null;
}

async function fetchModel(id, uid, token) {
  const info = await getJson(`https://api.sketchfab.com/v3/models/${uid}`);
  addCredit({
    key: `car-${id}`,
    title: info.name,
    authors: [info.user?.displayName ?? info.user?.username ?? 'unknown'],
    source: info.viewerUrl ?? `https://sketchfab.com/3d-models/${uid}`,
    license: info.license?.label ?? 'unknown',
  });
  if (sourceFile(id)) return info;
  const dl = await getJson(`https://api.sketchfab.com/v3/models/${uid}/download`, { Authorization: `Token ${token}` });
  const dir = ensureDir(join(CACHE, 'sketchfab', id));
  if (dl.glb?.url) {
    await download(dl.glb.url, join(dir, 'model.glb'));
  } else if (dl.gltf?.url) {
    const zip = await download(dl.gltf.url, join(CACHE, 'sketchfab', `${id}.zip`));
    execFileSync('unzip', ['-q', '-o', zip, '-d', dir]);
  } else {
    throw new Error(`${id}: 내려받을 파일이 없음 ${JSON.stringify(Object.keys(dl))}`);
  }
  return info;
}

/** 노드 이름·메시·재질·경계상자를 요약한다(바퀴·페인트 재질을 찾는 데 쓴다). */
async function inspect(id) {
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
  const doc = await io.read(sourceFile(id));
  const root = doc.getRoot();
  let tris = 0;
  const meshes = [];
  for (const node of root.listNodes()) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    let t = 0;
    let min = [Infinity, Infinity, Infinity];
    let max = [-Infinity, -Infinity, -Infinity];
    const world = node.getWorldMatrix();
    const mats = new Set();
    for (const prim of mesh.listPrimitives()) {
      const idx = prim.getIndices();
      const pos = prim.getAttribute('POSITION');
      t += (idx ? idx.getCount() : pos.getCount()) / 3;
      mats.add(prim.getMaterial()?.getName() ?? '');
      const lo = pos.getMin([]);
      const hi = pos.getMax([]);
      for (const c of [lo, hi]) {
        const x = world[0] * c[0] + world[4] * c[1] + world[8] * c[2] + world[12];
        const y = world[1] * c[0] + world[5] * c[1] + world[9] * c[2] + world[13];
        const z = world[2] * c[0] + world[6] * c[1] + world[10] * c[2] + world[14];
        min = [Math.min(min[0], x), Math.min(min[1], y), Math.min(min[2], z)];
        max = [Math.max(max[0], x), Math.max(max[1], y), Math.max(max[2], z)];
      }
    }
    tris += t;
    meshes.push({ node: node.getName(), tris: Math.round(t), mats: [...mats], min: min.map((v) => +v.toFixed(3)), max: max.map((v) => +v.toFixed(3)) });
  }
  const materials = root.listMaterials().map((m) => ({
    name: m.getName(),
    color: m.getBaseColorFactor().map((v) => +v.toFixed(3)),
    metal: m.getMetallicFactor(),
    rough: m.getRoughnessFactor(),
    tex: !!m.getBaseColorTexture(),
    emissive: m.getEmissiveFactor().map((v) => +v.toFixed(2)),
    alpha: m.getAlphaMode(),
  }));
  const textures = root.listTextures().map((t) => ({ name: t.getName() || t.getURI(), size: t.getSize(), mime: t.getMimeType() }));
  const out = { id, tris: Math.round(tris), meshes, materials, textures };
  writeFileSync(join(CACHE, 'sketchfab', `${id}.inspect.json`), JSON.stringify(out, null, 1));
  console.log(id, `tris ${out.tris}`, `meshes ${meshes.length}`, `materials ${materials.length}`, `textures ${textures.length}`);
}

const token = localEnv('SKETCHFAB_TOKEN');
const only = process.argv.slice(2);
for (const [id, uid] of Object.entries(CAR_MODELS)) {
  if (only.length && !only.includes(id)) continue;
  if (!sourceFile(id)) {
    if (!token) throw new Error('SKETCHFAB_TOKEN이 없습니다(.env.local).');
    await fetchModel(id, uid, token);
  }
  await inspect(id);
}
