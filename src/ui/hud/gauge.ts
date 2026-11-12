import { DEG, clamp } from '../../core/math';

/** 계기판 눈금은 12시 방향 기준 시계 방향 각도(도). 240° 아크가 아래쪽이 열리도록 놓인다. */
export const DIAL_START_DEG = -120;
export const DIAL_SWEEP_DEG = 240;

/** 시프트 램프가 켜지기 시작·전부 켜지는 지점(공회전→레드라인 구간 비율). */
const SHIFT_START = 0.8;
const SHIFT_FULL = 0.97;

export interface TachScale {
  idle: number;
  redline: number;
  /** 다이얼 끝 rpm: 레드라인보다 500 이상 높은 첫 1000 단위. */
  max: number;
}

export function tachScale(idleRpm: number, redlineRpm: number): TachScale {
  return { idle: idleRpm, redline: redlineRpm, max: Math.ceil((redlineRpm + 500) / 1000) * 1000 };
}

/** 공회전 = 0, 다이얼 끝 = 1. 레드라인은 그 사이 눈금 위치에 온다. */
export function rpmFraction(rpm: number, s: TachScale): number {
  return clamp((rpm - s.idle) / (s.max - s.idle), 0, 1);
}

/** 전기차는 모터 rpm을 최대치 대비 0~100% 출력 아크로 보여 준다. */
export function powerFraction(rpm: number, redlineRpm: number): number {
  return redlineRpm > 0 ? clamp(rpm / redlineRpm, 0, 1) : 0;
}

/** 레드존(레드라인 눈금 → 다이얼 끝) 중 바늘이 지나온 비율 0~1. 레드존이 없는 다이얼(redlineFraction ≥ 1)은 늘 0. */
export function redZoneFill(fraction: number, redlineFraction: number): number {
  if (redlineFraction >= 1) return 0;
  return clamp((fraction - redlineFraction) / (1 - redlineFraction), 0, 1);
}

export function shiftLightCount(rpm: number, idleRpm: number, redlineRpm: number, count: number): number {
  const span = redlineRpm - idleRpm;
  if (span <= 0) return 0;
  const t = (rpm - idleRpm) / span;
  if (t < SHIFT_START) return 0;
  if (t >= SHIFT_FULL) return count;
  return 1 + Math.floor(((t - SHIFT_START) / (SHIFT_FULL - SHIFT_START)) * (count - 1));
}

export function dialAngle(fraction: number): number {
  return DIAL_START_DEG + DIAL_SWEEP_DEG * fraction;
}

/** 화면 좌표(y 아래)에서 12시 기준 시계 방향 deg 위치의 점. */
export function polarPoint(cx: number, cy: number, r: number, deg: number): { x: number; y: number } {
  const a = deg * DEG;
  return { x: cx + r * Math.sin(a), y: cy - r * Math.cos(a) };
}

function fmt(v: number): string {
  return String(Math.round(v * 100) / 100);
}

/** fromDeg → toDeg 원호의 SVG path. 각도가 커지면 시계 방향, 작아지면 반시계 방향. 빈 구간이면 빈 문자열. */
export function arcPath(cx: number, cy: number, r: number, fromDeg: number, toDeg: number): string {
  const span = Math.abs(toDeg - fromDeg);
  if (span === 0) return '';
  const a = polarPoint(cx, cy, r, fromDeg);
  const b = polarPoint(cx, cy, r, toDeg);
  const large = span > 180 ? 1 : 0;
  const sweep = toDeg > fromDeg ? 1 : 0;
  return `M${fmt(a.x)} ${fmt(a.y)}A${fmt(r)} ${fmt(r)} 0 ${large} ${sweep} ${fmt(b.x)} ${fmt(b.y)}`;
}

export interface DialTick {
  fraction: number;
  major: boolean;
  label?: string;
  /** 레드존 눈금. */
  red: boolean;
}

/** 1000rpm마다 숫자가 붙은 큰 눈금, 그 사이 500rpm에 작은 눈금. */
export function tachTicks(s: TachScale): DialTick[] {
  const ticks: DialTick[] = [];
  for (let rpm = Math.ceil(s.idle / 500) * 500; rpm <= s.max; rpm += 500) {
    const major = rpm % 1000 === 0;
    const tick: DialTick = { fraction: rpmFraction(rpm, s), major, red: rpm >= s.redline };
    if (major) tick.label = String(rpm / 1000);
    ticks.push(tick);
  }
  return ticks;
}

/** 전기차 출력 아크: 10%마다 눈금, 0·50·100에 숫자. */
export function powerTicks(): DialTick[] {
  const ticks: DialTick[] = [];
  for (let i = 0; i <= 10; i++) {
    const tick: DialTick = { fraction: i / 10, major: i % 5 === 0, red: false };
    if (tick.major) tick.label = String(i * 10);
    ticks.push(tick);
  }
  return ticks;
}

/** G미터 점 위치(단위 원). 운전자가 쏠리는 쪽으로 움직이고 range를 넘으면 테두리에 붙는다. */
export function gMeterDot(gLat: number, gLong: number, range: number): { x: number; y: number } {
  const x = gLat / range;
  const y = gLong / range;
  const len = Math.hypot(x, y);
  return len > 1 ? { x: x / len, y: y / len } : { x, y };
}
