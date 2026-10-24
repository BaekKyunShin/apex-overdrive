import { CanvasTexture, SRGBColorSpace } from 'three';

/** 아틀라스 uv 사각형 [u0, v0, u1, v1](v0 = 아래). */
export type UvRect = readonly [number, number, number, number];

const W = 2048;
const H = 1280;

/** 아틀라스 칸(픽셀: x, y, 폭, 높이). */
const REGIONS = {
  banner: [0, 0, 1024, 128],
  screen: [0, 136, 1024, 576],
  lights: [0, 720, 504, 128],
  timing: [0, 856, 504, 160],
  raceControl: [512, 720, 512, 72],
  standName: [512, 800, 512, 72],
  ribbon: [512, 880, 512, 64],
  paddock: [512, 952, 512, 64],
  garage: [1032, 860, 500, 156],
  garageLit: [1540, 860, 500, 156],
  lounge: [0, 1024, 512, 256],
  loungeBlinds: [512, 1024, 512, 256],
  loungeBar: [1024, 1024, 512, 256],
} as const satisfies Record<string, readonly [number, number, number, number]>;

export type SignName = keyof typeof REGIONS;

/** 방호벽 광고(trackMaterials)와 같은 가상 후원사. */
const SPONSORS: { text: string; bg: string; fg: string; accent?: string }[] = [
  { text: 'APEX', bg: '#e10b1f', fg: '#ffffff' },
  { text: 'NEON CORE', bg: '#0b0d12', fg: '#34e0ff' },
  { text: 'VOLTA', bg: '#f5f5f2', fg: '#101318', accent: '#ffc542' },
  { text: 'HELIX TYRES', bg: '#ffc800', fg: '#111111' },
  { text: 'KAIROS', bg: '#1a2a6c', fg: '#ffffff' },
  { text: 'ORBITAL', bg: '#111418', fg: '#ff2a3c' },
  { text: 'TURBO-X', bg: '#2fe07a', fg: '#0b0d12' },
  { text: 'SKYWAY', bg: '#ffffff', fg: '#1d4ed8' },
];

/** 가상 팀(피트 차고 간판). */
export const TEAMS: { name: string; code: string; color: string; fg: string }[] = [
  { name: 'VELOCE RACING', code: 'VEL', color: '#c8102e', fg: '#ffffff' },
  { name: 'NORDIK MOTORSPORT', code: 'NOR', color: '#0b3d91', fg: '#ffffff' },
  { name: 'AURORA GP', code: 'AUR', color: '#00a19c', fg: '#ffffff' },
  { name: 'IRONCLAD', code: 'IRN', color: '#2b2d31', fg: '#ff8a00' },
  { name: 'SOLARIS', code: 'SOL', color: '#ffcc00', fg: '#141414' },
  { name: 'KESTREL', code: 'KES', color: '#1f7a3a', fg: '#ffffff' },
  { name: 'MERIDIAN', code: 'MER', color: '#5b2a86', fg: '#ffffff' },
  { name: 'TITAN WORKS', code: 'TIT', color: '#c9ced6', fg: '#101318' },
  { name: 'ZEPHYR', code: 'ZEP', color: '#2aa8e0', fg: '#ffffff' },
  { name: 'OBSIDIAN', code: 'OBS', color: '#0d0d0f', fg: '#d4af37' },
];

function sponsorRect(i: number): readonly [number, number, number, number] {
  return [1032 + (i % 2) * 508, 4 + Math.floor(i / 2) * 128, 500, 120];
}

function teamRect(i: number): readonly [number, number, number, number] {
  return [1032 + (i % 2) * 508, 520 + Math.floor(i / 2) * 68, 500, 60];
}

/** 픽셀 사각형 → uv(가장자리 2px 안쪽: 밉맵 번짐 방지). CanvasTexture는 flipY라 캔버스 위쪽이 v = 1. */
function toUv([x, y, w, h]: readonly [number, number, number, number]): UvRect {
  return [(x + 2) / W, 1 - (y + h - 2) / H, (x + w - 2) / W, 1 - (y + 2) / H];
}

export function signUv(name: SignName): UvRect {
  return toUv(REGIONS[name]);
}

export function sponsorUv(i: number): UvRect {
  return toUv(sponsorRect(((i % SPONSORS.length) + SPONSORS.length) % SPONSORS.length));
}

export function teamUv(i: number): UvRect {
  return toUv(teamRect(((i % TEAMS.length) + TEAMS.length) % TEAMS.length));
}


const FONT = '"Saira Variable", "Arial Black", sans-serif';

