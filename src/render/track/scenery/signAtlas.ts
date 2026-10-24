import { CanvasTexture, LinearMipmapLinearFilter, SRGBColorSpace, type Texture } from 'three';

/**
 * 상가 간판 아틀라스(가상의 가게 이름, 실제 상표 아님).
 * 캔버스 1024×1024: 위 절반 = 간판 그림(4열 × 8행, 칸 256×64), 아래 절반 = 같은 자리의 밤 발광 마스크.
 * cat: 실내 분위기 0 음식점·카페(따뜻한 빛), 1 상점(진열 선반), 2 부티크·전시(밝고 듬성), 3 은행·병원·사무(차가운 빛).
 */
interface SignDef {
  text: string;
  font: string;
  bg: string;
  fg: string;
  /** box = 통 간판(판 전체가 은은히 빛남), letters = 채널 글자(글자만 빛남), painted = 칠한 간판(안 빛남), neon = 네온 글자. */
  style: 'box' | 'letters' | 'painted' | 'neon';
  cat: 0 | 1 | 2 | 3;
  accent?: string;
  cross?: boolean;
}

const SERIF = 'Georgia, "Times New Roman", serif';
const SANS = '"Helvetica Neue", Helvetica, Arial, sans-serif';
const WIDE = '"Arial Black", "Helvetica Neue", Arial, sans-serif';
const SCRIPT = '"Snell Roundhand", "Brush Script MT", "Segoe Script", cursive';

export const SIGNS: readonly SignDef[] = [
  { text: 'LUMEN CAFÉ', font: `italic 600 30px ${SERIF}`, bg: '#1f3b2d', fg: '#f3e6c4', style: 'letters', cat: 0 },
  { text: 'BAKERY', font: `700 34px ${SERIF}`, bg: '#efe4cc', fg: '#4a2a17', style: 'painted', cat: 0, accent: '#b8873b' },
  { text: 'PHARMACY', font: `700 30px ${SANS}`, bg: '#0f7a43', fg: '#ffffff', style: 'box', cat: 1, cross: true },
  { text: 'BOOKS & PRINTS', font: `600 26px ${SERIF}`, bg: '#14223f', fg: '#d9b45a', style: 'painted', cat: 1 },
  { text: 'Florist', font: `44px ${SCRIPT}`, bg: '#8aa38b', fg: '#ffffff', style: 'letters', cat: 2 },
  { text: 'PARKSIDE DELI', font: `800 28px ${SANS}`, bg: '#f7f4ee', fg: '#c4161c', style: 'box', cat: 0 },
  { text: 'NOODLE BAR', font: `700 32px ${SANS}`, bg: '#0c0c0e', fg: '#ff8a1f', style: 'neon', cat: 0 },
  { text: 'SUSHI', font: `600 36px ${SERIF}`, bg: '#111111', fg: '#f4f1ea', style: 'letters', cat: 0, accent: '#c8102e' },
  { text: 'PIZZERIA', font: `italic 700 34px ${SERIF}`, bg: '#f4ead2', fg: '#b3201b', style: 'painted', cat: 0, accent: '#2e7d32' },
  { text: 'BISTRO', font: `600 36px ${SERIF}`, bg: '#151515', fg: '#d7b46a', style: 'letters', cat: 0 },
  { text: 'WINE CELLAR', font: `600 30px ${SERIF}`, bg: '#4a1020', fg: '#e8c77a', style: 'painted', cat: 1 },
  { text: 'OPTICIAN', font: `300 34px ${SANS}`, bg: '#fafafa', fg: '#2b2f36', style: 'box', cat: 2 },
  { text: 'BARBER', font: `800 34px ${SERIF}`, bg: '#1b2433', fg: '#ffffff', style: 'painted', cat: 3, accent: '#c62828' },
  { text: 'BOUTIQUE', font: `200 36px ${SANS}`, bg: '#0d0d0d', fg: '#ffffff', style: 'letters', cat: 2 },
  { text: 'GREEN GROCER', font: `800 28px ${SANS}`, bg: '#2f8f3a', fg: '#ffffff', style: 'box', cat: 1 },
  { text: 'GALLERY', font: `300 36px ${SANS}`, bg: '#f2f2f0', fg: '#111111', style: 'letters', cat: 2 },
  { text: 'TAILOR', font: `600 36px ${SERIF}`, bg: '#2a2a2c', fg: '#d2b16c', style: 'painted', cat: 2 },
  { text: 'HARDWARE', font: `900 32px ${WIDE}`, bg: '#173a7a', fg: '#ffd23f', style: 'box', cat: 1 },
  { text: 'ELECTRONICS', font: `700 28px ${SANS}`, bg: '#1565c0', fg: '#ffffff', style: 'box', cat: 1 },
  { text: 'SHOES', font: `800 38px ${SANS}`, bg: '#b71c1c', fg: '#ffffff', style: 'letters', cat: 2 },
  { text: 'JEWELLERY', font: `500 32px ${SERIF}`, bg: '#0b0b0b', fg: '#e3c47d', style: 'letters', cat: 2 },
  { text: 'METRO SAVINGS', font: `700 28px ${SANS}`, bg: '#0d2550', fg: '#ffffff', style: 'box', cat: 3 },
  { text: 'DENTAL CLINIC', font: `600 28px ${SANS}`, bg: '#ffffff', fg: '#00897b', style: 'box', cat: 3 },
  { text: 'COFFEE ROASTERS', font: `700 24px ${SERIF}`, bg: '#3b2418', fg: '#f1dfc0', style: 'letters', cat: 0 },
  { text: 'BURGERS', font: `900 36px ${WIDE}`, bg: '#7f1010', fg: '#ffd54a', style: 'neon', cat: 0 },
  { text: 'RAMEN', font: `800 38px ${SANS}`, bg: '#101014', fg: '#ff3b3b', style: 'neon', cat: 0 },
  { text: 'TEA HOUSE', font: `600 32px ${SERIF}`, bg: '#ece6d6', fg: '#2f4f3a', style: 'painted', cat: 0 },
  { text: 'FITNESS', font: `900 34px ${WIDE}`, bg: '#121212', fg: '#ff6d00', style: 'box', cat: 3 },
  { text: 'PHOTO LAB', font: `700 32px ${SANS}`, bg: '#4527a0', fg: '#ffffff', style: 'box', cat: 1 },
  { text: 'TOY SHOP', font: `900 32px ${WIDE}`, bg: '#ffca28', fg: '#d81b60', style: 'box', cat: 1, accent: '#1e88e5' },
  { text: 'LAUNDRY', font: `700 34px ${SANS}`, bg: '#f5f9ff', fg: '#1e5bb8', style: 'box', cat: 3 },
  { text: 'Night Bar', font: `46px ${SCRIPT}`, bg: '#08080a', fg: '#ff4fb4', style: 'neon', cat: 0 },
];

