import {
  CanvasTexture,
  Color,
  DataTexture,
  DoubleSide,
  MeshStandardMaterial,
  RGFormat,
  RepeatWrapping,
  SRGBColorSpace,
  TextureLoader,
  UnsignedByteType,
  Vector2,
  type Texture,
} from 'three';
import { patchMaterial } from '../core/materialPatch';
import { makeAsphaltTexture } from './textures';

/** 실사 텍스처(public/assets/textures). 그림이 오기 전에도 재질 구성이 같도록 바로 Texture를 만든다. */
export function photoTexture(key: string, map: 'color' | 'normal' | 'orm'): Texture {
  const t = new TextureLoader().load(`${import.meta.env.BASE_URL}assets/textures/${key}_${map}.jpg`);
  t.wrapS = RepeatWrapping;
  t.wrapT = RepeatWrapping;
  t.anisotropy = 8;
  if (map === 'color') t.colorSpace = SRGBColorSpace;
  return t;
}

const NOISE = /* glsl */ `
float rHash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float rNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(rHash(i), rHash(i + vec2(1.0, 0.0)), u.x), mix(rHash(i + vec2(0.0, 1.0)), rHash(i + vec2(1.0, 1.0)), u.x), u.y);
}
`;

export interface LampLayout {
  spacing: number;
  offset: number;
  /** 슬롯 k(진행거리 offset + k·spacing)에 가로등이 있는지. 짝수 k = 왼쪽, 홀수 = 오른쪽. */
  present: boolean[];
  /** 슬롯마다 도로 가장자리에서 가로등 머리까지 바깥쪽 거리(m, 0~10). */
  headOut: number[];
  height: number;
}

/**
 * 도로 노면: 아스팔트 결 + 큰 얼룩, 출발선 체크무늬·그리드 칸, 젖음(어두워짐·반사·웅덩이·빗방울 파문),
 * 눈(가장자리부터 쌓임), 밤 가로등 불빛 웅덩이(광원 대신 진행거리 기준으로 계산).
 */
