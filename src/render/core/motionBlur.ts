import { Pass } from 'postprocessing';
import {
  NoBlending,
  ShaderMaterial,
  Vector2,
  type Box3,
  type Object3D,
  type PerspectiveCamera,
  type Texture,
  type WebGLRenderer,
  type WebGLRenderTarget,
} from 'three';
import { clamp } from '../../core/math';
import { bodyBox, MAX_BODIES, MotionHistory, type TrackedBody } from './motionHistory';

/** 기준 노출 시간(초): 세기 1이면 60fps 한 프레임 동안 움직인 만큼 번진다(프레임률과 무관하게 같은 길이). */
const REF_DT = 1 / 60;
/** 한 픽셀이 모으는 표본 수 상한(번짐 길이 약 3px마다 하나). */
export const MOTION_BLUR_MAX_TAPS = 10;

const vertexShader = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = position.xy * 0.5 + 0.5;
  gl_Position = vec4(position.xy, 1.0, 1.0);
}
`;

const fragmentShader = /* glsl */ `
#include <common>
#include <packing>
#define MAX_BODIES ${MAX_BODIES}
#define MAX_TAPS ${MOTION_BLUR_MAX_TAPS}
uniform mediump sampler2D inputBuffer;
uniform highp sampler2D depthBuffer;
uniform vec2 resolution;
uniform float cameraNear;
uniform float cameraFar;
uniform float exposure;
uniform float maxBlur;
uniform vec2 ndcToView;
uniform mat4 worldReproject;
uniform mat4 bodyToLocal[MAX_BODIES];
uniform mat4 bodyReproject[MAX_BODIES];
uniform vec3 bodyCenter[MAX_BODIES];
uniform vec3 bodyHalf[MAX_BODIES];
uniform int bodyCount;
uniform vec4 playerRect;
varying vec2 vUv;

/** 깊이 → 현재 뷰 공간 위치(대칭 원근 투영). */
vec3 viewPosition(vec2 uv) {
  float z = perspectiveDepthToViewZ(texture2D(depthBuffer, uv).r, cameraNear, cameraFar);
  return vec3((uv * 2.0 - 1.0) * ndcToView * -z, z);
}

bool inBody(mat4 toLocal, vec3 center, vec3 extent, vec3 p) {
  vec3 l = (toLocal * vec4(p, 1.0)).xyz - center;
  return all(lessThan(abs(l), extent));
}

/** 인터리브드 그래디언트 잡음: 표본 위치를 픽셀마다 밀어 계단 무늬를 고운 잡음으로 바꾼다. */
float gradientNoise(vec2 p) {
  return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
}

