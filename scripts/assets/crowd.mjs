// 관중 임포스터: Sketchfab 실사 인물 스캔(뼈대 있는 모델, CC BY) → 자세(앉음·박수·서서 지켜봄·환호)별·시점별 색·노멀 아틀라스.
// 결과: public/assets/crowd/crowd_color.webp(바탕색 + 알파 = 덮임),
//       crowd_normal.jpg(반 해상도: RG 팔면체 노멀(사람 기준 공간), B 윗옷 표시 0~1),
//       src/data/crowdMeta.json(시점·자세·틀 크기·사람별 키·윗옷 밝기 중앙값).
// 실행: node scripts/assets/crowd.mjs [--preview] [--inspect]   (토큰: .env.local SKETCHFAB_TOKEN, 헤드리스 크로미움에서 three.js로 굽는다)
import { createReadStream, existsSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, sep } from 'node:path';
import { chromium } from '@playwright/test';
import sharp from 'sharp';
import { CACHE, OUT, ROOT, addCredit, download, ensureDir, getJson, localEnv } from './lib.mjs';

/** 굽는 사람들(모두 실제 사람 사진 스캔 + 뼈대). Renderpeople 무료 표본(CC BY)과 in3D 아이폰 스캔(CC BY). */
export const PEOPLE = [
  { key: 'rp-nathan', uid: '143a2b1ea5eb4385ae90a73657aca3bc' },
  // 가슴 앞으로 늘어진 긴 머리카락 때문에 윗옷 대표색을 직접 준다(흰 민소매).
  { key: 'rp-sophia', uid: 'dc448c3be0e74f96a55fb475a13433cf', topColor: [0.86, 0.84, 0.8] },
  { key: 'rp-manuel', uid: 'e65e0fef4e0743868c8d5bff36d61116' },
  { key: 'rp-eric', uid: 'a46bc9f67aaa415bb4f3241eef900e7f' },
  { key: 'rp-carla', uid: 'acf520f450d14dd799f98a6fede3edf5' },
  { key: 'rp-claudia', uid: 'c659bd0accab47c6bbe390cf822a2b92' },
  // 스캔 배율이 실제보다 크다(서 있는 키 2.8m) → 실제 키로 맞춘다. 고개를 숙인 채 스캔돼 45° 든다.
  { key: 'in3d-iphonex', uid: '73e467dfc8a04914bb314a9410077858', height: 1.8, headPitch: 45 },
  { key: 'in3d-body', uid: 'ba278d0f7800428a9f243d1d8b555234' },
];

/** 시점(그 사람 정면에서 왼쪽(+)·오른쪽(−)으로 돈 각, 도). 트랙 쪽 카메라는 대부분 ±70° 안에서 본다. */
const VIEWS = [-70, -35, 0, 35, 70];
/** 자세(순서 = 아틀라스 열 묶음). 앉음 3(가만히·박수 벌림·박수 모음) + 섬 3(지켜봄·환호 V·환호 주먹). */
const POSES = ['sit', 'clapA', 'clapB', 'stand', 'cheerA', 'cheerB'];
const SEATED = new Set(['sit', 'clapA', 'clapB']);
/** 프레임 크기(px, 폭 × 높이)·초표본 배율. 앉은 틀과 선 틀은 실제 크기가 다르고 픽셀 크기는 같다. */
const FRAME = [128, 192];
const SS = 3;
/** 일어서면 앉았던 골반 자리보다 이만큼(m) 앞(트랙 쪽)에 선다. */
const STAND_FORWARD = 0.3;

const args = process.argv.slice(2);
const preview = args.includes('--preview');
const inspect = args.includes('--inspect');
const only = args.filter((a) => !a.startsWith('--'));
const people = only.length ? PEOPLE.filter((p) => only.includes(p.key)) : PEOPLE;

const modelDir = (key) => join(CACHE, 'sketchfab', 'crowd', key);