export function createRoadMaterial(startS: number, lamps?: LampLayout): MeshStandardMaterial {
  // 실사 아스팔트(Poly Haven asphalt_track, 2m 한 장). 노드 테스트 환경에서는 계산 텍스처.
  const photo = typeof document !== 'undefined';
  const orm = photo ? photoTexture('asphalt', 'orm') : null;
  const m = new MeshStandardMaterial({
    map: photo ? photoTexture('asphalt', 'color') : makeAsphaltTexture(),
    normalMap: photo ? photoTexture('asphalt', 'normal') : null,
    normalScale: new Vector2(0.9, 0.9),
    roughnessMap: orm,
    aoMap: orm,
    aoMapIntensity: 0.6,
    roughness: 1,
    metalness: 0,
  });
  const present = lamps?.present ?? [false];
  const maskData = new Uint8Array(present.length * 2);
  present.forEach((p, k) => {
    maskData[k * 2] = p ? 255 : 0;
    maskData[k * 2 + 1] = Math.round(Math.min(10, Math.max(0, lamps?.headOut[k] ?? 1.4)) * 25.5);
  });
  const mask = new DataTexture(maskData, present.length, 1, RGFormat, UnsignedByteType);
  mask.needsUpdate = true;
  return patchMaterial(m, {
    key: 'apex-road',
    uniforms: {
      uStartS: { value: startS },
      uLampMask: { value: mask },
      uLampCount: { value: present.length },
      uLampSpacing: { value: lamps?.spacing ?? 1000 },
      uLampOffset: { value: lamps?.offset ?? 0 },
      uLampH: { value: lamps?.height ?? 8.7 },
      uLampColor: { value: new Color(1, 0.78, 0.52) },
    },
    vertexHeader: 'attribute vec3 aRoad;\nvarying vec3 vRoad;\nvarying vec3 vRoadW;',
    vertexAfter: [['#include <begin_vertex>', 'vRoad = aRoad; vRoadW = (modelMatrix * vec4(position, 1.0)).xyz;']],
    fragmentHeader:
      NOISE +
      /* glsl */ `
varying vec3 vRoad;
varying vec3 vRoadW;
uniform float uStartS;
uniform sampler2D uLampMask;
uniform float uLampCount;
uniform float uLampSpacing;
uniform float uLampOffset;
uniform float uLampH;
uniform vec3 uLampColor;
float lampPool(float s, float lat, float hw) {
  float sum = 0.0;
  float k0 = floor((s - uLampOffset) / uLampSpacing);
  for (int j = -1; j <= 2; j++) {
    float k = k0 + float(j);
    if (k < 0.0 || k >= uLampCount) continue;
    vec2 slot = texture2D(uLampMask, vec2((k + 0.5) / uLampCount, 0.5)).rg;
    float side = mod(k, 2.0) < 0.5 ? 1.0 : -1.0;
    float ds = s - (uLampOffset + k * uLampSpacing);
    float dl = lat - side * (hw + slot.g * 10.0);
    float on = slot.r;
    float d2 = ds * ds + dl * dl + uLampH * uLampH;
    sum += on * uLampH / (d2 * sqrt(d2));
  }
  return sum;
}
vec2 rippleGrad(vec2 p, float t) {
  vec2 g = vec2(0.0);
  for (int i = 0; i < 2; i++) {
    vec2 q = p * (1.7 + float(i) * 0.9) + float(i) * 7.3;
    vec2 c = floor(q);
    vec2 f = fract(q) - 0.5;
    float h = rHash(c);
    float ph = fract(t * 1.4 + h);
    float d = length(f);
    float ring = sin((d - ph * 0.45) * 55.0) * smoothstep(0.5, 0.0, d) * (1.0 - ph) * step(d, ph * 0.45 + 0.06);
    g += (f / max(d, 1e-3)) * ring;
  }
  return g * 0.3;
}
`,
    fragmentAfter: [
      [
        '#include <map_fragment>',
        /* glsl */ `
float rs = vRoad.x;
float rl = vRoad.y;
float rhw = vRoad.z;
vec2 rw = vRoadW.xz;
float big = rNoise(rw * 0.035) * 0.6 + rNoise(rw * 0.11) * 0.4;
diffuseColor.rgb *= 0.82 + 0.3 * big;
// 차선: 양쪽 가장자리 실선 + 가운데 점선(12m 주기)
float rLw = fwidth(rl) + 1e-4;
float rEdge = 1.0 - smoothstep(0.1 - rLw, 0.1 + rLw, abs(abs(rl) - (rhw - 0.55)));
float rCenter = (1.0 - smoothstep(0.075 - rLw, 0.075 + rLw, abs(rl))) * step(fract(rs / 12.0), 0.5);
float rPaint = max(rEdge, rCenter) * (0.7 + 0.3 * rNoise(rw * 2.3));
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.6, 0.6, 0.58), rPaint);
// 출발선(체크무늬)과 그리드 칸
float ds0 = rs - uStartS;
float chk = mod(floor(rl / 0.55) + floor(ds0 / 0.55), 2.0);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.03 + chk * 0.8), step(abs(ds0), 1.1) * step(abs(rl), rhw - 0.25));
for (int k = 0; k < 10; k++) {
  float sk = uStartS - 9.0 - float(k) * 8.0;
  float lk = (mod(float(k), 2.0) < 0.5 ? 1.0 : -1.0) * rhw * 0.42;
  float bar = step(abs(rs - sk), 0.09) * step(abs(rl - lk), 1.25);
  float legs = step(rs, sk) * step(sk - 1.6, rs) * step(abs(abs(rl - lk) - 1.2), 0.07);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.78), max(bar, legs));
}
// 젖음·웅덩이
float puddleN = rNoise(rw * 0.13) * 0.65 + rNoise(rw * 0.41) * 0.35;
float rPuddle = smoothstep(0.6, 0.7, puddleN) * uWetness;
diffuseColor.rgb *= mix(1.0, 0.48, uWetness) * mix(1.0, 0.65, rPuddle);
// 눈: 가장자리부터, 가운데는 바퀴 자국만 남는다
// 가운데 눈은 진행 방향으로 길게 늘어진 줄(바퀴가 지나간 자리는 비고 사이에만 남는다).
float rRut = smoothstep(0.42, 0.72, rNoise(vec2(rl * 1.4, rs * 0.06))) * (0.5 + 0.5 * rNoise(vec2(rl * 0.3, rs * 0.02)));
float rSnow = uSnow * (smoothstep(rhw - 3.2, rhw - 0.2, abs(rl)) * (0.6 + 0.4 * rNoise(rw * 0.7)) + 0.35 * rRut);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.82, 0.85, 0.9), clamp(rSnow, 0.0, 1.0));
`,
      ],
      [
        '#include <roughnessmap_fragment>',
        'roughnessFactor = mix(roughnessFactor, 0.55, rPaint); roughnessFactor = mix(roughnessFactor, 0.17, uWetness); roughnessFactor = mix(roughnessFactor, 0.035, rPuddle); roughnessFactor = mix(roughnessFactor, 0.9, clamp(rSnow, 0.0, 1.0));',
      ],
      [
        '#include <normal_fragment_maps>',
        /* glsl */ `
// 파문은 가까운 곳에서만(멀면 점 무늬로 깨진다).
float rNear = 1.0 - smoothstep(6.0, 22.0, length(vViewPosition));
if (rPuddle * rNear > 0.01) {
  vec2 rg = rippleGrad(rw, uTime) * rPuddle * rNear;
  vec3 nW = normalize(vec3(-rg.x, 1.0, -rg.y));
  normal = normalize(mix(normal, normalize((viewMatrix * vec4(nW, 0.0)).xyz), rPuddle * rNear));
}
`,
      ],
      ['#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * uLampColor * lampPool(rs, rl, rhw) * uStreetLights * 520.0;'],
    ],
  });
}

