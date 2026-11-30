/**
 * 바다 수면 텍스처 굽기(순수 계산) — scripts/assets/ocean.mjs가 불러 PNG로 저장한다. 게임 코드는 이 파일을 쓰지 않는다.
 * 다른 파일을 import하지 않는다(Node가 .ts를 그대로 불러오도록).
 *
 * - 법선맵: 정수 파수(타일 하나에 정수 개 파)만 쓰는 바다 스펙트럼(필립스 꼴) 합을 FFT로 계산 → 타일 경계에서 저절로 이어진다.
 *   기울기는 스펙트럼에서 바로 미분(i·k·H)해 유한 차분 오차·경계 문제 없이 얻는다.
 * - 물거품: 주기 1인 셀룰러(워리) 잡음 + 값 잡음 여러 옥타브(격자 칸 수가 정수라 이음매가 없다).
 */

/** 시드 고정 난수(mulberry32) — 같은 시드면 같은 텍스처. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 제자리 1차원 복소 FFT(길이 2의 거듭제곱). inverse면 e^{+i}이고 1/n로 나눈다. */
export function fft(re: Float64Array, im: Float64Array, inverse: boolean): void {
  const n = re.length;
  if ((n & (n - 1)) !== 0) throw new Error(`FFT 길이는 2의 거듭제곱이어야 한다: ${n}`);
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j]!, re[i]!];
      [im[i], im[j]] = [im[j]!, im[i]!];
    }
  }
  const sign = inverse ? 1 : -1;
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (sign * 2 * Math.PI) / len;
    const wr = Math.cos(ang);
    const wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1;
      let ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k;
        const b = a + len / 2;
        const tr = re[b]! * cr - im[b]! * ci;
        const ti = re[b]! * ci + im[b]! * cr;
        re[b] = re[a]! - tr;
        im[b] = im[a]! - ti;
        re[a] = re[a]! + tr;
        im[a] = im[a]! + ti;
        const nr = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = nr;
      }
    }
  }
  if (inverse) {
    for (let i = 0; i < n; i++) {
      re[i] = re[i]! / n;
      im[i] = im[i]! / n;
    }
  }
}

/** 행 우선 size×size 복소 배열의 2차원 FFT(제자리). */
export function fft2d(re: Float64Array, im: Float64Array, size: number, inverse: boolean): void {
  const r = new Float64Array(size);
  const m = new Float64Array(size);
  for (let y = 0; y < size; y++) {
    const row = y * size;
    for (let x = 0; x < size; x++) {
      r[x] = re[row + x]!;
      m[x] = im[row + x]!;
    }
    fft(r, m, inverse);
    for (let x = 0; x < size; x++) {
      re[row + x] = r[x]!;
      im[row + x] = m[x]!;
    }
  }
  for (let x = 0; x < size; x++) {
    for (let y = 0; y < size; y++) {
      r[y] = re[y * size + x]!;
      m[y] = im[y * size + x]!;
    }
    fft(r, m, inverse);
    for (let y = 0; y < size; y++) {
      re[y * size + x] = r[y]!;
      im[y * size + x] = m[y]!;
    }
  }
}

export interface NormalBakeOptions {
  /** 한 변 픽셀 수(2의 거듭제곱). */
  size: number;
  seed: number;
  /** 스펙트럼 봉우리: 타일 하나에 들어가는 가장 센 파의 개수. */
  peak: number;
  /** 이보다 많이(타일당 파 개수) 촘촘한 파는 뺀다 — 한 파장이 size/cutoff 픽셀 아래로 내려가 계단지는 것(앨리어싱)을 막는다. */
  cutoff: number;
  /** 바람 방향(+u) 강조 0~1: 방향 인자 = (1 − d) + d·cos²θ. */
  directional: number;
  /** 법선 기울기(|∇h|)의 RMS. 재질의 normalScale로 다시 키우고 줄인다. */
  slopeRms: number;
}

/**
 * 기본값: 1024² 타일에 봉우리 파 5개, 가장 짧은 파 약 11px(1024/96).
 * 봉우리부터 잘림까지 4옥타브 남짓이 기울기를 고르게 나눠 가져(필립스 꼴 k⁻⁴ 스펙트럼의 성질) 둥근 물결 위에 잔물결이 겹친다.
 * 잘림을 128(8px)로 두면 구겨진 종이처럼 거칠고, 64로 두면 너무 매끈했다 — 원근 수면 미리보기(하늘 반사 + 해 반짝임)로 비교해 96으로 정했다.
 * 바람 강조 0.85: 물결 마루가 바람에 수직으로 조금 길쭉해진다(완전 등방이면 모래처럼 보인다).
 */