async function fetchPerson(p) {
  const info = await getJson(`https://api.sketchfab.com/v3/models/${p.uid}`);
  addCredit({
    key: `crowd-${p.key}`,
    title: info.name,
    authors: [info.user?.displayName ?? info.user?.username ?? 'unknown'],
    source: info.viewerUrl ?? `https://sketchfab.com/3d-models/${p.uid}`,
    license: info.license?.label ?? 'unknown',
  });
  const dir = ensureDir(modelDir(p.key));
  if (readdirSync(dir).some((f) => f.endsWith('.glb'))) return info;
  const token = localEnv('SKETCHFAB_TOKEN');
  if (!token) throw new Error('SKETCHFAB_TOKEN이 .env.local에 없음');
  const dl = await getJson(`https://api.sketchfab.com/v3/models/${p.uid}/download`, { Authorization: `Token ${token}` });
  if (!dl.glb?.url) throw new Error(`${p.key}: glb 내려받기 없음`);
  await download(dl.glb.url, join(dir, 'model.glb'));
  return info;
}

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.glb': 'model/gltf-binary', '.bin': 'application/octet-stream', '.jpg': 'image/jpeg', '.png': 'image/png' };
const PAGE = `<!doctype html><html><head><meta charset="utf-8">
<script type="importmap">{"imports":{"three":"/three/build/three.module.js","three/addons/":"/three/examples/jsm/"}}</script>
</head><body><script type="module" src="/bake.js"></script></body></html>`;

/** 굽기 페이지·three·모델 파일을 내주는 임시 서버. */
function serve() {
  const roots = { '/three/': join(ROOT, 'node_modules', 'three'), '/model/': join(CACHE, 'sketchfab', 'crowd') };
  const server = createServer((req, res) => {
    const url = decodeURIComponent((req.url ?? '/').split('?')[0]);
    if (url === '/') {
      res.writeHead(200, { 'content-type': 'text/html' });
      res.end(PAGE);
      return;
    }
    let file = url === '/bake.js' ? join(ROOT, 'scripts', 'assets', 'crowdBake.browser.js') : null;
    for (const [prefix, dir] of Object.entries(roots)) {
      if (!file && url.startsWith(prefix)) {
        const p = normalize(join(dir, url.slice(prefix.length)));
        if (p.startsWith(dir + sep)) file = p;
      }
    }
    if (!file || !existsSync(file) || !statSync(file).isFile()) {
      res.writeHead(404);
      res.end();
      return;
    }
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' });
    createReadStream(file).pipe(res);
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

/** 빈(알파 0) 픽셀의 앞 3채널을 가장 가까운 덮인 픽셀 값으로 채운다(밉맵에서 가장자리 색이 번지지 않게). 알파는 그대로. */
function dilate(data, channels, alpha, w, h) {
  const n = w * h;
  const from = new Int32Array(n).fill(-1);
  const queue = new Int32Array(n);
  let head = 0;
  let tail = 0;
  for (let i = 0; i < n; i++) {
    if (alpha[i] > 0) {
      from[i] = i;
      queue[tail++] = i;
    }
  }
  if (tail === 0) return;
  while (head < tail) {
    const i = queue[head++];
    const x = i % w;
    const y = (i - x) / w;
    for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1]) {
      if (j < 0 || from[j] >= 0) continue;
      from[j] = from[i];
      queue[tail++] = j;
    }
  }
  for (let i = 0; i < n; i++) {
    if (alpha[i] > 0) continue;
    for (let c = 0; c < 3; c++) data[i * channels + c] = data[from[i] * channels + c];
  }
}

const octDecode = (u, v) => {
  let x = u;
  let y = v;
  const z = 1 - Math.abs(u) - Math.abs(v);
  const t = Math.max(-z, 0);
  x += x >= 0 ? -t : t;
  y += y >= 0 ? -t : t;
  const l = Math.hypot(x, y, z) || 1;
  return [x / l, y / l, z / l];
};

const octEncode = (x, y, z) => {
  const l1 = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1;
  let u = x / l1;
  let v = y / l1;
  if (z < 0) {
    const ou = u;
    u = (1 - Math.abs(v)) * (ou >= 0 ? 1 : -1);
    v = (1 - Math.abs(ou)) * (v >= 0 ? 1 : -1);
  }
  return [u, v];
};

/**
 * 노멀 아틀라스 반으로 줄이기: 2×2마다 팔면체 노멀을 벡터로 풀어 덮임(색 알파) 가중 평균 → 다시 인코딩
 * (인코딩 값을 그대로 섞으면 팔면체 접힌 곳에서 엉뚱한 방향이 된다). 옷 표시(B)도 같은 가중 평균. 빈 곳은 128.
 */
function halveNormals(normal, alpha, width, height) {
  const w = width / 2;
  const h = height / 2;
  const out = Buffer.alloc(w * h * 3);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let nx = 0, ny = 0, nz = 0, mk = 0, ws = 0;
      for (let k = 0; k < 4; k++) {
        const i = (y * 2 + (k >> 1)) * width + x * 2 + (k & 1);
        const a = alpha[i] / 255 + 1e-3;
        const [px, py, pz] = octDecode((normal[i * 3] / 255) * 2 - 1, (normal[i * 3 + 1] / 255) * 2 - 1);
        nx += px * a;
        ny += py * a;
        nz += pz * a;
        mk += normal[i * 3 + 2] * a;
        ws += a;
      }
      const l = Math.hypot(nx, ny, nz) || 1;
      const [u, v] = octEncode(nx / l, ny / l, nz / l);
      const o = (y * w + x) * 3;
      out[o] = Math.round((u * 0.5 + 0.5) * 255);
      out[o + 1] = Math.round((v * 0.5 + 0.5) * 255);
      out[o + 2] = Math.round(mk / ws);
    }
  }
  return out;
}

