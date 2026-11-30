import { lin, type Conditions, type Rgb, type TimeOfDay, type Weather } from '../../data/conditions';

/**
 * 시간대·날씨 → 바다 수면 값. 셰이더는 만들 때 고정이고 이 값들은 유니폼 세기로만 넘긴다.
 * 색은 모두 선형 RGB이고, 물 몸체가 산란해 내보내는 색(반사 빼고, 장면 빛을 받는 알베도)이다.
 */
export interface SeaState {
  /** 거스트너 파 진폭 배수(SEA_WAVES 기준, 맑음 1). */
  amp: number;
  /** 잔물결(법선 텍스처) 세기 배수(맑음 1). */
  chop: number;
  /** 먼바다·깊은 물 색(시선이 수면에 수직에 가까울 때, 물마루 아래). */
  deep: Rgb;
  /** 연안·얕은 물·물마루를 비쳐 보이는 색. */
  shallow: Rgb;
  /** 해를 등진 물마루가 빛을 통과시켜 밝아지는 하위 산란 세기(0~1). */
  sss: number;
  /** 물거품 양(0~1): 안벽 앞 띠 폭·물마루 흰 거품 문턱. */
  foam: number;
  /** 빗방울 파문 세기(0~1). */
  rainRipples: number;
  /** 수면 미세 거칠기(PBR roughness, 가까운 물 기준. 먼 거리 거칠기 증가는 재질에서 따로). */
  roughness: number;
}

interface WaterColors {
  deep: Rgb;
  shallow: Rgb;
  sss: number;
}

/**
 * 시간대별 물 몸체 색(맑은 날).
 * - 낮: 깊은 바다 #112A3C(짙은 남색) — 외해 물의 수면 이탈 반사율이 청색 1~2%·녹색 0.5% 안팎이라
 *   알베도 밝기 0.02 정도. 사진 속 먼바다의 짙은 남색은 이 몸체 색 + 하늘 반사(프레넬)다.
 *   연안 #1A4547(회청록) — 연안 물은 부유물·식물 플랑크톤 때문에 녹색 쪽(550nm) 반사가 2~5%로 올라간다.
 *   (처음 #0A2A46·#135257은 햇빛을 받으면 열대 석호처럼 채도 높은 옥색·파랑이 되어 항구 물로는 과했다 — 깊은 물은 채도를 내리고
 *   연안은 청록 쪽으로 조금 옮겼다.)
 * - 노을: 같은 물에 빛이 적게 들어가므로 몸체를 조금 누른다(금빛 길 반사가 주인공). 대신 낮은 해가 물마루를
 *   옆에서 뚫고 비춰 하위 산란(초록빛 물마루)은 가장 세다.
 * - 밤: 몸체 색이 가로등 주황빛에 탁하게 뜨지 않도록 크게 누른다(밤바다는 거의 검고 하늘·불빛 반사만 보인다).
 */
const TIME_WATER: Record<TimeOfDay, WaterColors> = {
  day: { deep: lin(0x112a3c), shallow: lin(0x1a4547), sss: 0.6 },
  sunset: { deep: scale(lin(0x112a3c), 0.8), shallow: scale(lin(0x1a4547), 0.8), sss: 0.9 },
  night: { deep: scale(lin(0x112a3c), 0.3), shallow: scale(lin(0x1a4547), 0.25), sss: 0.03 },
};

interface WeatherSea {
  amp: number;
  chop: number;
  foam: number;
  rainRipples: number;
  roughness: number;
  /** 하위 산란 배수(해가 가려지면 약해진다). */
  sssMul: number;
  /** 물색을 같은 밝기 회색 쪽으로 옮기는 정도(흐림·흙탕). */
  desaturate: number;
  /** 물색 밝기 배수. */
  bright: number;
  /** 물색 색조 배수(눈: 차갑게). */
  tint: Rgb;
}

/**
 * 날씨별 바다.
 * - 맑음: 산들바람 바다(파고 0.5m 안팎, SEA_WAVES 그대로).
 * - 비: 비바람에 파가 높아지고(파고 ×1.7 ≈ 0.9m) 잔물결이 거칠어지며 흰 물마루가 는다. 흙탕물·흐린 하늘에 물색이 탁해진다.
 * - 안개: 안개는 바람이 잔잔할 때 낀다 — 파가 낮고 수면이 매끈해 하늘을 거울처럼 비춘다.
 * - 눈: 찬 바람에 잔물결은 맑은 날보다 조금 거칠고, 물색은 차가운 회청색.
 */
const WEATHER_SEA: Record<Weather, WeatherSea> = {
  clear: { amp: 1.0, chop: 1.0, foam: 0.35, rainRipples: 0, roughness: 0.04, sssMul: 1, desaturate: 0, bright: 1, tint: [1, 1, 1] },
  rain: { amp: 1.7, chop: 1.6, foam: 0.8, rainRipples: 1, roughness: 0.14, sssMul: 0.2, desaturate: 0.5, bright: 0.85, tint: [1, 1.02, 0.95] },
  fog: { amp: 0.6, chop: 0.55, foam: 0.2, rainRipples: 0, roughness: 0.05, sssMul: 0.35, desaturate: 0.35, bright: 1, tint: [1, 1, 1] },
  snow: { amp: 0.9, chop: 1.15, foam: 0.5, rainRipples: 0, roughness: 0.08, sssMul: 0.4, desaturate: 0.3, bright: 0.9, tint: [0.95, 1, 1.08] },
};

function scale(c: Rgb, k: number): Rgb {
  return [c[0] * k, c[1] * k, c[2] * k];
}

function luma(c: Rgb): number {
  return c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722;
}

function weatherColor(c: Rgb, w: WeatherSea): Rgb {
  const y = luma(c);
  const out: Rgb = [0, 0, 0];
  for (let i = 0; i < 3; i++) out[i] = Math.min(1, (c[i]! + (y - c[i]!) * w.desaturate) * w.bright * w.tint[i]!);
  return out;
}

export function seaState(c: Pick<Conditions, 'time' | 'weather'>): SeaState {
  const t = TIME_WATER[c.time];
  const w = WEATHER_SEA[c.weather];
  return {
    amp: w.amp,
    chop: w.chop,
    deep: weatherColor(t.deep, w),
    shallow: weatherColor(t.shallow, w),
    sss: t.sss * w.sssMul,
    foam: w.foam,
    rainRipples: w.rainRipples,
    roughness: w.roughness,
  };
}
