import { Pass } from 'postprocessing';
import { GLSL3, HalfFloatType, LinearFilter, NoBlending, RGBAFormat, ShaderMaterial, Vector2, WebGLRenderTarget, type PerspectiveCamera, type Texture, type WebGLRenderer } from 'three';
import { FOCUS_MATH_GLSL, FOCUS_RADIUS, FOCUS_RINGS, FOCUS_TAPS, focusScale, focusTaps } from './focusMath';

/**
 * 메뉴 배경 전용 얕은 피사계 심도: 차(초점 범위)는 또렷하게 두고 그 뒤 배경만 부드럽게 흐린다.
 * 마지막 효과 패스(속도·블룸·마무리) 바로 앞, 톤매핑 전 선형 HDR에서 흐리므로 밝은 불빛이 둥글게 번진 뒤 빛난다.
 *
 * - 레이스 중에는 꺼 둔다(세기 0 → enabled = false): 합성기가 건너뛰어 그리기·버퍼 쓰기가 하나도 없다.
 *   재질은 만들 때 고정이라 켜고 끄는 것으로 셰이더가 다시 컴파일되지 않는다.
 * - 초점보다 가까운 쪽은 흐리지 않는다. 번짐 크기는 깊이 버퍼에서 구한다(focusMath.ts).
 * - 후광 없음: 흐림은 표본마다 제 번짐 원이 닿는 곳에만 보태므로(tapCover) 또렷한 차의 색이 배경으로 번지지 않고,
 *   합칠 때는 원 해상도 깊이로 가려 흐린 배경이 차 위로 넘어오지 않는다.
 * - 결과는 자체 버퍼(output, MSAA 없음)에 쓴다. 합성기의 MSAA 버퍼에 전체 화면을 한 번 더 쓰고 해상하는 것이 이 패스에서
 *   가장 비싼 부분이라(2592×1676·MSAA 4×에서 패스 전체 2.2ms → 자체 버퍼로 0.8ms), 마지막 효과 패스가 이 버퍼를 입력으로 읽는다(pipeline.ts).
 *   지금 설정(표본 고리 4개)의 비용: 1600×900에서 0.3ms, 2592×1676·MSAA 4×에서 1.2ms.
 *
 * 그리기 4회: 모으기(반 해상도, 번짐 크기를 알파에) → 흐리기(원판 표본) → 메우기(표본 사이 틈) → 합치기(원 해상도).
 */

