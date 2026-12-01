import { Matrix4, type Texture } from 'three';
import { GLOBAL_UNIFORMS } from './materialPatch';

/**
 * 화면 공간 반사(ssr.ts)와 반사를 받는 재질(젖은 노면·연석·런오프, 바다 수면)이 함께 보는 상태.
 * - 재질은 반사가 켜진 프레임에 출력 알파에 −반사 세기(물 덮임 0~1)를 적는다(반사 패스가 어디서 광선을 쏠지 안다).
 *   수면은 −1 − 세기로 적어 노면과 구분한다(waterSsrAlphaGlsl).
 * - 반사 패스는 그 프레임 장면에서 광선을 추적·번짐해 반사 버퍼를 만들고, 다음 프레임에 재질이 그 버퍼를
 *   자기 월드 위치로 되짚어(지난 프레임 카메라 행렬) 읽어 환경 반사 대신 쓴다. 전체 화면 합성 패스가 없어 싸다.
 */

/**
 * 반사를 켜는 최소 젖음: 비(1)만. 안개(0.25)·눈(0.3)은 물막이 얇아 화면 반사가 거의 안 보이므로
 * 패스 비용 없이 환경 반사(재질)로 둔다.
 */
export const ROAD_SSR_MIN_WETNESS = 0.35;

/** 디버그·성능 비교용 전체 스위치와 세기(개발 콘솔에서 이 모듈을 import해 바꿀 수 있다). */
export const ROAD_REFLECTIONS = { enabled: true, strength: 1 };

let liveInstances = 0;

/** 반사 패스가 생기고 없어질 때 부른다. */
export function trackReflectionPass(delta: 1 | -1): void {
  liveInstances = Math.max(0, liveInstances + delta);
}

/** 이번 프레임에 노면이 반사를 받는다(노면 재질과 패스가 같은 답을 쓴다). */
export function roadReflectionsActive(): boolean {
  return liveInstances > 0 && ROAD_REFLECTIONS.enabled && GLOBAL_UNIFORMS.uWetness.value >= ROAD_SSR_MIN_WETNESS;
}

let waterReceivers = 0;

/**
 * 화면 반사를 받는 수면(바다)이 생기고 없어질 때 부른다. 수면은 날씨와 무관하게 늘 반사를 받는다
 * (마른 날 노면은 받지 않는다). 품질 낮음 수면은 등록하지 않는다(ocean.ts).
 */
export function trackWaterReceiver(delta: 1 | -1): void {
  waterReceivers = Math.max(0, waterReceivers + delta);
}

/** 지금 등록된 수면 수(트랙을 바꿀 때 누수·중복 확인용). */
export function waterReceiverCount(): number {
  return waterReceivers;
}

/** 이번 프레임에 수면이 반사를 받는다: 반사 패스가 있고 수면이 하나라도 있으면. */
export function waterReflectionsActive(): boolean {
  return liveInstances > 0 && ROAD_REFLECTIONS.enabled && waterReceivers > 0;
}

/** 반사 패스가 돌 이유가 있다(젖은 노면 또는 수면). */
export function reflectionPassActive(): boolean {
  return roadReflectionsActive() || waterReflectionsActive();
}

/**
 * 재질 유니폼(셰이더에 `uniform float uSsrOn;`): 1이면 알파에 −반사 세기를 적고 환경 반사를 덜어 낸다.
 * 읽을 때마다 현재 상태를 계산한다.
 */
export const ROAD_SSR_UNIFORMS = {
  uSsrOn: {
    get value(): number {
      return roadReflectionsActive() ? 1 : 0;
    },
    set value(_v: number) {
      // 읽기 전용(상태는 패스·젖음이 정한다).
    },
  },
  /** 반사 버퍼(반 해상도, rgb = 반사 빛 × 확신, a = 확신). 반사 패스가 채운다. */
  tSsr: { value: null as Texture | null },
  /** 반사 버퍼를 만든 프레임의 투영 × 뷰 행렬(되짚기용). */
  uSsrViewProj: { value: new Matrix4() },
};

/** 수면 재질 유니폼(셰이더에 `uniform float uWaterSsrOn;`): 1이면 알파에 −반사 세기를 적고 화면 반사를 읽는다. */
export const WATER_SSR_UNIFORMS = {
  uWaterSsrOn: {
    get value(): number {
      return waterReflectionsActive() ? 1 : 0;
    },
    set value(_v: number) {
      // 읽기 전용(상태는 패스·수면 등록이 정한다).
    },
  },
};

/**
 * 반사 받는 재질의 프래그먼트 머리 조각. `ssrRadiance(월드 위치, 화면 흔들기, 환경 반사)`는
 * 반사 버퍼에서 찾은 만큼 환경 반사를 화면 반사로 바꾼다(정보가 없거나 화면 밖이면 환경 반사 그대로).
 */
export const SSR_RECEIVER_GLSL = /* glsl */ `
uniform float uSsrOn;
uniform sampler2D tSsr;
uniform mat4 uSsrViewProj;
vec3 ssrRadiance(vec3 worldPos, vec2 shake, vec3 envRadiance) {
  vec4 c = uSsrViewProj * vec4(worldPos, 1.0);
  if (c.w <= 1e-4) return envRadiance;
  vec2 uv = c.xy / c.w * 0.5 + 0.5 + shake;
  float edge = smoothstep(0.0, 0.03, min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y)));
  vec4 r = texture2D(tSsr, uv) * edge;
  return r.rgb + (1.0 - clamp(r.a, 0.0, 1.0)) * envRadiance;
}
`;

/** 반사 받는 재질의 조명 조각(lights_fragment_maps 뒤): 환경 반사(radiance)를 화면 반사로 바꾼다. */
export function ssrRadianceGlsl(worldPos: string, shake = 'vec2(0.0)'): string {
  return `if (uSsrOn > 0.5) radiance = ssrRadiance(${worldPos}, ${shake}, radiance);`;
}

/** 반사 받는 재질의 마지막 조각: 반사가 켜졌고 세기가 있으면 알파에 −세기를 적는다(디더링 뒤에 넣는다). */
export function ssrAlphaGlsl(weight: string): string {
  return `if (uSsrOn > 0.5 && ${weight} > 0.01) gl_FragColor.a = -min(${weight}, 1.0);`;
}

/**
 * 수면 재질의 마지막 조각: 수면 반사가 켜졌고 세기가 있으면 알파에 −1 − 세기를 적는다(노면 −세기와 구분).
 * 세기는 번짐 거칠기를 정하고(reflectionMath.coverageRoughness), −1 아래 값은 반사 패스가 "수면 픽셀"로 알아
 * 다른 물결에 맞은 반사 광선을 막힌 것으로 치지 않는다(스치는 각에서 물결 마루가 반사를 지우지 않게).
 */
export function waterSsrAlphaGlsl(weight: string): string {
  return `if (uWaterSsrOn > 0.5 && ${weight} > 0.01) gl_FragColor.a = -1.0 - min(${weight}, 0.999);`;
}
