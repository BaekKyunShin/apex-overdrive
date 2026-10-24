// 실사 차 모델(glTF/GLB) → 게임용으로 가볍게: 중복 제거·정점 병합·삼각형 줄이기·텍스처 WebP 축소·meshopt 압축.
// 노드 이름(바퀴 등)은 그대로 둔다. 실행: node scripts/assets/optimize-car.mjs <입력> <출력> [최대 삼각형 수] [텍스처 크기]
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, meshopt, prune, simplify, textureCompress, weld } from '@gltf-transform/functions';
import draco3d from 'draco3dgltf';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';

function triangleCount(doc) {
  let tris = 0;
  for (const mesh of doc.getRoot().listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      const idx = prim.getIndices();
      const pos = prim.getAttribute('POSITION');
      tris += (idx ? idx.getCount() : pos.getCount()) / 3;
    }
  }
  return Math.round(tris);
}

export async function optimizeCar(input, output, { maxTris = 160_000, textureSize = 1024 } = {}) {
  await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready, MeshoptSimplifier.ready]);
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
    'draco3d.decoder': await draco3d.createDecoderModule(),
    'meshopt.decoder': MeshoptDecoder,
    'meshopt.encoder': MeshoptEncoder,
  });
  const doc = await io.read(input);
  const before = triangleCount(doc);
  const ratio = Math.min(1, maxTris / Math.max(1, before));
  await doc.transform(
    dedup(),
    prune(),
    weld(),
    ...(ratio < 1 ? [simplify({ simplifier: MeshoptSimplifier, ratio, error: 0.0006 })] : []),
    textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [textureSize, textureSize] }),
    meshopt({ encoder: MeshoptEncoder, level: 'medium' }),
  );
  // 드라코로 들어온 모델은 meshopt로 다시 묶었으므로 드라코 확장을 뗀다(게임은 meshopt 해독기만 쓴다).
  for (const ext of doc.getRoot().listExtensionsUsed()) {
    if (ext.extensionName === 'KHR_draco_mesh_compression') ext.dispose();
  }
  await io.write(output, doc);
  return { before, after: triangleCount(doc) };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [input, output, maxTris, textureSize] = process.argv.slice(2);
  if (!input || !output) {
    console.error('사용법: node scripts/assets/optimize-car.mjs <입력> <출력> [최대 삼각형] [텍스처 크기]');
    process.exit(1);
  }
  const r = await optimizeCar(input, output, { maxTris: Number(maxTris ?? 160000), textureSize: Number(textureSize ?? 1024) });
  console.log(`삼각형 ${r.before} → ${r.after}`);
}
