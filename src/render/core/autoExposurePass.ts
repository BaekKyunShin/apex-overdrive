import { Pass } from 'postprocessing';
import {
  FloatType,
  HalfFloatType,
  LinearFilter,
  LinearMipmapLinearFilter,
  NearestFilter,
  NoBlending,
  RGBAFormat,
  ShaderMaterial,
  Uniform,
  Vector2,
  WebGLRenderTarget,
  type Texture,
  type WebGLRenderer,
} from 'three';
import { AutoExposure, BLOCKS_X, BLOCKS_Y, CLIP_K, CLIP_PAD, METER_H, METER_W, type AutoExposureSettings } from './autoExposure';

/** 격자 밉맵에서 블록(8×4) 평균이 담긴 단계. 블록은 정사각형(칸 8×8)이어야 한 단계로 평균이 된다. */
const BLOCK_LEVEL = Math.log2(METER_W / BLOCKS_X);
if (METER_W / BLOCKS_X !== METER_H / BLOCKS_Y || !Number.isInteger(BLOCK_LEVEL)) throw new Error('autoExposurePass: 블록은 2의 거듭제곱 정사각형이어야 함');

const f = (x: number): string => (Number.isInteger(x) ? `${x}.0` : String(x));

const vertexShader = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 1.0, 1.0);
}
`;

// 1) 측광: 칸 하나 = 2×2 쌍선형 표본(각각 2×2 픽셀 평균)의 log2 휘도 평균. 표본 위치를 측광마다 칸 안에서 옮겨
//    시간에 걸쳐 더 많은 픽셀을 본다(적응이 0.3~0.5초에 걸쳐 평균하므로 깜빡이지 않는다).
//    가운데 가중치(meterWeight와 같은 식)를 곱해 (w·L, w)로 적으면 밉맵이 블록 평균을 낸다.
const meterShader = /* glsl */ `
uniform sampler2D inputBuffer;
uniform vec2 jitter;
varying vec2 vUv;
void main() {
  vec2 cell = vec2(1.0 / ${f(METER_W)}, 1.0 / ${f(METER_H)});
  vec2 origin = vUv - 0.5 * cell;
  float sum = 0.0;
  for (int j = 0; j < 2; j++) {
    for (int i = 0; i < 2; i++) {
      vec2 p = origin + (vec2(float(i), float(j)) + jitter) * 0.5 * cell;
      float l = dot(texture2D(inputBuffer, p).rgb, vec3(0.2126, 0.7152, 0.0722));
      sum += log2(clamp(l, 1.0 / 16384.0, 16384.0));
    }
  }
  vec2 d = (vUv - vec2(0.5, 0.42)) / vec2(0.32, 0.26);
  float w = exp(-0.5 * dot(d, d)) + 0.1;
  gl_FragColor = vec4(w * sum * 0.25, w, 0.0, 1.0);
}
`;

// 2) 적응(1×1): 블록 가중 평균에서 벗어난 블록을 부드럽게 덜어 낸 측광값 → 목표 보정 → 시간 상수로 따라가기.
//    autoExposure.ts의 meterGrid·targetEv·adaptEv와 같은 식(브라우저 시험이 CPU 기준 모델과 맞는지 확인한다).
const adaptShader = /* glsl */ `
uniform sampler2D meterMap;
uniform sampler2D prevMap;
uniform float dt;
uniform float refLog2;
uniform float strength;
uniform float minEv;
uniform float maxEv;
uniform float tauUp;
uniform float tauDown;
uniform float snap;
uniform float hold;
varying vec2 vUv;

float clipKeep(float d) {
  float t = clamp(d - 1.0, 0.0, 1.0);
  return 1.0 - t * t * (3.0 - 2.0 * t);
}

const int BLOCKS = ${BLOCKS_X * BLOCKS_Y};

