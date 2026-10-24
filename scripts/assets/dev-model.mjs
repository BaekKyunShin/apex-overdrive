// 개발 확인용 실사 차(three.js 예제의 페라리 458) → public/dev-assets/ (git·배포 제외).
// 원본 출처(Sketchfab)가 지워져 라이선스를 확인할 수 없으므로 연결 작업 확인에만 쓴다. 실행: node scripts/assets/dev-model.mjs
import { join } from 'node:path';
import { ROOT, download, ensureDir } from './lib.mjs';
import { optimizeCar } from './optimize-car.mjs';

const dir = ensureDir(join(ROOT, 'public', 'dev-assets'));
const src = await download('https://raw.githubusercontent.com/mrdoob/three.js/r180/examples/models/gltf/ferrari.glb', join(dir, 'ferrari.glb'));
const r = await optimizeCar(src, join(dir, 'ferrari.opt.glb'), { maxTris: 120_000, textureSize: 1024 });
console.log(`삼각형 ${r.before} → ${r.after}`);