const toLinear = (b) => {
  const c = b / 255;
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
};

/** 윗옷 밝기 중앙값(선형): 윗옷 표시 B > 0.45인 덮인 픽셀(얇은 천은 표시가 0.5 안팎). 게임에서 옷 색을 바꿀 때 무늬(주름) 밝기의 기준. */
function garmentLum(color, normal, w, h) {
  const ls = [];
  for (let i = 0; i < w * h; i++) {
    if (color[i * 4 + 3] < 200) continue;
    if (normal[i * 3 + 2] / 255 < 0.45) continue;
    ls.push(0.2126 * toLinear(color[i * 4]) + 0.7152 * toLinear(color[i * 4 + 1]) + 0.0722 * toLinear(color[i * 4 + 2]));
  }
  return ls.length > 20 ? ls.sort((a, b) => a - b)[ls.length >> 1] : 0.2;
}

/**
 * 모든 사람·자세를 재서 앉은 틀·선 틀 크기(m)를 정한다. 틀 폭·높이는 종류마다 하나(프레임 픽셀 비율에 맞춰 넓히거나 높인다),
 * 가로 가운데(cx)는 시점마다 따로(피벗 = 앉은 골반 기준 오른쪽 축 위치).
 */
async function measureRects(page) {
  const span = () => VIEWS.map(() => [Infinity, -Infinity]);
  const lim = { sit: { span: span(), top: 0 }, stand: { span: span(), top: 0 } };
  for (const p of people) {
    const m = await page.evaluate((cfg) => window.measurePerson(cfg), {
      url: `/model/${p.key}/model.glb`,
      height: p.height,
      headPitch: p.headPitch,
      poses: POSES,
      views: VIEWS,
      standForward: STAND_FORWARD,
    });
    for (const [pose, v] of Object.entries(m.poses)) {
      const k = SEATED.has(pose) ? 'sit' : 'stand';
      v.span.forEach(([lo, hi], vi) => {
        lim[k].span[vi][0] = Math.min(lim[k].span[vi][0], lo);
        lim[k].span[vi][1] = Math.max(lim[k].span[vi][1], hi);
      });
      lim[k].top = Math.max(lim[k].top, v.top);
    }
    console.log(`${p.key}: ${m.rig}, 키 ${m.rest.toFixed(2)}m`, Object.entries(m.poses).map(([k, v]) => `${k} ${v.top.toFixed(2)}`).join(' '));
  }
  const aspect = FRAME[0] / FRAME[1];
  const rect = {};
  for (const k of ['sit', 'stand']) {
    const y0 = -0.03;
    let w = Math.max(...lim[k].span.map(([lo, hi]) => hi - lo)) + 0.04;
    let y1 = lim[k].top + 0.03;
    if (w / (y1 - y0) > aspect) y1 = y0 + w / aspect;
    else w = aspect * (y1 - y0);
    const cx = lim[k].span.map(([lo, hi]) => +((lo + hi) / 2).toFixed(4));
    rect[k] = { w: +w.toFixed(4), y0, y1: +y1.toFixed(4), cx };
  }
  return rect;
}

