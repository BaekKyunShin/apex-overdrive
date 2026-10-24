import type { TimeOfDay, Weather } from '../app/launchParams';
import skyMetaJson from './skyMeta.json';

export type { TimeOfDay, Weather };
export type Rgb = [number, number, number];
export type Precipitation = 'none' | 'rain' | 'snow';

/** 실사 하늘 사진(Poly Haven HDRI) 키. 변환: scripts/assets/skies.mjs */
export type SkyKey = 'day' | 'sunset' | 'night' | 'overcast' | 'snow';

export interface SkyMeta {
  key: string;
  id: string;
  /** 8비트 저장 배율(텍스처 값 × scale = 원래 밝기). */
  scale: number;
  sun: { elevationDeg: number; azimuthDeg: number; peak: number };
  horizon: Rgb;
  zenith: Rgb;
}

export const SKY_META = skyMetaJson as unknown as Record<SkyKey, SkyMeta>;

export const TIMES_OF_DAY: readonly TimeOfDay[] = ['day', 'sunset', 'night'];
export const WEATHERS: readonly Weather[] = ['clear', 'rain', 'fog', 'snow'];

/** sRGB 16진 색 → 선형 RGB(셰이더·조명 계산용). */
export function lin(hex: number): Rgb {
  const f = (c: number): number => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return [f((hex >> 16) & 255), f((hex >> 8) & 255), f(hex & 255)];
}