void main() {
  vec4 base = texture2D(inputBuffer, vUv);
  vec3 p = viewPosition(vUv);
  // 차 위의 점이면 그 차의 움직임으로, 아니면 멈춘 세계로 지난 프레임 위치를 구한다.
  mat4 reproject = worldReproject;
  bool world = true;
  for (int k = 0; k < MAX_BODIES; k++) {
    if (k >= bodyCount) break;
    if (inBody(bodyToLocal[k], bodyCenter[k], bodyHalf[k], p)) {
      reproject = bodyReproject[k];
      world = false;
      break;
    }
  }
  vec4 prev = reproject * vec4(p, 1.0);
  if (prev.w <= 0.0001) {
    gl_FragColor = base;
    return;
  }
  vec2 vel = (vUv - (prev.xy / prev.w * 0.5 + 0.5)) * exposure;
  float len = length(vel * resolution);
  float maxLen = maxBlur * resolution.y;
  if (len > maxLen) {
    vel *= maxLen / len;
    len = maxLen;
  }
  if (len < 1.0) {
    gl_FragColor = base;
    return;
  }
  float taps = clamp(ceil(len / 3.0), 3.0, float(MAX_TAPS));
  float jitter = gradientNoise(gl_FragCoord.xy) - 0.5;
  // 번짐 구간이 플레이어 차 화면 사각형에 걸치면 차 픽셀은 표본에서 뺀다(차 색이 배경·노면으로 번지지 않게).
  vec2 a = vUv - vel * 0.5;
  vec2 b = vUv + vel * 0.5;
  bool guard = world && bodyCount > 0 && max(a.x, b.x) >= playerRect.x && min(a.x, b.x) <= playerRect.z
    && max(a.y, b.y) >= playerRect.y && min(a.y, b.y) <= playerRect.w;
  vec4 sum = base;
  float weight = 1.0;
  for (int i = 0; i < MAX_TAPS; i++) {
    if (float(i) >= taps) break;
    vec2 uv = vUv + vel * ((float(i) + 0.5 + jitter) / taps - 0.5);
    float w = 1.0;
    if (guard && all(greaterThanEqual(uv, playerRect.xy)) && all(lessThanEqual(uv, playerRect.zw))
      && inBody(bodyToLocal[0], bodyCenter[0], bodyHalf[0], viewPosition(uv))) w = 0.0;
    sum += texture2D(inputBuffer, uv) * w;
    weight += w;
  }
  gl_FragColor = sum / weight;
}
`;

/**
 * 카메라 모션 블러: 깊이 버퍼 + 지난 프레임 카메라로 픽셀마다 화면 속도를 구해 그 방향으로 번지게 한다.
 * 고속에서 옆 벽·건물·노면이 실제 카메라 움직임대로 흐르고, 카메라가 따라가는 플레이어 차(와 가까운 상대 차)는
 * 자기 움직임으로 따로 계산해 거의 번지지 않는다. 세기가 0이거나 화면 전환 프레임이면 아무것도 그리지 않는다(원본 그대로).
 */
export class MotionBlurPass extends Pass {
  /** 셔터 배수(0이면 끔, 1이면 60fps 한 프레임 이동만큼). */
  strength = 0;
  /** 최대 번짐 길이(화면 높이 비율). */
  maxBlur = 0.045;
  private readonly view: PerspectiveCamera;
  private readonly history = new MotionHistory();
  private readonly material: ShaderMaterial;
  private roots: readonly Object3D[] = [];
  private readonly boxes = new WeakMap<Object3D, Box3>();
  private readonly tracked: TrackedBody[] = [];
  private depth: Texture | null = null;

  constructor(camera: PerspectiveCamera) {
    super('MotionBlurPass');
    this.view = camera;
    const h = this.history;
    this.material = new ShaderMaterial({
      name: 'MotionBlurMaterial',
      vertexShader,
      fragmentShader,
      uniforms: {
        inputBuffer: { value: null },
        depthBuffer: { value: null },
        resolution: { value: new Vector2(1, 1) },
        cameraNear: { value: 0.1 },
        cameraFar: { value: 1000 },
        exposure: { value: 0 },
        maxBlur: { value: this.maxBlur },
        ndcToView: { value: new Vector2(1, 1) },
        worldReproject: { value: h.worldReproject },
        bodyToLocal: { value: h.bodies.map((b) => b.toLocal) },
        bodyReproject: { value: h.bodies.map((b) => b.reproject) },
        bodyCenter: { value: h.bodies.map((b) => b.center) },
        bodyHalf: { value: h.bodies.map((b) => b.half) },
        bodyCount: { value: 0 },
        playerRect: { value: h.playerRect },
      },
      depthTest: false,
      depthWrite: false,
      blending: NoBlending,
      toneMapped: false,
    });
    this.fullscreenMaterial = this.material;
    this.needsDepthTexture = true;
  }

  /** 따로 움직임을 계산할 차 루트들. 0번은 플레이어 차(그 차 픽셀은 배경으로 번지지 않게 막는다). */
  setBodies(roots: readonly Object3D[]): void {
    this.roots = roots;
  }

  /** 기록을 지운다(카메라 순간이동 직후 등). 다음 프레임은 번지지 않는다. */
  resetHistory(): void {
    this.history.reset();
  }

  override getDepthTexture(): Texture {
    return this.depth as Texture;
  }

  override setDepthTexture(depthTexture: Texture): void {
    this.depth = depthTexture;
    this.material.uniforms['depthBuffer']!.value = depthTexture;
  }

  override setSize(width: number, height: number): void {
    (this.material.uniforms['resolution']!.value as Vector2).set(width, height);
  }

  override render(renderer: WebGLRenderer, inputBuffer: WebGLRenderTarget | null, outputBuffer: WebGLRenderTarget | null, deltaTime = 0): void {
    // 기록은 세기와 상관없이 매 프레임 갱신해야 켜지는 순간 엉뚱하게 번지지 않는다.
    const tracked = this.tracked;
    tracked.length = 0;
    for (const root of this.roots) {
      let box = this.boxes.get(root);
      if (!box) {
        box = bodyBox(root);
        this.boxes.set(root, box);
      }
      tracked.push({ key: root, matrixWorld: root.matrixWorld, box });
    }
    const h = this.history;
    h.update(this.view, tracked);
    const ratio = clamp(REF_DT / Math.max(deltaTime, 1e-4), 0.25, 2.5);
    const exposure = h.cut || !inputBuffer || !this.depth ? 0 : this.strength * ratio;
    // 꺼져 있으면 그리지도, 버퍼를 바꾸지도 않는다(다음 패스가 원본을 그대로 읽는다).
    this.needsSwap = exposure > 0;
    if (!this.needsSwap) return;
    const u = this.material.uniforms;
    u['inputBuffer']!.value = inputBuffer!.texture;
    u['exposure']!.value = exposure;
    u['maxBlur']!.value = this.maxBlur;
    u['cameraNear']!.value = this.view.near;
    u['cameraFar']!.value = this.view.far;
    const e = this.view.projectionMatrix.elements;
    (u['ndcToView']!.value as Vector2).set(1 / e[0]!, 1 / e[5]!);
    u['bodyCount']!.value = h.bodyCount;
    renderer.setRenderTarget(this.renderToScreen ? null : outputBuffer);
    renderer.render(this.scene, this.camera);
  }
}
