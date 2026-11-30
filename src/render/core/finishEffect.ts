import { Effect } from 'postprocessing';
import { Uniform, Vector3, type Texture } from 'three';

export const TONE_MODES = { aces: 0, agx: 1 } as const;
export type ToneMode = keyof typeof TONE_MODES;

/**
 * 마무리 효과 하나로 노출 → 화이트밸런스 → 필름 대비·스플릿 톤(장면 값, 로그 공간) → 톤매핑 → 채도 → 가장자리 채도 빼기 → 비네트 → 그레인 → 번쩍임.
 * 입력은 HDR 선형, 출력은 0~1 선형(sRGB 변환은 효과 패스가 마지막에 한다). 출력 알파는 늘 1이다(화면은 불투명).
 * 필름 대비는 중간 회색(0.18)을 축으로 밝기만 로그 기울기로 늘린다: 중간 회색·색상은 그대로, 검정은 검정(뿌옇게 들뜨지 않음).
 * 속도 비네트(speedVignette·speedDesaturate)는 빨라질수록 가장자리를 조이고 채도를 빼 시선을 가운데로 모은다. 0이면 원래와 같다.
 */
const fragmentShader = /* glsl */ `
uniform float exposure;
uniform sampler2D aeMap;
uniform float aeOn;
uniform float contrast;
uniform float saturation;
uniform float temperature;
uniform vec3 shadowTint;
uniform vec3 highlightTint;
uniform float vignette;
uniform float speedVignette;
uniform float speedDesaturate;
uniform float grain;
uniform vec3 flash;

vec3 acesFitted(vec3 color) {
  const mat3 inMat = mat3(vec3(0.59719, 0.07600, 0.02840), vec3(0.35458, 0.90834, 0.13383), vec3(0.04823, 0.01566, 0.83777));
  const mat3 outMat = mat3(vec3(1.60475, -0.10208, -0.00327), vec3(-0.53108, 1.10813, -0.07276), vec3(-0.07367, -0.00605, 1.07602));
  color = inMat * (color / 0.6);
  vec3 a = color * (color + 0.0245786) - 0.000090537;
  vec3 b = color * (0.983729 * color + 0.4329510) + 0.238081;
  return clamp(outMat * (a / b), 0.0, 1.0);
}

vec3 agxContrast(vec3 x) {
  vec3 x2 = x * x;
  vec3 x4 = x2 * x2;
  return 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + 0.4298 * x2 + 0.1191 * x - 0.00232;
}

vec3 agx(vec3 color) {
  const mat3 toRec2020 = mat3(vec3(0.6274, 0.0691, 0.0164), vec3(0.3293, 0.9195, 0.0880), vec3(0.0433, 0.0113, 0.8956));
  const mat3 fromRec2020 = mat3(vec3(1.6605, -0.1246, -0.0182), vec3(-0.5876, 1.1329, -0.1006), vec3(-0.0728, -0.0083, 1.1187));
  const mat3 inset = mat3(vec3(0.856627153315983, 0.137318972929847, 0.11189821299995), vec3(0.0951212405381588, 0.761241990602591, 0.0767994186031903), vec3(0.0482516061458583, 0.101439036467562, 0.811302368396859));
  const mat3 outset = mat3(vec3(1.1271005818144368, -0.1413297634984383, -0.14132976349843826), vec3(-0.11060664309660323, 1.157823702216272, -0.11060664309660294), vec3(-0.016493938717834573, -0.016493938717834257, 1.2519364065950405));
  color = inset * (toRec2020 * color);
  color = log2(max(color, 1e-10));
  color = clamp((color + 12.47393) / 16.5, 0.0, 1.0);
  color = outset * agxContrast(color);
  color = pow(max(color, vec3(0.0)), vec3(2.2));
  return clamp(fromRec2020 * color, 0.0, 1.0);
}

float grainHash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);

void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  // 노출 = 기본 노출 × 2^(눈 적응 보정). 보정은 GPU 자동 노출 패스가 1×1 텍스처(R = 스톱)에 적는다.
  float ev = aeOn > 0.5 ? texture2D(aeMap, vec2(0.5)).r : 0.0;
  vec3 c = max(inputColor.rgb, 0.0) * exposure * exp2(ev);
  c *= vec3(1.0 + temperature * 0.14, 1.0 + temperature * 0.02, 1.0 - temperature * 0.14);
  // 필름 대비: 밝기의 로그(중간 회색 기준 스톱)에 기울기를 곱한다.
  float y = max(dot(c, LUMA), 1e-7);
  float stops = log2(y / 0.18) * contrast;
  c *= 0.18 * exp2(stops) / y;
  // 스플릿 톤: 그늘(−4스톱 쪽)은 shadowTint, 밝은 곳(+2.5스톱 쪽)은 highlightTint로 아주 살짝.
  c *= mix(shadowTint, highlightTint, smoothstep(-4.0, 2.5, stops));
#if TONE_MODE == 0
  c = acesFitted(c);
#else
  c = agx(c);
#endif
  // 채도는 감마 공간에서(사람 눈 기준으로 고르게).
  vec3 g = pow(c, vec3(1.0 / 2.2));
  float l = dot(g, LUMA);
  g = max(mix(vec3(l), g, saturation), 0.0);
  float r = length((uv - 0.5) * vec2(aspect, 1.0));
  g = mix(g, vec3(dot(g, LUMA)), smoothstep(0.4, 0.95, r) * speedDesaturate * 0.5);
  g *= 1.0 - (vignette + 0.14 * speedVignette) * smoothstep(0.32 - 0.08 * speedVignette, 1.05 - 0.17 * speedVignette, r);
  g += (grainHash(uv * resolution + fract(time) * 1000.0) - 0.5) * grain;
  g += flash;
  g = clamp(g, 0.0, 1.0);
  // 화면은 언제나 불투명하다. 장면 알파(젖은 노면의 음수 반사 표시, 1 미만 재질)를 그대로 내보내면
  // 캔버스(three는 항상 alpha: true)가 그 픽셀을 투명하게 합성해 사파리에서 페이지 배경이 비친다.
  outputColor = vec4(pow(g, vec3(2.2)), 1.0);
}
`;

