import { clamp } from '../../core/math';

/**
 * 자동 노출(눈 적응). 장면 밝기(측광값, log2 휘도)를 기준과 비교해 기본 노출을 스톱(EV) 단위로 올리거나 내린다.
 * - 기준 밝기(refLog2)에서는 기본 노출 그대로(시간대별 연출값 유지).
 * - 차이의 strength만큼만 메워 협곡·고가도로 밑은 조금 어둡게 남긴다(눈도 다 메우지 않는다).
 * - 보정 한계(minEv~maxEv)는 시간대별로 둔다(밤이 낮처럼 밝아지지 않게).
 * - 어두운 곳에 들어갈 때는 천천히(tauUp), 밝은 곳으로 나올 때는 빨리(tauDown) 적응 → 나오는 순간 잠깐 눈부시다.
 */
export interface AutoExposureSettings {
  /** 기준 장면의 측광값(log2 휘도). */
  refLog2: number;
  /** 0~1: 기준과의 밝기 차이를 메우는 정도. */
  strength: number;
  /** 기본 노출 대비 보정 한계(스톱). */
  minEv: number;
  maxEv: number;
  /** 시간 상수(초): 장면이 어두워져 노출을 올릴 때 / 밝아져 노출을 내릴 때. */
  tauUp: number;
  tauDown: number;
}

/** 측광값 → 목표 보정(스톱). */
export function targetEv(meteredLog2: number, s: AutoExposureSettings): number {
  return clamp(s.strength * (s.refLog2 - meteredLog2), s.minEv, s.maxEv);
}

/**
 * 목표 쪽으로 지수 접근: 남은 차이 × exp(−dt/τ).
 * 목표가 같으면 dt를 쪼개 여러 번 부른 결과와 한 번에 부른 결과가 같다(프레임률 무관), 목표를 넘지 않는다.
 */
export function adaptEv(current: number, target: number, dt: number, s: AutoExposureSettings): number {
  if (!(dt > 0)) return current;
  const tau = target > current ? s.tauUp : s.tauDown;
  if (!(tau > 0)) return target;
  return target + (current - target) * Math.exp(-dt / tau);
}

/**
 * 눈 적응 상태: 설정·기본 노출·붙잡기. update()는 GPU 패스(autoExposurePass.ts)와 같은 계산을 하는 CPU 기준 모델이다.
 */
export class AutoExposure {
  /** 현재 보정(스톱, CPU 기준 모델). */
  ev = 0;
  /** 켜 두면 노출을 바꾸지 않는다(번개처럼 짧게 번쩍이는 빛에 반응하지 않게). */
  hold = false;
  private baseExposure = 1;
  private current: AutoExposureSettings = { refLog2: 0, strength: 0, minEv: 0, maxEv: 0, tauUp: 1, tauDown: 1 };
  private snap = true;

  get base(): number {
    return this.baseExposure;
  }

  get settings(): Readonly<AutoExposureSettings> {
    return this.current;
  }

  /** 조건이 바뀔 때: 기본 노출·설정을 바꾸고, 다음 측정에서 적응 없이 바로 맞춘다. */
  configure(base: number, s: AutoExposureSettings): void {
    this.baseExposure = base;
    this.current = { ...s };
    this.ev = 0;
    this.snap = true;
  }

  /** dt초 진행. metered가 없으면(아직 측정 전) 그대로. 최종 노출 배수를 돌려준다. */
  update(dt: number, metered: number | undefined): number {
    if (metered === undefined || !Number.isFinite(metered) || this.hold) return this.exposure;
    const target = targetEv(metered, this.current);
    if (this.snap) {
      this.ev = target;
      this.snap = false;
    } else {
      this.ev = adaptEv(this.ev, target, dt, this.current);
    }
    return this.exposure;
  }

  get exposure(): number {
    return this.baseExposure * 2 ** this.ev;
  }
}

/** 측광 가중치(u, v: 0~1, v = 0이 화면 아래). 가운데 약간 아래(차·노면)를 무겁게, 위(하늘)는 가볍게. */
export function meterWeight(u: number, v: number): number {
  const du = (u - 0.5) / 0.32;
  const dv = (v - 0.42) / 0.26;
  return Math.exp(-0.5 * (du * du + dv * dv)) + 0.1;
}

/** 측광 격자(칸)와 블록 수. 격자는 GPU에서 밉맵으로 블록 평균이 되므로 블록 크기는 2의 거듭제곱이다. */
export const METER_W = 64;
export const METER_H = 32;
export const BLOCKS_X = 8;
export const BLOCKS_Y = 4;
/**
 * 블록 평균에서 벗어난 정도 d = |블록 − 평균| / (K·표준편차 + PAD)가 1 안이면 그대로, 1~2면 점점 덜, 2 밖이면 뺀다
 * (해 반사·가로등 몇 칸, 새까만 구석에 흔들리지 않되, 경계에서 값이 튀지 않게 부드럽게).
 */
export const CLIP_K = 1.5;
export const CLIP_PAD = 0.25;

/** 벗어난 정도 d(밴드 단위) → 남길 비율(1 → 0, 부드럽게). GPU 셰이더도 같은 식. */
export function clipKeep(d: number): number {
  const t = Math.min(Math.max(d - 1, 0), 1);
  return 1 - t * t * (3 - 2 * t);
}

/**
 * 측광(CPU 기준 모델 — GPU 셰이더가 같은 계산을 한다):
 * 칸마다 log2 휘도(아래 행부터)에 가운데 가중치를 곱해 8×4 블록으로 평균하고,
 * 블록들의 가중 평균에서 크게 벗어난 블록을 부드럽게 덜어 내고 다시 가중 평균한다.
 */
export function meterGrid(data: ArrayLike<number>, width: number, height: number, stride = 4): number | undefined {
  if (width === 0 || height === 0) return undefined;
  if (width % BLOCKS_X !== 0 || height % BLOCKS_Y !== 0) throw new Error(`meterGrid: ${width}×${height}은 ${BLOCKS_X}×${BLOCKS_Y} 블록으로 나누어떨어지지 않음`);
  const bw = width / BLOCKS_X;
  const bh = height / BLOCKS_Y;
  const n = BLOCKS_X * BLOCKS_Y;
  const lv = new Float64Array(n);
  const wv = new Float64Array(n);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const v = data[(y * width + x) * stride]!;
      if (!Number.isFinite(v)) continue;
      const w = meterWeight((x + 0.5) / width, (y + 0.5) / height);
      const b = Math.floor(y / bh) * BLOCKS_X + Math.floor(x / bw);
      lv[b] += w * v;
      wv[b] += w;
    }
  }
  let sw = 0;
  let sx = 0;
  let sxx = 0;
  for (let b = 0; b < n; b++) {
    if (!(wv[b]! > 0)) continue;
    const l = lv[b]! / wv[b]!;
    sw += wv[b]!;
    sx += wv[b]! * l;
    sxx += wv[b]! * l * l;
  }
  if (!(sw > 0)) return undefined;
  const mean = sx / sw;
  const band = CLIP_K * Math.sqrt(Math.max(sxx / sw - mean * mean, 0)) + CLIP_PAD;
  let kw = 0;
  let kx = 0;
  for (let b = 0; b < n; b++) {
    if (!(wv[b]! > 0)) continue;
    const l = lv[b]! / wv[b]!;
    const k = wv[b]! * clipKeep(Math.abs(l - mean) / band);
    kw += k;
    kx += k * l;
  }
  return kw > 1e-9 ? kx / kw : mean;
}
