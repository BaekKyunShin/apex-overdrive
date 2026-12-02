// 링크 미리보기(OG) 이미지: 게임 장면 한 프레임(해안 코스 노을, 빨간 아벤타도르 SVJ가 바다 옆 직선을 달린다) 위에
// 가로 로고 + 한 줄을 얹어 public/og-image.jpg(1200×630)를 만든다. 사용자가 시안 3개 중 고른 A「시네마」(2026-12-02).
// 실행: 배포 빌드를 띄운 뒤(npx vite build && npx vite preview --port 4181 --strictPort)
//   node scripts/assets/og.mjs [--url http://localhost:4181] [--frame 3840] [--from-cache]
// 장면은 shots.mjs와 같은 고정 시계(frameClock.mjs)라 같은 빌드면 같은 프레임이 나온다. 트랙·AI·물리가 바뀌면 바다 구간을 지나는
// 프레임 번호가 달라질 수 있다 → --frame을 바꿔 가며 .assets-cache/og/scene-f<번호>.png를 보고 고른다.
// --from-cache: 찍어 둔 장면으로 글자만 다시 얹는다(서버 불필요). 이미지를 바꾸면 카카오톡은 옛 미리보기를 오래 보여 준다 —
// 파일 이름을 바꾸거나(index.html의 og:image도) 카카오 개발자 사이트의 「공유 디버거」에서 캐시를 지운다.
// 자체 제작물(게임 화면)이라 credits.json 항목은 없다(차·하늘 출처는 이미 있다).
import { chromium } from '@playwright/test';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import sharp from 'sharp';
import { LOGO_COLORS, horizontalSvg } from '../../src/core/brand/logo.ts';
import { clockScript } from '../perf/frameClock.mjs';
import { CACHE, ROOT, ensureDir } from './lib.mjs';

const argv = process.argv.slice(2);
const arg = (name, fallback) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? argv[i + 1] : fallback;
};
const url = arg('url', 'http://localhost:4181');
const frame = Number(arg('frame', '3840'));
const W = 1200;
const H = 630;
/** 한 줄 문구(카드 아래 설명은 index.html의 og:description). */
const TAG = '브라우저에서 바로 달리는 실사 3D 레이싱';
const SCENE = 'track=coast&tod=sunset&weather=clear&cine=1&quality=high&drs=0&autopilot=1&ai=7&laps=3&seed=7&perfcheck=0&car=lamborghini-aventador-svj';

const dir = ensureDir(join(CACHE, 'og'));
const sceneFile = join(dir, `scene-f${frame}.png`);
const gpuArgs = process.platform === 'darwin' ? ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] : [];
const browser = await chromium.launch({ args: gpuArgs });

if (!argv.includes('--from-cache') || !existsSync(sceneFile)) {
  // 장면 찍기: OG 비율(1200×630) 창을 2배 밀도로, 에셋을 다 받은 뒤 고정 시계로 frame번째 프레임까지 돌린다(HUD는 캔버스 밖이라 안 찍힌다).
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 2 });
  await page.addInitScript(clockScript);
  let inflight = 0;
  let lastNet = Date.now();
  page.on('request', () => {
    inflight++;
    lastNet = Date.now();
  });
  const settle = () => {
    inflight = Math.max(0, inflight - 1);
    lastNet = Date.now();
  };
  page.on('requestfinished', settle);
  page.on('requestfailed', settle);
  await page.goto(`${url}/?${SCENE}`);
  await page.waitForFunction(() => document.documentElement.dataset.ready === '1', undefined, { timeout: 60_000 });
  const t0 = Date.now();
  while (Date.now() - t0 < 90_000) {
    await page.waitForTimeout(500);
    if (inflight === 0 && Date.now() - lastNet > 4000) break;
  }
  await page.waitForTimeout(3000);
  await page.evaluate(() => window.__shots.reseed(12345));
  const dataUrl = await page.evaluate((n) => window.__shots.run(n), frame);
  writeFileSync(sceneFile, Buffer.from(dataUrl.split(',')[1], 'base64'));
  console.log('찍음', sceneFile);
  await page.close();
}

// 글자 얹기: 게임과 같은 글꼴(Wanted Sans)·로고 모듈. 파일로 띄우므로 글꼴은 data URL로 넣는다.
const b64 = (p) => readFileSync(p).toString('base64');
const wanted = join(ROOT, 'node_modules/wanted-sans/fonts/webfonts/variable/complete/woff2/WantedSansVariable.woff2');
const html = `<!doctype html><meta charset="utf-8"><style>
@font-face{font-family:'Wanted Sans';src:url(data:font/woff2;base64,${b64(wanted)}) format('woff2');font-weight:100 900}
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:${W}px;height:${H}px;overflow:hidden;background:#0b0d11;color:#f4f5f1;font-family:'Wanted Sans',sans-serif;-webkit-font-smoothing:antialiased}
.bg{position:absolute;inset:0;background:url(data:image/png;base64,${b64(sceneFile)}) center/cover}
.shade{position:absolute;inset:0;background:linear-gradient(180deg,rgba(11,13,17,0) 52%,rgba(11,13,17,.5) 74%,rgba(11,13,17,.9) 100%)}
.logo{position:absolute;left:68px;bottom:100px;width:500px}
.logo svg{display:block;width:100%;height:auto}
.tag{position:absolute;left:70px;bottom:52px;font-weight:500;font-size:25px;letter-spacing:-.01em;color:rgba(244,245,241,.86)}
</style><div class="bg"></div><div class="shade"></div><div class="logo">${horizontalSvg({ ...LOGO_COLORS.dark, id: 'og-x' })}</div><div class="tag">${TAG}</div>`;
const htmlFile = join(dir, 'og.html');
writeFileSync(htmlFile, html);
const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 2 });
await page.goto(pathToFileURL(htmlFile).href);
await page.evaluate(() => document.fonts.ready);
const png = await page.screenshot({ type: 'png' });
await browser.close();
const out = join(ROOT, 'public', 'og-image.jpg');
await sharp(png).resize(W, H, { kernel: 'lanczos3' }).jpeg({ quality: 88, mozjpeg: true }).toFile(out);
console.log('만듦', out);
