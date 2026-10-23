import { Effect, EffectAttribute } from 'postprocessing';
import { Uniform, Vector2 } from 'three';

/**
 * 속도감 효과: 화면 중심으로 모이는 방사형 블러 + 가장자리 색수차 + 속도선.
 * 다른 화면 픽셀을 읽는 컨볼루션 효과라 효과 패스 맨 앞에 온다. 세 세기가 모두 0이면 원본 그대로.
 */
const fragmentShader = /* glsl */ `
uniform float strength;
uniform float aberration;
uniform float lines;
uniform vec2 center;

float hash11(float p) {
  p = fract(p * 0.1031);
  p *= p + 33.33;
  p *= p + p;
  return fract(p);
}

void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  if (strength + aberration + lines < 0.0005) {
    outputColor = inputColor;
    return;
  }
  vec2 dir = uv - center;
  float dist = length(dir * vec2(aspect, 1.0));
  float mask = smoothstep(0.16, 0.8, dist);
  float amount = strength * 0.075 * mask;
  float ca = aberration * 0.006 * mask;
  vec3 col = vec3(0.0);
  for (int i = 0; i < 8; i++) {
    float s = 1.0 - amount * (float(i) / 7.0);
    vec2 p = center + dir * s;
    col.r += texture2D(inputBuffer, p + dir * ca).r;
    col.g += texture2D(inputBuffer, p).g;
    col.b += texture2D(inputBuffer, p - dir * ca).b;
  }
  col *= 0.125;

  if (lines > 0.0005) {
    // 각도 칸마다 일부만 선을 두고, 바깥으로 흘러가게 한다.
    float a = atan(dir.y, dir.x) * 0.15915494 + 0.5;
    float cell = floor(a * 180.0);
    float h = hash11(cell);
    float across = 1.0 - abs(fract(a * 180.0) - 0.5) * 2.0;
    float flow = fract(dist * 1.6 - time * (1.4 + h * 1.8) + h * 9.0);
    float streak = step(0.82, h) * pow(across, 6.0) * smoothstep(0.55, 0.95, flow) * smoothstep(0.32, 0.75, dist);
    col += vec3(0.85, 0.95, 1.0) * streak * lines * 1.4;
  }
  outputColor = vec4(col, inputColor.a);
}
`;

export class SpeedEffect extends Effect {
  constructor() {
    super('SpeedEffect', fragmentShader, {
      attributes: EffectAttribute.CONVOLUTION,
      uniforms: new Map<string, Uniform>([
        ['strength', new Uniform(0)],
        ['aberration', new Uniform(0)],
        ['lines', new Uniform(0)],
        ['center', new Uniform(new Vector2(0.5, 0.47))],
      ]),
    });
  }

  /** 0~1: 방사형 블러. */
  set strength(v: number) {
    this.uniforms.get('strength')!.value = v;
  }

  /** 0~1: 가장자리 색수차. */
  set aberration(v: number) {
    this.uniforms.get('aberration')!.value = v;
  }

  /** 0~1: 속도선. */
  set lines(v: number) {
    this.uniforms.get('lines')!.value = v;
  }
}