/**
 * 노멀 아틀라스 빈 곳 채우기: 실루엣에서 reach픽셀까지만 가장 가까운 값으로 넓히고 그 너머는 중립(128)으로 둔다.
 * (끝까지 넓히면 줄무늬가 JPEG 용량을 크게 키운다. 멀리 줄어든 밉맵에서도 가장자리 몇 픽셀만 맞으면 된다.)
 */
function dilateNear(data, channels, alpha, w, h, reach) {
  const n = w * h;
  const from = new Int32Array(n).fill(-1);
  const dist = new Int32Array(n).fill(0);
  const queue = new Int32Array(n);
  let head = 0;
  let tail = 0;
  for (let i = 0; i < n; i++) {
    if (alpha[i] > 0) {
      from[i] = i;
      queue[tail++] = i;
    }
  }
  while (head < tail) {
    const i = queue[head++];
    if (dist[i] >= reach) continue;
    const x = i % w;
    const y = (i - x) / w;
    for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1]) {
      if (j < 0 || from[j] >= 0) continue;
      from[j] = from[i];
      dist[j] = dist[i] + 1;
      queue[tail++] = j;
    }
  }
  for (let i = 0; i < n; i++) {
    if (alpha[i] > 0) continue;
    for (let c = 0; c < channels; c++) data[i * channels + c] = from[i] >= 0 ? data[from[i] * channels + c] : 128;
  }
}