/** 런오프(포장 갓길): 정점 색 + 젖음. */
export function createRunoffMaterial(): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ vertexColors: true, roughness: 0.92 });
  return patchMaterial(m, {
    key: 'apex-runoff',
    fragmentAfter: [
      ['#include <color_fragment>', 'diffuseColor.rgb *= 1.0 - uWetness * 0.35; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.85, 0.88, 0.92), uSnow * 0.8);'],
      ['#include <roughnessmap_fragment>', 'roughnessFactor = mix(roughnessFactor, 0.35, uWetness);'],
    ],
  });
}

const SPONSORS: { text: string; bg: string; fg: string; accent?: string }[] = [
  { text: 'APEX', bg: '#e10b1f', fg: '#ffffff' },
  { text: 'NEON CORE', bg: '#0b0d12', fg: '#34e0ff' },
  { text: 'VOLTA', bg: '#f5f5f2', fg: '#101318', accent: '#ffc542' },
  { text: 'HELIX TYRES', bg: '#ffc800', fg: '#111111' },
  { text: 'KAIROS', bg: '#1a2a6c', fg: '#ffffff' },
  { text: 'ORBITAL', bg: '#111418', fg: '#ff2a3c' },
  { text: 'TURBO-X', bg: '#2fe07a', fg: '#0b0d12' },
  { text: 'SKYWAY', bg: '#ffffff', fg: '#1d4ed8' },
];

let bannerAtlas: Texture | undefined;