export const NORMAL_BAKE_DEFAULTS: Readonly<NormalBakeOptions> = {
  size: 1024,
  seed: 7,
  peak: 5,
  cutoff: 96,
  directional: 0.85,
  slopeRms: 0.32,
};

function smoothstep(e0: number, e1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

/**
 * 정수 파수 (m, n)(타일당 파 개수, m = +u 쪽)의 높이 스펙트럼 세기.
 * 필립스 스펙트럼 exp(−1/(kL)²)/k⁴에서 봉우리가 k = peak가 되게 L = 1/(peak·√2)로 두고,
 * 바람 방향 인자와 잘림 근처를 부드럽게 줄이는 창을 곱한다. 직류(0, 0)와 잘림 밖은 0.
 */
export function oceanSpectrum(m: number, n: number, o: Readonly<NormalBakeOptions>): number {
  const k = Math.hypot(m, n);
  if (k === 0 || k > o.cutoff) return 0;
  const phillips = Math.exp((-2 * o.peak * o.peak) / (k * k)) / (k * k * k * k);
  const c = m / k;
  const dir = 1 - o.directional + o.directional * c * c;
  const taper = 1 - smoothstep(0.7 * o.cutoff, o.cutoff, k);
  return phillips * dir * taper;
}

/** 높이장의 기울기 sx = ∂h/∂u(오른쪽), sy = ∂h/∂행(아래쪽). RMS(|∇h|) = slopeRms로 맞춘다. */
export function bakeSlopes(o: Readonly<NormalBakeOptions>): { sx: Float32Array; sy: Float32Array } {
  const { size } = o;
  if (o.cutoff >= size / 2) throw new Error('cutoff는 size/2보다 작아야 한다(나이퀴스트)');
  const rand = rng(o.seed);
  const n2 = size * size;
  const xr = new Float64Array(n2);
  const xi = new Float64Array(n2);
  const yr = new Float64Array(n2);
  const yi = new Float64Array(n2);
  for (let j = 0; j < size; j++) {
    const n = j < size / 2 ? j : j - size;
    for (let i = 0; i < size; i++) {
      const m = i < size / 2 ? i : i - size;
      // 난수는 칸마다 항상 하나씩 뽑는다(스펙트럼이 0인 칸도) — 옵션을 바꿔도 같은 칸은 같은 위상을 유지.
      // 진폭은 스펙트럼 그대로, 위상만 무작위: 진폭까지 흔들면(가우스) 봉우리 근처 몇 개 파가 우연히 커져
      // 타일마다 같은 굵은 사선 줄무늬가 생기고 반복이 눈에 띈다.
      const phase = 2 * Math.PI * rand();
      const s = oceanSpectrum(m, n, o);
      if (s === 0) continue;
      const a = Math.sqrt(s);
      const hr = a * Math.cos(phase);
      const hi = a * Math.sin(phase);
      // i·(2π m)·H, i·(2π n)·H
      const km = 2 * Math.PI * m;
      const kn = 2 * Math.PI * n;
      const idx = j * size + i;
      xr[idx] = -km * hi;
      xi[idx] = km * hr;
      yr[idx] = -kn * hi;
      yi[idx] = kn * hr;
    }
  }
  fft2d(xr, xi, size, true);
  fft2d(yr, yi, size, true);
  let sum = 0;
  for (let i = 0; i < n2; i++) sum += xr[i]! * xr[i]! + yr[i]! * yr[i]!;
  const gain = o.slopeRms / Math.sqrt(sum / n2);
  const sx = new Float32Array(n2);
  const sy = new Float32Array(n2);
  for (let i = 0; i < n2; i++) {
    sx[i] = xr[i]! * gain;
    sy[i] = yr[i]! * gain;
  }
  return { sx, sy };
}

/**
 * 탄젠트 공간 법선맵(RGB 8비트, 행 우선·위 행부터). RGB = n·0.5 + 0.5, +Z가 수면 위.
 * OpenGL 방식(+Y = 이미지 위쪽, three normalMap 기본): n ∝ (−∂h/∂u, −∂h/∂v, 1), v는 위쪽이라 −∂h/∂v = +sy.
 */
export function bakeNormalMap(o: Readonly<NormalBakeOptions>): Uint8Array {
  const { sx, sy } = bakeSlopes(o);
  const out = new Uint8Array(sx.length * 3);
  for (let i = 0; i < sx.length; i++) {
    const x = -sx[i]!;
    const y = sy[i]!;
    const l = Math.hypot(x, y, 1);
    out[i * 3] = Math.round((x / l) * 127.5 + 127.5);
    out[i * 3 + 1] = Math.round((y / l) * 127.5 + 127.5);
    out[i * 3 + 2] = Math.round((1 / l) * 127.5 + 127.5);
  }
  return out;
}

// ── 물거품 ─────────────────────────────────────────────

/** 정수 격자 칸 (i, j)의 0~1 해시. */
function hash2(i: number, j: number, seed: number): number {
  let h = Math.imul(i, 0x27d4eb2d) ^ Math.imul(j, 0x165667b1) ^ Math.imul(seed + 0x9e3779b9, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

function wrap(i: number, n: number): number {
  return ((i % n) + n) % n;
}

/** 주기 1인 값 잡음(격자 freq칸, 5차 보간) 0~1. */
function valueNoise(u: number, v: number, freq: number, seed: number): number {
  const x = u * freq;
  const y = v * freq;
  const i = Math.floor(x);
  const j = Math.floor(y);
  const fx = x - i;
  const fy = y - j;
  const sx = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  const sy = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const i0 = wrap(i, freq);
  const i1 = wrap(i + 1, freq);
  const j0 = wrap(j, freq);
  const j1 = wrap(j + 1, freq);
  const a = hash2(i0, j0, seed);
  const b = hash2(i1, j0, seed);
  const c = hash2(i0, j1, seed);
  const d = hash2(i1, j1, seed);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

/** 주기 1 프랙탈 값 잡음(옥타브마다 칸 수 2배) 0~1. */
function fbm(u: number, v: number, freq: number, octaves: number, seed: number): number {
  let sum = 0;
  let norm = 0;
  let w = 1;
  for (let o = 0; o < octaves; o++) {
    // 옥타브마다 격자를 엇갈리게 민다(모든 옥타브의 격자선이 겹쳐 가로세로 줄이 보이는 것 방지). 주기 1은 그대로.
    const s = seed + o * 131;
    sum += valueNoise(u + hash2(o, 1, s), v + hash2(o, 2, s), freq << o, s) * w;
    norm += w;
    w *= 0.5;
  }
  return sum / norm;
}

/** 주기 1 워리 잡음(가로 fu칸 × 세로 fv칸): 가장 가까운·두 번째 특징점까지 거리(세로 칸 단위). fu < fv면 셀이 가로(+u, 바람)로 길다. */
function worley(u: number, v: number, fu: number, fv: number, seed: number): [number, number] {
  const x = u * fu;
  const y = v * fv;
  const ci = Math.floor(x);
  const cj = Math.floor(y);
  const sx = fu / fv;
  let f1 = Infinity;
  let f2 = Infinity;
  for (let dj = -1; dj <= 1; dj++) {
    for (let di = -1; di <= 1; di++) {
      const i = ci + di;
      const j = cj + dj;
      const wi = wrap(i, fu);
      const wj = wrap(j, fv);
      const px = i + 0.1 + 0.8 * hash2(wi, wj, seed);
      const py = j + 0.1 + 0.8 * hash2(wi, wj, seed + 7919);
      const d = Math.hypot((px - x) / sx, py - y);
      if (d < f1) {
        f2 = f1;
        f1 = d;
      } else if (d < f2) f2 = d;
    }
  }
  return [f1, f2];
}

/**
 * 물거품 두께(0~1, 1 = 짙은 거품) — u·v 모두 주기 1.
 * 실제 바다 거품은 부서진 물마루가 남긴 "레이스" 무늬다: 짙은 거품 덩이가 굵기가 들쭉날쭉한 줄기로 이어지고,
 * 그 사이에 크기가 제각각인 검은 구멍이 뚫리며, 바람 쪽으로 길게 끌린다. 덮이는 곳과 빈 곳도 크게 갈린다.
 * 재질에서는 문턱(거품 양에 따라 내림)으로 잘라 쓴다 — 밝을수록 먼저 나타나는 부분.
 */
export function foamAt(u: number, v: number, seed: number): number {
  // 셀이 다각형으로 보이지 않게 크게 한 번, 셀 경계가 곧은 선으로 보이지 않게 잘게 한 번 휘게 한다
  // (주기 1 잡음이라 이음매를 깨지 않는다).
  const cu = u + 0.09 * (fbm(u, v, 3, 4, seed + 11) - 0.5);
  const cv = v + 0.09 * (fbm(u, v, 3, 4, seed + 23) - 0.5);
  const wu = cu + 0.03 * (fbm(u, v, 12, 2, seed + 51) - 0.5);
  const wv = cv + 0.03 * (fbm(u, v, 12, 2, seed + 53) - 0.5);
  // 덮임: 거품 띠가 지나간 곳과 빈 물을 크게 나눈다.
  const cover = smoothstep(0.32, 0.68, fbm(cu, cv, 4, 5, seed + 5));
  // 굵은 줄기: 바람 쪽으로 긴 셀의 경계. 굵기는 잡음으로 바꾸고, 빈 물에서는 끊어진 가닥으로만 남긴다.
  const [a1, a2] = worley(wu, wv, 4, 7, seed);
  const width = 0.04 + 0.3 * fbm(u, v, 5, 3, seed + 31) ** 2;
  const breakup = smoothstep(0.4, 0.62, fbm(wu, wv, 10, 3, seed + 61));
  const strand = (1 - smoothstep(0, width, a2 - a1)) * (breakup + (1 - breakup) * cover);
  // 가는 레이스와 구멍: 작은 셀 경계는 차 있고 셀 가운데는 빈다. 구멍 크기는 잡음으로 들쭉날쭉.
  const [b1, b2] = worley(wu, wv, 11, 18, seed + 1);
  const lace = 1 - smoothstep(0, 0.06 + 0.24 * cover, b2 - b1);
  const holeSize = 0.15 + 0.5 * fbm(u, v, 7, 2, seed + 41);
  const filled = smoothstep(holeSize, holeSize + 0.25, b1);
  const grain = fbm(u, v, 64, 2, seed + 9);
  // 빈 물에도 옅은 묵은 거품(낮은 값)을 남겨 문턱을 내리면(거품 많은 날) 덮임이 넓어지게 한다.
  const body = (0.3 + 0.7 * cover) * (0.55 * filled * cover + 0.45 * lace);
  const f = Math.max(body, strand * (0.15 + 0.85 * cover)) * (0.65 + 0.7 * grain);
  return Math.min(1, Math.max(0, f));
}

/** 회색조 물거품(한 채널 8비트, 행 우선). */
export function bakeFoam(size: number, seed: number): Uint8Array {
  const out = new Uint8Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) out[y * size + x] = Math.round(foamAt(x / size, y / size, seed) * 255);
  }
  return out;
}

// ── 검사 ─────────────────────────────────────────────

/**
 * 이음매 지표: 타일 경계를 넘는 열(오른쪽 끝 → 왼쪽 끝)의 이웃 차이 평균 ÷ 안쪽 열들 가운데 가장 큰 이웃 차이 평균.
 * 행(아래 끝 → 위 끝)도 같이 재서 큰 값. 이음매가 없으면 경계 열은 안쪽 열 하나와 다를 게 없어 1 이하,
 * 경계에서 값이 튀면 1보다 훨씬 크다.
 */
export function seamRatio(data: ArrayLike<number>, size: number, channels: number, channel: number): number {
  const at = (x: number, y: number) => data[(y * size + x) * channels + channel]!;
  const colDiff = (x0: number, x1: number) => {
    let s = 0;
    for (let y = 0; y < size; y++) s += Math.abs(at(x1, y) - at(x0, y));
    return s / size;
  };
  const rowDiff = (y0: number, y1: number) => {
    let s = 0;
    for (let x = 0; x < size; x++) s += Math.abs(at(x, y1) - at(x, y0));
    return s / size;
  };
  let maxCol = 0;
  let maxRow = 0;
  for (let i = 0; i < size - 1; i++) {
    maxCol = Math.max(maxCol, colDiff(i, i + 1));
    maxRow = Math.max(maxRow, rowDiff(i, i + 1));
  }
  const ratio = (edge: number, inside: number) => (inside === 0 ? (edge === 0 ? 1 : Infinity) : edge / inside);
  return Math.max(ratio(colDiff(size - 1, 0), maxCol), ratio(rowDiff(size - 1, 0), maxRow));
}