const CW = 256;
const CH = 64;
const COLS = 4;

let atlas: Texture | undefined;

/** 간판 아틀라스 텍스처(한 번만 만든다). 브라우저가 아니면 undefined. */
export function signAtlas(): Texture | undefined {
  if (atlas || typeof document === 'undefined') return atlas;
  const c = document.createElement('canvas');
  c.width = CW * COLS;
  c.height = CH * 16;
  const g = c.getContext('2d')!;
  g.fillStyle = '#000';
  g.fillRect(0, 0, c.width, c.height);
  SIGNS.forEach((s, i) => {
    const x = (i % COLS) * CW;
    const y = Math.floor(i / COLS) * CH;
    drawSign(g, s, x, y, false);
    drawSign(g, s, x, y + CH * 8, true);
  });
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  t.minFilter = LinearMipmapLinearFilter;
  atlas = t;
  return t;
}

/** 간판 한 칸. glow = 발광 마스크(흰색 = 빛남)를 그린다. */
function drawSign(g: CanvasRenderingContext2D, s: SignDef, x: number, y: number, glow: boolean): void {
  g.save();
  g.beginPath();
  g.rect(x, y, CW, CH);
  g.clip();
  const panel = s.style === 'box' ? '#5a5a5a' : s.style === 'painted' ? '#141414' : '#000';
  g.fillStyle = glow ? panel : s.bg;
  g.fillRect(x, y, CW, CH);
  if (!glow) {
    // 판 위아래 은은한 그늘·테두리(판 두께감)
    const grad = g.createLinearGradient(0, y, 0, y + CH);
    grad.addColorStop(0, 'rgba(255,255,255,0.10)');
    grad.addColorStop(0.5, 'rgba(255,255,255,0)');
    grad.addColorStop(1, 'rgba(0,0,0,0.18)');
    g.fillStyle = grad;
    g.fillRect(x, y, CW, CH);
    if (s.style === 'painted') {
      g.strokeStyle = s.accent ?? s.fg;
      g.lineWidth = 2;
      g.strokeRect(x + 5, y + 5, CW - 10, CH - 10);
    }
    if (s.accent && s.style !== 'painted') {
      g.fillStyle = s.accent;
      g.fillRect(x, y + CH - 7, CW, 7);
    }
  }
  let left = x + CW / 2;
  if (s.cross) {
    // 약국 녹십자(일반 기호)
    const cx = x + 32;
    const cy = y + CH / 2;
    g.fillStyle = glow ? '#fff' : '#ffffff';
    g.fillRect(cx - 6, cy - 18, 12, 36);
    g.fillRect(cx - 18, cy - 6, 36, 12);
    left = x + CW / 2 + 22;
  }
  g.font = s.font;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const maxW = CW - (s.cross ? 80 : 26);
  const w = g.measureText(s.text).width;
  const k = w > maxW ? maxW / w : 1;
  g.translate(left, y + CH / 2 + 1);
  g.scale(k, 1);
  if (s.style === 'neon' && !glow) {
    g.shadowColor = s.fg;
    g.shadowBlur = 10;
  }
  const lit = s.style !== 'painted';
  g.fillStyle = glow ? (lit ? '#ffffff' : '#262626') : s.fg;
  g.fillText(s.text, 0, 0);
  if (s.style === 'neon' && !glow) {
    g.shadowBlur = 0;
    g.fillStyle = '#ffffff';
    g.globalAlpha = 0.55;
    g.fillText(s.text, 0, 0);
  }
  g.restore();
}

/** 간판 실내 분위기 표(셰이더 상수 배열용). */
export function signCategories(): number[] {
  return SIGNS.map((s) => s.cat);
}