/** 방호벽 광고판 아틀라스: 2열 × 4행(가상의 후원사). */
export function makeBannerAtlas(): Texture {
  if (bannerAtlas) return bannerAtlas;
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  SPONSORS.forEach((sp, i) => {
    const x = (i % 2) * 512;
    const y = Math.floor(i / 2) * 128;
    ctx.fillStyle = sp.bg;
    ctx.fillRect(x, y, 512, 128);
    if (sp.accent) {
      ctx.fillStyle = sp.accent;
      ctx.fillRect(x, y + 104, 512, 24);
    }
    ctx.fillStyle = sp.fg;
    ctx.font = `italic 800 ${sp.text.length > 8 ? 66 : 80}px "Saira Variable", "Arial Black", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(sp.text, x + 256, y + 64);
  });
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  bannerAtlas = t;
  return t;
}

/** 콘크리트 방호벽: 안쪽 면은 12m마다 광고판, 윗면·아래는 콘크리트. */
export function createWallMaterial(): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ color: 0xc8cacc, roughness: 0.9 });
  const photo = typeof document !== 'undefined';
  return patchMaterial(m, {
    key: 'apex-wall',
    uniforms: { uBanner: { value: makeBannerAtlas() }, uConcrete: { value: photo ? photoTexture('concrete', 'color') : null }, uConcreteOn: { value: photo ? 1 : 0 } },
    vertexHeader: 'varying vec2 vWallUv;',
    vertexAfter: [['#include <begin_vertex>', 'vWallUv = uv;']],
    fragmentHeader: 'uniform sampler2D uBanner;\nuniform sampler2D uConcrete;\nuniform float uConcreteOn;\nvarying vec2 vWallUv;',
    fragmentAfter: [
      [
        '#include <color_fragment>',
        /* glsl */ `
float wb = floor(vWallUv.x);
float wu = fract(vWallUv.x);
float wh = fract(sin(wb * 12.9898 + 4.1) * 43758.5453);
float wt = floor(wh * 8.0);
vec2 wo = vec2(mod(wt, 2.0) * 0.5, 0.75 - floor(wt / 2.0) * 0.25);
float wIn = step(0.12, vWallUv.y) * step(vWallUv.y, 0.9) * step(0.015, wu) * step(wu, 0.985);
// 아틀라스 칸 경계에서 밉맵이 튀지 않게 연속 좌표의 미분으로 샘플링한다.
vec2 wBase = vec2(vWallUv.x * 0.5, vWallUv.y / 0.78 * 0.25);
vec3 wBanner = textureGrad(uBanner, wo + vec2(wu * 0.5, (vWallUv.y - 0.12) / 0.78 * 0.25), dFdx(wBase), dFdy(wBase)).rgb;
// 실사 콘크리트(벽 길이 12m = u 1, 텍스처 한 장 ≈ 2m)
vec3 wConcrete = uConcreteOn > 0.5 ? texture2D(uConcrete, vec2(vWallUv.x * 6.0, vWallUv.y * 0.48)).rgb * 1.25 : vec3(1.0);
diffuseColor.rgb = mix(diffuseColor.rgb * wConcrete * (0.92 + 0.08 * step(0.5, fract(vWallUv.x * 4.0))), wBanner, wIn);
diffuseColor.rgb *= 1.0 - uWetness * 0.25;
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.88, 0.9, 0.94), uSnow * step(vWallUv.y, -0.5));
`,
      ],
    ],
  });
}

let fenceTexture: Texture | undefined;

/** 철망 펜스 텍스처(4m 폭: 마름모 철망 + 기둥 + 위 가로대). */
export function makeFenceTexture(): Texture {
  if (fenceTexture) return fenceTexture;
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, c.width, c.height);
  ctx.strokeStyle = 'rgba(210,214,220,0.95)';
  ctx.lineWidth = 2;
  const step = 16;
  for (let k = -c.height; k < c.width + c.height; k += step) {
    ctx.beginPath();
    ctx.moveTo(k, 0);
    ctx.lineTo(k + c.height, c.height);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(k, c.height);
    ctx.lineTo(k + c.height, 0);
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(70,74,80,1)';
  ctx.fillRect(0, 0, 10, c.height);
  ctx.fillRect(0, 0, c.width, 8);
  ctx.fillRect(0, c.height - 6, c.width, 6);
  const t = new CanvasTexture(c);
  t.wrapS = RepeatWrapping;
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  fenceTexture = t;
  return t;
}

export function createFenceMaterial(): MeshStandardMaterial {
  return new MeshStandardMaterial({
    map: makeFenceTexture(),
    alphaTest: 0.35,
    alphaToCoverage: true,
    side: DoubleSide,
    roughness: 0.45,
    metalness: 0.6,
    color: 0xc8ccd2,
  });
}