const VERTEX = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = position.xy * 0.5 + 0.5;
  gl_Position = vec4(position.xy, 1.0, 1.0);
}
`;

const COMMON = /* glsl */ `
precision highp float;
#include <packing>
uniform sampler2D tDepth;
uniform float uNear;
uniform float uFar;
uniform vec2 uFocus;
uniform float uStrength;
varying vec2 vUv;
layout(location = 0) out vec4 outColor;
${FOCUS_MATH_GLSL}
/** 화면 위치의 번짐 크기(0~세기). */
float cocAt(vec2 uv) {
  float dist = -perspectiveDepthToViewZ(textureLod(tDepth, uv, 0.0).r, uNear, uFar);
  return focusCoc(dist, uFocus) * uStrength;
}
`;

/** 모으기: 원본 2×2 픽셀을 번짐 크기로 무게를 달아 한 픽셀로(색 × 번짐, 번짐). 또렷한 픽셀의 색은 들어가지 않는다. */
const GATHER = /* glsl */ `
${COMMON}
uniform sampler2D tColor;
uniform vec2 uTexel;
void main() {
  vec4 sum = vec4(0.0);
  for (int i = 0; i < 4; i++) {
    vec2 uv = vUv + (vec2(float(i & 1), float(i >> 1)) - 0.5) * uTexel;
    float k = cocAt(uv);
    sum += vec4(textureLod(tColor, uv, 0.0).rgb * k, k);
  }
  outColor = sum * 0.25;
}
`;

const TAPS = focusTaps(FOCUS_RINGS)
  .slice(1)
  .map((t) => `vec3(${t.x.toFixed(5)}, ${t.y.toFixed(5)}, ${t.r.toFixed(5)})`)
  .join(',\n  ');

/**
 * 흐리기: 원판 표본. 표본마다 제 번짐 원이 이 픽셀까지 닿을 때만 보탠다.
 * 출력 = (평균색 × 유효, 유효): 주변에 흐린 것이 하나도 없는 픽셀은 0(합칠 때 쓰이지 않는다).
 */
const BLUR = /* glsl */ `
${COMMON}
uniform sampler2D tHalf;
uniform vec2 uRadius;
const vec3 TAPS[${FOCUS_TAPS - 1}] = vec3[](
  ${TAPS}
);
void main() {
  vec4 sum = textureLod(tHalf, vUv, 0.0);
  for (int i = 0; i < ${FOCUS_TAPS - 1}; i++) {
    vec3 t = TAPS[i];
    vec4 s = textureLod(tHalf, vUv + t.xy * uRadius, 0.0);
    // s = (색 × 번짐, 번짐): 덮임(0~1)만 곱하면 무게가 번짐 × 덮임이 된다.
    sum += s * (tapCover(s.a, t.z) / max(s.a, 1e-5));
  }
  float valid = step(1e-4, sum.a);
  outColor = vec4(sum.rgb / max(sum.a, 1e-4) * valid, valid);
}
`;

/** 메우기: 표본 고리 사이 틈(밝은 점이 점선으로 보이는 것)을 고리 간격 절반 반지름의 작은 원으로 메운다. */
const FILL = /* glsl */ `
${COMMON}
uniform sampler2D tHalf;
uniform vec2 uRadius;
void main() {
  vec4 sum = textureLod(tHalf, vUv, 0.0);
  vec2 r = uRadius * ${(0.5 / FOCUS_RINGS).toFixed(5)};
  for (int i = 0; i < 8; i++) {
    float a = float(i) * 0.78539816;
    sum += textureLod(tHalf, vUv + vec2(cos(a), sin(a)) * r, 0.0);
  }
  outColor = sum.a > 1e-3 ? vec4(sum.rgb / sum.a, 1.0) : vec4(0.0);
}
`;

/**
 * 합치기: 원 해상도 깊이로 번짐 크기를 다시 구해 또렷한 화면과 흐린 화면을 섞는다.
 * 또렷한 물체의 윤곽 픽셀(깊이는 물체, 색은 계단 제거로 배경과 섞임)은 그대로 남아 윤곽이 매끄럽다.
 * 윤곽 바깥 한 픽셀을 더 남기는 방식은 쓰지 않는다: 그 띠에 또렷한 배경(간판 글자·철망)이 점선처럼 비친다.
 * 알파는 그대로 넘긴다(노면 재질이 젖은 노면 반사 세기를 적어 둔다, ssrState.ts).
 */
const COMPOSE = /* glsl */ `
${COMMON}
uniform sampler2D tColor;
uniform sampler2D tBlur;
uniform vec2 uTexel;
uniform vec2 uHalfTexel;
void main() {
  vec4 sharp = textureLod(tColor, vUv, 0.0);
  float coc = cocAt(vUv);
  vec4 b = textureLod(tBlur, vUv + vec2(-0.5, -0.5) * uHalfTexel, 0.0) + textureLod(tBlur, vUv + vec2(0.5, -0.5) * uHalfTexel, 0.0)
    + textureLod(tBlur, vUv + vec2(-0.5, 0.5) * uHalfTexel, 0.0) + textureLod(tBlur, vUv + vec2(0.5, 0.5) * uHalfTexel, 0.0);
  // 조금만 흐린 곳은 원 해상도와 섞고, 번짐이 반 해상도 픽셀 크기를 넘으면 흐린 화면만 쓴다(또렷한 상이 겹쳐 보이지 않게).
  float k = b.a > 1e-3 ? clamp(coc * 4.0, 0.0, 1.0) : 0.0;
  outColor = vec4(mix(sharp.rgb, b.rgb / max(b.a, 1e-3), k), sharp.a);
}
`;

function fullscreen(fragmentShader: string, uniforms: Record<string, { value: unknown }>): ShaderMaterial {
  return new ShaderMaterial({ glslVersion: GLSL3, vertexShader: VERTEX, fragmentShader, uniforms, depthTest: false, depthWrite: false, blending: NoBlending });
}

function target(name: string): WebGLRenderTarget {
  const t = new WebGLRenderTarget(1, 1, { type: HalfFloatType, format: RGBAFormat, depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter });
  t.texture.name = name;
  return t;
}

/** 메뉴 배경 얕은 피사계 심도 패스(설명은 파일 머리). set()으로 세기를 주면 켜지고 0이면 꺼진다. */
export class FocusBlur extends Pass {
  private readonly view: PerspectiveCamera;
  /** 결과(원 해상도, MSAA 없음): 켜져 있는 동안 마지막 효과 패스가 장면 버퍼 대신 읽는다. */
  readonly output = target('FocusBlur.Output');
  private readonly halfA = target('FocusBlur.A');
  private readonly halfB = target('FocusBlur.B');
  private readonly gather: ShaderMaterial;
  private readonly blur: ShaderMaterial;
  private readonly fill: ShaderMaterial;
  private readonly compose: ShaderMaterial;
  private readonly shared: { tDepth: { value: Texture | null }; uNear: { value: number }; uFar: { value: number }; uFocus: { value: Vector2 }; uStrength: { value: number } };
  private readonly texel = new Vector2(1, 1);
  private readonly halfTexel = new Vector2(1, 1);
  private readonly radius = new Vector2(0, 0);

  constructor(camera: PerspectiveCamera) {
    super('FocusBlur');
    this.view = camera;
    this.needsDepthTexture = true;
    // 합성기 버퍼에는 쓰지 않는다(결과는 output).
    this.needsSwap = false;
    // 켜기 전에는 합성기가 건너뛴다.
    this.enabled = false;
    this.shared = { tDepth: { value: null }, uNear: { value: 0.1 }, uFar: { value: 1000 }, uFocus: { value: new Vector2(0.1, 1) }, uStrength: { value: 0 } };
    this.gather = fullscreen(GATHER, { ...this.shared, tColor: { value: null }, uTexel: { value: this.texel } });
    this.blur = fullscreen(BLUR, { ...this.shared, tHalf: { value: this.halfA.texture }, uRadius: { value: this.radius } });
    this.fill = fullscreen(FILL, { ...this.shared, tHalf: { value: this.halfB.texture }, uRadius: { value: this.radius } });
    this.compose = fullscreen(COMPOSE, { ...this.shared, tColor: { value: null }, tBlur: { value: this.halfA.texture }, uTexel: { value: this.texel }, uHalfTexel: { value: this.halfTexel } });
    this.fullscreenMaterial = this.gather;
  }

  /**
   * 초점: 카메라 축 거리 start(m)까지 또렷하고 그 뒤 range(m)에 걸쳐 흐려진다. strength = 세기(0~1, 번짐 반지름 배수).
   * 세기가 0이면 패스를 끈다(합성기가 건너뛴다).
   */
  set(start: number, range: number, strength: number): void {
    const s = Math.min(1, Math.max(0, strength));
    this.enabled = s > 1e-3;
    this.shared.uStrength.value = s;
    this.shared.uFocus.value.set(1 / Math.max(0.1, start), focusScale(Math.max(0.1, start), Math.max(0.1, range)));
  }

  /**
   * 버퍼의 GPU 메모리를 내놓는다(레이스로 넘어갈 때). 다음에 켜지면 그릴 때 다시 잡힌다(재질은 그대로라 셰이더 컴파일 없음).
   */
  release(): void {
    this.output.dispose();
    this.halfA.dispose();
    this.halfB.dispose();
  }

  /** 지금 세기(0이면 꺼져 있다). */
  get strength(): number {
    return this.enabled ? this.shared.uStrength.value : 0;
  }

  override setDepthTexture(depthTexture: Texture): void {
    this.shared.tDepth.value = depthTexture;
  }

  override setSize(width: number, height: number): void {
    const w = Math.max(1, width);
    const h = Math.max(1, height);
    const hw = Math.max(1, Math.ceil(w / 2));
    const hh = Math.max(1, Math.ceil(h / 2));
    this.texel.set(1 / w, 1 / h);
    this.halfTexel.set(1 / hw, 1 / hh);
    // 번짐 반지름은 화면 높이 비율이라 해상도 자동 조절로 버퍼가 작아져도 화면에서 같은 크기다.
    this.radius.set((FOCUS_RADIUS * h) / w, FOCUS_RADIUS);
    this.output.setSize(w, h);
    this.halfA.setSize(hw, hh);
    this.halfB.setSize(hw, hh);
  }

  override render(renderer: WebGLRenderer, inputBuffer: WebGLRenderTarget): void {
    const s = this.shared;
    s.uNear.value = this.view.near;
    s.uFar.value = this.view.far;
    this.gather.uniforms['tColor']!.value = inputBuffer.texture;
    this.compose.uniforms['tColor']!.value = inputBuffer.texture;
    this.draw(renderer, this.gather, this.halfA);
    this.draw(renderer, this.blur, this.halfB);
    this.draw(renderer, this.fill, this.halfA);
    this.draw(renderer, this.compose, this.output);
  }

  private draw(renderer: WebGLRenderer, material: ShaderMaterial, to: WebGLRenderTarget): void {
    this.fullscreenMaterial = material;
    renderer.setRenderTarget(to);
    renderer.render(this.scene, this.camera);
  }
}