export class FinishEffect extends Effect {
  constructor(mode: ToneMode = 'agx') {
    super('FinishEffect', fragmentShader, {
      defines: new Map([['TONE_MODE', String(TONE_MODES[mode])]]),
      uniforms: new Map<string, Uniform>([
        ['exposure', new Uniform(1)],
        ['aeMap', new Uniform<Texture | null>(null)],
        ['aeOn', new Uniform(0)],
        ['contrast', new Uniform(1)],
        ['saturation', new Uniform(1)],
        ['temperature', new Uniform(0)],
        ['shadowTint', new Uniform(new Vector3(1, 1, 1))],
        ['highlightTint', new Uniform(new Vector3(1, 1, 1))],
        ['vignette', new Uniform(0.35)],
        ['speedVignette', new Uniform(0)],
        ['speedDesaturate', new Uniform(0)],
        ['grain', new Uniform(0.025)],
        ['flash', new Uniform(new Vector3())],
      ]),
    });
  }

  private u<T>(name: string): Uniform<T> {
    return this.uniforms.get(name)! as Uniform<T>;
  }

  /** 기본 노출(눈 적응 보정은 aeMap에서 곱한다). */
  set exposure(v: number) {
    this.u<number>('exposure').value = v;
  }

  /** 눈 적응 보정 텍스처를 쓸지. */
  set autoExposure(on: boolean) {
    this.u<number>('aeOn').value = on ? 1 : 0;
  }

  /** 자동 노출 패스가 매 프레임 결과 텍스처를 넣는 유니폼. */
  get aeMapUniform(): Uniform<Texture | null> {
    return this.u<Texture | null>('aeMap');
  }

  set contrast(v: number) {
    this.u<number>('contrast').value = v;
  }

  set saturation(v: number) {
    this.u<number>('saturation').value = v;
  }

  set temperature(v: number) {
    this.u<number>('temperature').value = v;
  }

  set vignette(v: number) {
    this.u<number>('vignette').value = v;
  }

  /** 0~1: 속도에 따라 비네트를 안쪽으로 조이고 조금 더 진하게. */
  set speedVignette(v: number) {
    this.u<number>('speedVignette').value = v;
  }

  /** 0~1: 화면 가장자리 채도 빼기. */
  set speedDesaturate(v: number) {
    this.u<number>('speedDesaturate').value = v;
  }

  set grain(v: number) {
    this.u<number>('grain').value = v;
  }

  /** 그늘 색조 배수(밝기 1로 맞춘 값을 준다). */
  setShadowTint(r: number, g: number, b: number): void {
    this.u<Vector3>('shadowTint').value.set(r, g, b);
  }

  /** 하이라이트 색조 배수(밝기 1로 맞춘 값을 준다). */
  setHighlightTint(r: number, g: number, b: number): void {
    this.u<Vector3>('highlightTint').value.set(r, g, b);
  }

  /** 화면 전체 번쩍임(번개·충돌). */
  setFlash(r: number, g: number, b: number): void {
    this.u<Vector3>('flash').value.set(r, g, b);
  }
}