/** 칸 폭에 맞춰 글자 크기를 줄여 쓴다. */
function fitText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, maxW: number, size: number, weight = 800, italic = true): void {
  let s = size;
  ctx.font = `${italic ? 'italic ' : ''}${weight} ${s}px ${FONT}`;
  while (ctx.measureText(text).width > maxW && s > 8) {
    s -= 2;
    ctx.font = `${italic ? 'italic ' : ''}${weight} ${s}px ${FONT}`;
  }
  ctx.fillText(text, x, y);
}

function drawBanner(ctx: CanvasRenderingContext2D): void {
  const [x, y, w, h] = REGIONS.banner;
  const g = ctx.createLinearGradient(x, 0, x + w, 0);
  g.addColorStop(0, '#05070b');
  g.addColorStop(0.5, '#10141c');
  g.addColorStop(1, '#05070b');
  ctx.fillStyle = g;
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = '#ff2a3c';
  ctx.fillRect(x, y + 108, w, 6);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffffff';
  fitText(ctx, 'APEX OVERDRIVE', x + w / 2, y + 58, w - 60, 74);
}

/** 대형 화면: 중계 화면(순위표 + 서킷 지도 + LIVE). */
function drawScreen(ctx: CanvasRenderingContext2D, map: readonly (readonly [number, number])[]): void {
  const [x, y, w, h] = REGIONS.screen;
  const bg = ctx.createLinearGradient(x, y, x + w, y + h);
  bg.addColorStop(0, '#071229');
  bg.addColorStop(0.55, '#0d2350');
  bg.addColorStop(1, '#050a18');
  ctx.fillStyle = bg;
  ctx.fillRect(x, y, w, h);
  ctx.save();
  ctx.globalAlpha = 0.08;
  ctx.strokeStyle = '#7fb4ff';
  ctx.lineWidth = 10;
  for (let k = -h; k < w; k += 46) {
    ctx.beginPath();
    ctx.moveTo(x + k, y + h);
    ctx.lineTo(x + k + h, y);
    ctx.stroke();
  }
  ctx.restore();
  // 머리띠
  ctx.fillStyle = '#e10b1f';
  ctx.fillRect(x, y, w, 64);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffffff';
  fitText(ctx, 'NEO CITY GRAND PRIX', x + 28, y + 33, 600, 44);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(x + w - 150, y + 14, 122, 36);
  ctx.fillStyle = '#e10b1f';
  ctx.textAlign = 'center';
  fitText(ctx, 'LIVE', x + w - 89, y + 33, 110, 30);
  // 순위표
  const top = y + 88;
  for (let k = 0; k < 10; k++) {
    const ry = top + k * 47;
    ctx.fillStyle = k % 2 ? 'rgba(255,255,255,0.06)' : 'rgba(255,255,255,0.12)';
    ctx.fillRect(x + 24, ry, 420, 42);
    ctx.fillStyle = TEAMS[k]!.color;
    ctx.fillRect(x + 80, ry + 6, 8, 30);
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    fitText(ctx, String(k + 1), x + 52, ry + 22, 40, 30, 700, false);
    ctx.textAlign = 'left';
    fitText(ctx, TEAMS[k]!.code, x + 104, ry + 22, 120, 30);
    ctx.textAlign = 'right';
    ctx.fillStyle = k === 0 ? '#ffd23f' : '#cfe0ff';
    fitText(ctx, k === 0 ? 'LEADER' : `+${(k * 1.873 + (k % 3) * 0.41).toFixed(3)}`, x + 430, ry + 22, 190, 26, 700, false);
  }
  // 서킷 지도
  if (map.length > 2) {
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const [px, pz] of map) {
      minX = Math.min(minX, px);
      maxX = Math.max(maxX, px);
      minZ = Math.min(minZ, pz);
      maxZ = Math.max(maxZ, pz);
    }
    const bx = x + 500;
    const by = y + 100;
    const bw = 480;
    const bh = 420;
    const s = Math.min(bw / (maxX - minX), bh / (maxZ - minZ));
    const ox = bx + (bw - (maxX - minX) * s) / 2;
    const oy = by + (bh - (maxZ - minZ) * s) / 2;
    // 북쪽(+z)이 위, 동쪽(+x)이 오른쪽.
    const P = (px: number, pz: number): [number, number] => [ox + (px - minX) * s, oy + (maxZ - pz) * s];
    ctx.lineJoin = 'round';
    for (const [lw, col] of [
      [22, 'rgba(52,224,255,0.18)'],
      [10, '#ffffff'],
    ] as const) {
      ctx.strokeStyle = col;
      ctx.lineWidth = lw;
      ctx.beginPath();
      map.forEach(([px, pz], k) => {
        const [qx, qy] = P(px, pz);
        if (k === 0) ctx.moveTo(qx, qy);
        else ctx.lineTo(qx, qy);
      });
      ctx.closePath();
      ctx.stroke();
    }
    const [sx, sy] = P(map[0]![0], map[0]![1]);
    ctx.fillStyle = '#e10b1f';
    ctx.beginPath();
    ctx.arc(sx, sy, 14, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'right';
  fitText(ctx, 'LAP 1 / 3', x + w - 30, y + h - 34, 260, 40);
}

function drawLights(ctx: CanvasRenderingContext2D): void {
  const [x, y, w, h] = REGIONS.lights;
  ctx.fillStyle = '#0b0c0e';
  ctx.fillRect(x, y, w, h);
  for (let c = 0; c < 5; c++) {
    const cx = x + 52 + c * 100;
    ctx.fillStyle = '#16181c';
    ctx.fillRect(cx - 44, y + 8, 88, h - 16);
    for (let r = 0; r < 2; r++) {
      const g = ctx.createRadialGradient(cx - 8, y + 38 + r * 52 - 8, 2, cx, y + 38 + r * 52, 22);
      g.addColorStop(0, '#6a1214');
      g.addColorStop(1, '#2a0607');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, y + 38 + r * 52, 21, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawTiming(ctx: CanvasRenderingContext2D): void {
  const [x, y, w, h] = REGIONS.timing;
  ctx.fillStyle = '#040506';
  ctx.fillRect(x, y, w, h);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffb000';
  fitText(ctx, 'FASTEST LAP', x + 22, y + 34, w - 44, 34, 700, false);
  ctx.fillStyle = '#ffffff';
  fitText(ctx, '1:28.416', x + 22, y + 100, 300, 72, 800, false);
  ctx.fillStyle = '#34e0ff';
  ctx.textAlign = 'right';
  fitText(ctx, 'VEL', x + w - 22, y + 100, 140, 56);
}

function drawPlate(ctx: CanvasRenderingContext2D, r: readonly [number, number, number, number], text: string, bg: string, fg: string, stripe?: string): void {
  const [x, y, w, h] = r;
  ctx.fillStyle = bg;
  ctx.fillRect(x, y, w, h);
  if (stripe) {
    ctx.fillStyle = stripe;
    ctx.fillRect(x, y + h - Math.max(6, h * 0.12), w, Math.max(6, h * 0.12));
  }
  ctx.fillStyle = fg;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  fitText(ctx, text, x + w / 2, y + h * 0.47, w - 36, h * 0.62);
}

/** 차고 안쪽 벽(팀 색 띠 + 공구 선반 느낌의 어두운 칸). lit: 문 열린 차고(밝은 조명). */
function drawGarage(ctx: CanvasRenderingContext2D, r: readonly [number, number, number, number], lit: boolean): void {
  const [x, y, w, h] = r;
  ctx.fillStyle = lit ? '#d9dde2' : '#30343a';
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = lit ? '#1b1e23' : '#15171a';
  ctx.fillRect(x, y + h * 0.18, w, h * 0.34);
  for (let k = 0; k < 6; k++) {
    ctx.fillStyle = lit ? `hsl(${(k * 47) % 360} 10% ${30 + (k % 3) * 8}%)` : '#24272c';
    ctx.fillRect(x + 12 + k * (w / 6), y + h * 0.58, w / 6 - 18, h * 0.3);
  }
  ctx.fillStyle = lit ? '#e10b1f' : '#5a1a20';
  ctx.fillRect(x, y + h * 0.1, w, h * 0.05);
}

/**
 * 유리 너머 실내(라운지·관제실): 천장 조명 줄, 안쪽 벽, 사람 실루엣, 탁자. 한 칸 = 유리 7.2m × 3.75m.
 * kind 0 라운지, 1 블라인드 반쯤 내림, 2 바(카운터·화면).
 */
function drawInterior(ctx: CanvasRenderingContext2D, r: readonly [number, number, number, number], kind: number): void {
  const [x, y, w, h] = r;
  const wall = ctx.createLinearGradient(x, y, x, y + h);
  wall.addColorStop(0, '#2a2622');
  wall.addColorStop(0.25, '#6b6157');
  wall.addColorStop(0.8, '#4a433c');
  wall.addColorStop(1, '#1e1b18');
  ctx.fillStyle = wall;
  ctx.fillRect(x, y, w, h);
  // 천장: 어두운 띠 + 따뜻한 매입등
  ctx.fillStyle = '#16140f';
  ctx.fillRect(x, y, w, h * 0.16);
  for (let k = 0; k < 8; k++) {
    const g = ctx.createRadialGradient(x + 32 + k * 64, y + h * 0.13, 1, x + 32 + k * 64, y + h * 0.12, 11);
    g.addColorStop(0, '#fff3d6');
    g.addColorStop(0.4, '#ffcf8a');
    g.addColorStop(1, 'rgba(255,190,110,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x + 20 + k * 64, y + h * 0.05, 24, h * 0.14);
  }
  // 안쪽 벽 장식: 팀 색 띠·화면
  ctx.fillStyle = kind === 2 ? '#0e2a4a' : '#3a2f28';
  ctx.fillRect(x + w * 0.58, y + h * 0.3, w * 0.3, h * 0.24);
  if (kind === 2) {
    ctx.fillStyle = '#3d7bd6';
    ctx.fillRect(x + w * 0.6, y + h * 0.32, w * 0.26, h * 0.2);
    ctx.fillStyle = '#2b2520';
    ctx.fillRect(x, y + h * 0.66, w, h * 0.16);
  }
  // 사람 실루엣(서 있거나 앉음)
  const tones = ['#1c1d21', '#2e3440', '#5d6470', '#7a3a34', '#2c4a6e', '#d8d5cf', '#3b3b3b'];
  for (let k = 0; k < 7; k++) {
    const px = x + 30 + ((k * 71) % (w - 60));
    const tall = (k * 37) % 3 !== 0;
    const top = y + h * (tall ? 0.42 : 0.55);
    ctx.fillStyle = tones[k % tones.length]!;
    ctx.beginPath();
    ctx.roundRect(px - 13, top + 18, 26, y + h * 0.86 - top - 18, 9);
    ctx.fill();
    ctx.fillStyle = '#c9a283';
    ctx.beginPath();
    ctx.arc(px, top + 9, 9, 0, Math.PI * 2);
    ctx.fill();
  }
  // 탁자
  ctx.fillStyle = '#171513';
  for (let k = 0; k < 3; k++) ctx.fillRect(x + 60 + k * 160, y + h * 0.72, 70, 8);
  // 바닥
  ctx.fillStyle = '#121110';
  ctx.fillRect(x, y + h * 0.86, w, h * 0.14);
  if (kind === 1) {
    // 블라인드: 위쪽 절반을 연한 회색 살로 덮는다.
    for (let k = 0; k < 14; k++) {
      ctx.fillStyle = k % 2 ? '#b9b5ae' : '#a9a59e';
      ctx.fillRect(x, y + h * 0.16 + k * 7, w, 7);
    }
  }
}

function draw(ctx: CanvasRenderingContext2D, map: readonly (readonly [number, number])[]): void {
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = '#202227';
  ctx.fillRect(0, 0, W, H);
  drawBanner(ctx);
  drawScreen(ctx, map);
  drawLights(ctx);
  drawTiming(ctx);
  drawPlate(ctx, REGIONS.raceControl, 'RACE CONTROL', '#0d1b3d', '#ffffff', '#e10b1f');
  drawPlate(ctx, REGIONS.standName, 'MAIN GRANDSTAND', '#111418', '#ffffff', '#ffc542');
  drawPlate(ctx, REGIONS.ribbon, 'NEO CITY GRAND PRIX  •  APEX OVERDRIVE', '#05070b', '#34e0ff');
  drawPlate(ctx, REGIONS.paddock, 'PADDOCK CLUB', '#f2f2ef', '#0d1b3d', '#e10b1f');
  drawGarage(ctx, REGIONS.garage, false);
  drawGarage(ctx, REGIONS.garageLit, true);
  drawInterior(ctx, REGIONS.lounge, 0);
  drawInterior(ctx, REGIONS.loungeBlinds, 1);
  drawInterior(ctx, REGIONS.loungeBar, 2);
  SPONSORS.forEach((sp, i) => drawPlate(ctx, sponsorRect(i), sp.text, sp.bg, sp.fg, sp.accent));
  TEAMS.forEach((t, i) => drawPlate(ctx, teamRect(i), t.name, t.color, t.fg));
}

/**
 * 구조물 간판·LED 아틀라스(2048×1280 캔버스). map = 대형 화면에 그릴 서킷 지도(xz 점들).
 * 글꼴(Saira)이 늦게 오면 다시 그린다.
 */
export function createSignAtlas(map: readonly (readonly [number, number])[]): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d')!;
  draw(ctx, map);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  if (document.fonts) {
    void document.fonts
      .load(`italic 800 48px ${FONT}`)
      .then(() => {
        draw(ctx, map);
        t.needsUpdate = true;
      })
      .catch(() => undefined);
  }
  return t;
}