void main() {
  // 블록 값은 한 번만 읽어 담아 두고 두 번 훑는다.
  float bl[BLOCKS];
  float bw[BLOCKS];
  float sw = 0.0;
  float sx = 0.0;
  float sxx = 0.0;
  for (int b = 0; b < BLOCKS; b++) {
    vec2 uv = (vec2(float(b % ${BLOCKS_X}), float(b / ${BLOCKS_X})) + 0.5) / vec2(${f(BLOCKS_X)}, ${f(BLOCKS_Y)});
    vec2 v = textureLod(meterMap, uv, ${f(BLOCK_LEVEL)}).rg;
    float w = max(v.y, 0.0);
    float l = w > 0.0 ? v.x / w : 0.0;
    bl[b] = l;
    bw[b] = w;
    sw += w;
    sx += w * l;
    sxx += w * l * l;
  }
  float mean = sx / max(sw, 1e-9);
  float band = ${f(CLIP_K)} * sqrt(max(sxx / max(sw, 1e-9) - mean * mean, 0.0)) + ${f(CLIP_PAD)};
  float kw = 0.0;
  float kx = 0.0;
  for (int b = 0; b < BLOCKS; b++) {
    float k = bw[b] * clipKeep(abs(bl[b] - mean) / band);
    kw += k;
    kx += k * bl[b];
  }
  float metered = kw > 1e-9 ? kx / kw : mean;
  float prev = texture2D(prevMap, vec2(0.5)).r;
  float target = clamp(strength * (refLog2 - metered), minEv, maxEv);
  float ev = prev;
  if (snap > 0.5) {
    ev = target;
  } else if (hold < 0.5 && dt > 0.0) {
    float tau = target > prev ? tauUp : tauDown;
    ev = tau > 0.0 ? target + (prev - target) * exp(-dt / tau) : target;
  }
  gl_FragColor = vec4(ev, metered, 0.0, 1.0);
}
`;

function material(name: string, fragmentShader: string, uniforms: Record<string, Uniform>): ShaderMaterial {
  return new ShaderMaterial({ name, vertexShader, fragmentShader, uniforms, blending: NoBlending, depthTest: false, depthWrite: false, toneMapped: false });
}

/**
 * 눈 적응(자동 노출)을 GPU 안에서 끝낸다: 톤매핑 전 HDR 화면(AO 뒤)을 64×32 측광 격자로 줄이고(밉맵이 블록 평균),
 * 1×1 텍스처에서 적응한 노출 보정(EV)을 마무리 효과가 바로 읽는다. CPU로 읽어 오지 않으므로 GPU를 기다리는 멈춤이 없다.
 * 화면 버퍼는 읽기만 한다(그리기: 적응 매 프레임 1회 + 측광 2프레임에 1회). 실수형 렌더 타깃을 못 쓰는 기기에서는 만들지 않는다(노출 고정).
 */
export class AutoExposurePass extends Pass {
  /** 설정·기본 노출·붙잡기(번개). 같은 식의 CPU 기준 모델이기도 하다. */
  readonly state = new AutoExposure();
  /** 이번 프레임 결과(1×1, R = 보정 EV, G = 측광 log2)가 바뀔 때 알려 줄 곳(마무리 효과의 유니폼). */
  output?: Uniform<Texture | null>;
  private readonly meterTarget: WebGLRenderTarget;
  private readonly evTargets: [WebGLRenderTarget, WebGLRenderTarget];
  private current = 0;
  private snap = true;
  private frame = 0;
  /** 측광(비싼 쪽)은 이만큼의 프레임마다 한 번. 적응(1×1)은 매 프레임 해서 노출 변화가 매끄럽다. */
  readonly meterInterval = 2;
  private sinceMeter = 0;
  private readonly meterMaterial: ShaderMaterial;
  private readonly adaptMaterial: ShaderMaterial;

  constructor() {
    super('AutoExposurePass');
    this.needsSwap = false;
    this.meterTarget = new WebGLRenderTarget(METER_W, METER_H, {
      type: HalfFloatType,
      format: RGBAFormat,
      depthBuffer: false,
      minFilter: LinearMipmapLinearFilter,
      magFilter: LinearFilter,
      generateMipmaps: true,
    });
    this.meterTarget.texture.name = 'AutoExposure.Meter';
    const ev = (): WebGLRenderTarget => {
      const t = new WebGLRenderTarget(1, 1, { type: FloatType, format: RGBAFormat, depthBuffer: false, minFilter: NearestFilter, magFilter: NearestFilter, generateMipmaps: false });
      t.texture.name = 'AutoExposure.EV';
      return t;
    };
    this.evTargets = [ev(), ev()];
    this.meterMaterial = material('AutoExposureMeter', meterShader, { inputBuffer: new Uniform(null), jitter: new Uniform(new Vector2(0.5, 0.5)) });
    this.adaptMaterial = material('AutoExposureAdapt', adaptShader, {
      meterMap: new Uniform(this.meterTarget.texture),
      prevMap: new Uniform(null),
      dt: new Uniform(0),
      refLog2: new Uniform(0),
      strength: new Uniform(0),
      minEv: new Uniform(0),
      maxEv: new Uniform(0),
      tauUp: new Uniform(1),
      tauDown: new Uniform(1),
      snap: new Uniform(1),
      hold: new Uniform(0),
    });
    this.fullscreenMaterial = this.meterMaterial;
  }

  /** 이 렌더러에서 쓸 수 있는지(실수형 렌더 타깃). */
  static supported(renderer: WebGLRenderer): boolean {
    return renderer.extensions.has('EXT_color_buffer_float');
  }

  /** 지금 노출 보정이 담긴 1×1 텍스처(R = EV). */
  get texture(): Texture {
    return this.evTargets[this.current]!.texture;
  }

  /** 조건이 바뀔 때: 기본 노출·설정을 바꾸고 다음 프레임에 적응 없이 바로 맞춘다. */
  configure(base: number, s: AutoExposureSettings): void {
    this.state.configure(base, s);
    this.snap = true;
  }

  override render(renderer: WebGLRenderer, inputBuffer: WebGLRenderTarget, _outputBuffer: WebGLRenderTarget, deltaTime = 0): void {
    // 1) 측광: 2프레임에 한 번(바로 맞출 때는 이번 프레임에). 칸 안 표본 위치는 R2 수열로 고르게 돈다.
    //    그린 뒤 three가 밉맵(블록 평균)을 만든다.
    if (this.snap || ++this.sinceMeter >= this.meterInterval) {
      this.sinceMeter = 0;
      this.frame++;
      const mu = this.meterMaterial.uniforms;
      (mu['jitter']!.value as Vector2).set((0.5 + this.frame * 0.7548776662) % 1, (0.5 + this.frame * 0.5698402909) % 1);
      mu['inputBuffer']!.value = inputBuffer.texture;
      this.fullscreenMaterial = this.meterMaterial;
      renderer.setRenderTarget(this.meterTarget);
      renderer.render(this.scene, this.camera);
    }

    // 2) 적응: 이전 보정 → 다음 보정(1×1 두 장을 번갈아 쓴다).
    const s = this.state.settings;
    const au = this.adaptMaterial.uniforms;
    const next = 1 - this.current;
    au['prevMap']!.value = this.evTargets[this.current]!.texture;
    au['dt']!.value = deltaTime;
    au['refLog2']!.value = s.refLog2;
    au['strength']!.value = s.strength;
    au['minEv']!.value = s.minEv;
    au['maxEv']!.value = s.maxEv;
    au['tauUp']!.value = s.tauUp;
    au['tauDown']!.value = s.tauDown;
    au['snap']!.value = this.snap ? 1 : 0;
    au['hold']!.value = this.state.hold ? 1 : 0;
    this.fullscreenMaterial = this.adaptMaterial;
    renderer.setRenderTarget(this.evTargets[next]!);
    renderer.render(this.scene, this.camera);
    this.current = next;
    this.snap = false;
    if (this.output) this.output.value = this.texture;
  }

  /** 시험·디버그용: GPU에서 지금 보정(EV)·측광값을 읽는다. GPU를 기다리므로 매 프레임 쓰지 말 것. */
  read(renderer: WebGLRenderer): { ev: number; metered: number; exposure: number } {
    const b = new Float32Array(4);
    renderer.readRenderTargetPixels(this.evTargets[this.current]!, 0, 0, 1, 1, b);
    return { ev: b[0]!, metered: b[1]!, exposure: this.state.base * 2 ** b[0]! };
  }

  override dispose(): void {
    this.meterTarget.dispose();
    for (const t of this.evTargets) t.dispose();
    this.meterMaterial.dispose();
    this.adaptMaterial.dispose();
  }
}