async function bake(page) {
  const rect = await measureRects(page);
  console.log('틀(m):', JSON.stringify(rect));
  const cols = POSES.length * VIEWS.length;
  const rows = people.length;
  const [FW, FH] = FRAME;
  const W = cols * FW;
  const H = rows * FH;
  const colorAtlas = Buffer.alloc(W * H * 4);
  const normalAtlas = Buffer.alloc(W * H * 3);
  const meta = { views: VIEWS, poses: POSES, seated: POSES.map((q) => SEATED.has(q)), frame: FRAME, cols, rows, rect, standForward: STAND_FORWARD, people: [] };
  let current = 0;
  const lums = {};
  await page.exposeFunction('saveFrame', (qi, vi, colorB64, normalB64) => {
    const color = Buffer.from(colorB64, 'base64');
    const normal = Buffer.from(normalB64, 'base64');
    const alpha = new Uint8Array(FW * FH);
    for (let i = 0; i < alpha.length; i++) alpha[i] = color[i * 4 + 3];
    if (VIEWS[vi] === 0 && POSES[qi] === 'sit') lums.top = garmentLum(color, normal, FW, FH);
    dilate(color, 4, alpha, FW, FH);
    dilateNear(normal, 3, alpha, FW, FH, 6);
    const cx = (qi * VIEWS.length + vi) * FW;
    const cy = current * FH;
    for (let y = 0; y < FH; y++) {
      color.copy(colorAtlas, ((cy + y) * W + cx) * 4, y * FW * 4, (y + 1) * FW * 4);
      normal.copy(normalAtlas, ((cy + y) * W + cx) * 3, y * FW * 3, (y + 1) * FW * 3);
    }
  });
  for (const [pi, p] of people.entries()) {
    current = pi;
    const info = await page.evaluate((cfg) => window.bakePerson(cfg), {
      url: `/model/${p.key}/model.glb`,
      height: p.height,
      headPitch: p.headPitch,
      poses: POSES,
      views: VIEWS,
      standForward: STAND_FORWARD,
      rect,
      frame: FRAME,
      ss: SS,
      topColor: p.topColor,
    });
    meta.people.push({ key: p.key, row: pi, height: +info.rest.toFixed(3), topLum: +lums.top.toFixed(4) });
    console.log(`${p.key}: ${info.seconds.toFixed(1)}초, 윗옷 색 ${info.topColor.map((c) => c.toFixed(2)).join(',')} 밝기 ${lums.top.toFixed(3)}`);
  }
  const outDir = ensureDir(join(OUT, 'crowd'));
  await sharp(colorAtlas, { raw: { width: W, height: H, channels: 4 } })
    .webp({ quality: 88, alphaQuality: 90, smartSubsample: true, effort: 6 })
    .toFile(join(outDir, 'crowd_color.webp'));
  // 노멀·옷 표시는 색보다 덜 세밀해도 되므로 반 해상도(용량 ↓). 채널끼리 섞이지 않게 색차 축소 없이.
  const atlasAlpha = new Uint8Array(W * H);
  for (let i = 0; i < atlasAlpha.length; i++) atlasAlpha[i] = colorAtlas[i * 4 + 3];
  await sharp(halveNormals(normalAtlas, atlasAlpha, W, H), { raw: { width: W / 2, height: H / 2, channels: 3 } })
    .jpeg({ quality: 90, chromaSubsampling: '4:4:4' })
    .toFile(join(outDir, 'crowd_normal.jpg'));
  writeFileSync(join(ROOT, 'src', 'data', 'crowdMeta.json'), JSON.stringify(meta, null, 2) + '\n');
  const dir = ensureDir(join(CACHE, 'crowd-preview'));
  await sharp(colorAtlas, { raw: { width: W, height: H, channels: 4 } }).png().toFile(join(dir, 'atlas_color.png'));
  await sharp(normalAtlas, { raw: { width: W, height: H, channels: 3 } }).png().toFile(join(dir, 'atlas_normal.png'));
  for (const f of ['crowd_color.webp', 'crowd_normal.jpg']) console.log(f, (statSync(join(outDir, f)).size / 1e6).toFixed(2), 'MB');
}

for (const p of people) await fetchPerson(p);

const server = await serve();
const port = server.address().port;
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
try {
  const page = await browser.newPage();
  page.on('console', (m) => console.log(`  [page] ${m.text()}`));
  page.on('pageerror', (e) => console.log(`  [page error] ${e.message}`));
  await page.goto(`http://127.0.0.1:${port}/`);
  await page.waitForFunction(() => window.bakeReady === true);
  if (inspect) {
    for (const p of people) {
      const info = await page.evaluate((url) => window.inspectRig(url), `/model/${p.key}/model.glb`);
      console.log(`## ${p.key} (${info.kind})\n  ${info.bones.join('\n  ')}`);
    }
  } else if (!preview) {
    await bake(page);
  } else {
    const dir = ensureDir(join(CACHE, 'crowd-preview'));
    for (const p of people) {
      const r = await page.evaluate((cfg) => window.previewPoses(cfg), {
        url: `/model/${p.key}/model.glb`,
        height: p.height,
        headPitch: p.headPitch,
        poses: POSES,
        views: [0, 35, 70, -70],
        cell: 220,
      });
      writeFileSync(join(dir, `${p.key}.png`), Buffer.from(r.png, 'base64'));
      console.log(p.key, r.rig, `rest ${r.rest.toFixed(2)}m`, r.out.map((o) => `${o.pose} ${o.height.toFixed(2)}m`).join(', '));
    }
  }
} finally {
  await browser.close();
  server.close();
}