function mix(a: Rgb, b: Rgb, t: number): Rgb {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

function scale(a: Rgb, k: number): Rgb {
  return [Math.min(1, a[0] * k), Math.min(1, a[1] * k), Math.min(1, a[2] * k)];
}

function luma(c: Rgb): number {
  return c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722;
}

interface SkyChoice {
  sky: SkyKey;
  intensity: number;
  tint: Rgb;
}

interface TimePreset {
  /** 맑을 때 하늘 사진·밝기. 흐림·눈은 SKY_BY_WEATHER. */
  clearSky: SkyChoice;
  sunElevationDeg: number;
  sunAzimuthDeg: number;
  sunColor: Rgb;
  sunIntensity: number;
  skyZenith: Rgb;
  skyHorizon: Rgb;
  hemiSky: Rgb;
  hemiGround: Rgb;
  hemiIntensity: number;
  fogColor: Rgb;
  fogDensity: number;
  exposure: number;
  envIntensity: number;
  bloomIntensity: number;
  bloomThreshold: number;
  contrast: number;
  saturation: number;
  /** +면 따뜻하게, −면 차갑게. */
  temperature: number;
  stars: number;
  streetLights: number;
  windowLights: number;
  headlights: boolean;
}

interface WeatherPreset {
  cloudCover: number;
  fogMul: number;
  sunMul: number;
  /** 하늘·안개를 회색으로 빼는 정도. */
  overcast: number;
  /** 흐린 하늘 밝기(맑은 하늘 대비). */
  overcastLevel: number;
  wetness: number;
  precipitation: Precipitation;
  precipitationRate: number;
  grip: number;
  snowCover: number;
  headlights: boolean;
}

const TIMES: Record<TimeOfDay, TimePreset> = {
  day: {
    clearSky: { sky: 'day', intensity: 1, tint: [1, 1, 1] },
    sunElevationDeg: 48,
    sunAzimuthDeg: 150,
    sunColor: lin(0xfff1df),
    sunIntensity: 3.3,
    skyZenith: lin(0x2c6bd0),
    skyHorizon: lin(0xb2cfea),
    hemiSky: lin(0xb8d4f5),
    hemiGround: lin(0x5c564c),
    hemiIntensity: 0.55,
    fogColor: lin(0xb6cbe0),
    fogDensity: 0.0009,
    exposure: 1,
    envIntensity: 0.6,
    bloomIntensity: 0.35,
    bloomThreshold: 1.6,
    contrast: 1.08,
    saturation: 1.1,
    temperature: 0,
    stars: 0,
    streetLights: 0,
    windowLights: 0,
    headlights: false,
  },
  sunset: {
    clearSky: { sky: 'sunset', intensity: 0.38, tint: [1, 1, 1] },
    sunElevationDeg: 7,
    sunAzimuthDeg: 255,
    sunColor: lin(0xffad62),
    sunIntensity: 2.7,
    skyZenith: lin(0x34488a),
    skyHorizon: lin(0xff9b58),
    hemiSky: lin(0x8c8fc4),
    hemiGround: lin(0x4a3428),
    hemiIntensity: 0.45,
    fogColor: lin(0xe0a27a),
    fogDensity: 0.0012,
    exposure: 1.05,
    envIntensity: 0.7,
    bloomIntensity: 0.55,
    bloomThreshold: 1.3,
    contrast: 1.1,
    saturation: 1.15,
    temperature: 0.25,
    stars: 0,
    streetLights: 0.6,
    windowLights: 0.3,
    headlights: true,
  },
  night: {
    clearSky: { sky: 'night', intensity: 0.012, tint: [0.8, 0.9, 1.15] },
    // 밤의 방향광은 달빛.
    sunElevationDeg: 38,
    sunAzimuthDeg: 200,
    sunColor: lin(0xa3b8ff),
    sunIntensity: 0.32,
    skyZenith: lin(0x04060e),
    skyHorizon: lin(0x2c2333),
    hemiSky: lin(0x2a3552),
    hemiGround: lin(0x15100c),
    hemiIntensity: 0.17,
    fogColor: lin(0x161520),
    fogDensity: 0.0009,
    exposure: 1.3,
    envIntensity: 0.55,
    bloomIntensity: 1,
    bloomThreshold: 0.9,
    contrast: 1.12,
    saturation: 1.05,
    temperature: -0.15,
    stars: 1,
    streetLights: 1,
    windowLights: 1,
    headlights: true,
  },
};

const WEATHER: Record<Weather, WeatherPreset> = {
  clear: { cloudCover: 0.32, fogMul: 1, sunMul: 1, overcast: 0, overcastLevel: 1, wetness: 0, precipitation: 'none', precipitationRate: 0, grip: 1, snowCover: 0, headlights: false },
  rain: { cloudCover: 0.92, fogMul: 2.2, sunMul: 0.25, overcast: 0.8, overcastLevel: 0.55, wetness: 1, precipitation: 'rain', precipitationRate: 0.85, grip: 0.82, snowCover: 0, headlights: true },
  fog: { cloudCover: 0.7, fogMul: 6, sunMul: 0.45, overcast: 0.7, overcastLevel: 0.8, wetness: 0.25, precipitation: 'none', precipitationRate: 0, grip: 1, snowCover: 0, headlights: true },
  snow: { cloudCover: 0.85, fogMul: 2.8, sunMul: 0.35, overcast: 0.75, overcastLevel: 0.9, wetness: 0.3, precipitation: 'snow', precipitationRate: 0.7, grip: 0.68, snowCover: 0.85, headlights: true },
};

/** 흐림·눈 날씨의 하늘: 시간대별 밝기·색조. */
const SKY_BY_WEATHER: Partial<Record<Weather, Record<TimeOfDay, SkyChoice>>> = {
  rain: {
    day: { sky: 'overcast', intensity: 0.62, tint: [1, 1, 1.02] },
    sunset: { sky: 'overcast', intensity: 0.26, tint: [1.2, 0.86, 0.68] },
    night: { sky: 'overcast', intensity: 0.01, tint: [0.75, 0.85, 1.2] },
  },
  fog: {
    day: { sky: 'overcast', intensity: 0.8, tint: [1, 1, 1] },
    sunset: { sky: 'overcast', intensity: 0.34, tint: [1.2, 0.88, 0.7] },
    night: { sky: 'overcast', intensity: 0.012, tint: [0.75, 0.85, 1.2] },
  },
  snow: {
    day: { sky: 'snow', intensity: 0.95, tint: [0.98, 1, 1.04] },
    sunset: { sky: 'snow', intensity: 0.4, tint: [1.15, 0.9, 0.78] },
    night: { sky: 'snow', intensity: 0.014, tint: [0.75, 0.85, 1.2] },
  },
};

export interface Conditions extends Omit<TimePreset, 'headlights' | 'clearSky'>, Omit<WeatherPreset, 'fogMul' | 'sunMul' | 'headlights' | 'overcastLevel'> {
  time: TimeOfDay;
  weather: Weather;
  headlights: boolean;
  lightning: boolean;
  skyMap: SkyKey;
  /** 하늘 사진 밝기 배수(저장 배율과 별개). */
  skyIntensity: number;
  skyTint: Rgb;
  /** 사진 속 태양이 sunAzimuthDeg에 오도록 하늘을 돌리는 각(도). */
  skyRotationDeg: number;
}

/** 흐림 정도만큼 색을 같은 밝기의 회색 쪽으로 옮긴다. */
function overcastTint(c: Rgb, w: WeatherPreset): Rgb {
  const y = luma(c) * w.overcastLevel;
  const grey: Rgb = [y * 0.97, y, y * 1.04];
  return mix(c, grey, w.overcast);
}

/** 시간대 × 날씨 → 렌더러·시뮬레이션이 쓰는 최종 값. */
export function resolveConditions(time: TimeOfDay, weather: Weather): Conditions {
  const t = TIMES[time];
  const w = WEATHER[weather];
  const choice = SKY_BY_WEATHER[weather]?.[time] ?? t.clearSky;
  const meta = SKY_META[choice.sky];
  // 맑은 낮·노을은 사진 속 태양 고도를 그대로 써서 그림자와 하늘이 맞게 한다.
  const sunElevationDeg = weather === 'clear' && time !== 'night' ? meta.sun.elevationDeg : t.sunElevationDeg;
  const skyHorizon: Rgb = [0, 1, 2].map((i) => meta.horizon[i]! * choice.intensity * choice.tint[i]!) as Rgb;
  const { clearSky: _clearSky, ...preset } = t;
  return {
    ...preset,
    ...w,
    sunElevationDeg,
    skyMap: choice.sky,
    skyIntensity: choice.intensity,
    skyTint: choice.tint,
    skyRotationDeg: t.sunAzimuthDeg - meta.sun.azimuthDeg,
    time,
    weather,
    sunColor: mix(t.sunColor, [0.85, 0.88, 0.92], w.overcast * 0.7),
    sunIntensity: t.sunIntensity * w.sunMul,
    skyZenith: overcastTint(t.skyZenith, w),
    skyHorizon: overcastTint(t.skyHorizon, w),
    hemiSky: overcastTint(t.hemiSky, w),
    hemiIntensity: t.hemiIntensity * (1 + w.overcast * 0.5),
    // 안개는 하늘 사진의 지평선 색을 따른다(먼 건물이 하늘에 녹아들게).
    fogColor: scale(skyHorizon, 1),
    fogDensity: t.fogDensity * w.fogMul,
    saturation: t.saturation * (1 - w.overcast * 0.18),
    bloomIntensity: t.bloomIntensity * (w.precipitation === 'rain' ? 1.25 : 1),
    streetLights: Math.max(t.streetLights, w.overcast * 0.35),
    windowLights: Math.max(t.windowLights, w.overcast * 0.3),
    headlights: t.headlights || w.headlights,
    lightning: time === 'night' && weather === 'rain',
  };
}
