import {
  BoxGeometry,
  BufferGeometry,
  Euler,
  Float32BufferAttribute,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  MeshDepthMaterial,
  MeshStandardMaterial,
  Quaternion,
  Vector3,
  type Material,
} from 'three';
import { patchMaterial } from '../../core/materialPatch';
import { PROP_KIND, PROP_SHAPE, SHAPE_TRIANGLES, type RoofProp } from './rooftops';
import { ROOF_TEXTURE_GLSL, roofTextureUniforms } from './rooftopTextures';

/** 원기둥(옆면 + 원뿔 지붕, 바닥 없음). aCone = (방사 방향 x, z, 지붕 면?, 꼭짓점?) — 지붕 높이는 인스턴스마다 셰이더가 정한다. */
function roundGeometry(segments: number): BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  const cone: number[] = [];
  const at = (k: number): [number, number] => {
    const a = (k / segments) * Math.PI * 2;
    return [Math.cos(a), Math.sin(a)];
  };
  for (let k = 0; k < segments; k++) {
    const [c0, s0] = at(k);
    const [c1, s1] = at(k + 1);
    // 옆면(바깥에서 반시계)
    const side: [number, number, number, number, number][] = [
      [c0, 0, s0, c0, s0],
      [c0, 1, s0, c0, s0],
      [c1, 1, s1, c1, s1],
      [c0, 0, s0, c0, s0],
      [c1, 1, s1, c1, s1],
      [c1, 0, s1, c1, s1],
    ];
    for (const [x, y, z, nx, nz] of side) {
      pos.push(x * 0.5, y, z * 0.5);
      nor.push(nx, 0, nz);
      cone.push(nx, nz, 0, 0);
    }
    // 지붕(원뿔 부채꼴): 꼭짓점은 면마다 따로(법선을 면 가운데 방향으로)
    const [cm, sm] = at(k + 0.5);
    pos.push(c0 * 0.5, 1, s0 * 0.5, 0, 1, 0, c1 * 0.5, 1, s1 * 0.5);
    nor.push(0, 1, 0, 0, 1, 0, 0, 1, 0);
    cone.push(c0, s0, 1, 0, cm, sm, 1, 1, c1, s1, 1, 0);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new Float32BufferAttribute(nor, 3));
  g.setAttribute('aCone', new Float32BufferAttribute(cone, 4));
  return g;
}

function boxGeometry(): BufferGeometry {
  const g = new BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  g.deleteAttribute('uv');
  g.setAttribute('aCone', new Float32BufferAttribute(new Float32Array(g.getAttribute('position').count * 4), 4));
  return g;
}

/** 원뿔 꼭짓점을 지붕 높이(미터)만큼 올린다(그림자 재질과 같이). */
const CONE_VERTEX = /* glsl */ `
float pCapU = aProp.z / max(length(instanceMatrix[1].xyz), 1e-4);
transformed.y += aCone.w * pCapU;
`;

const K = Object.entries(PROP_KIND)
  .map(([k, v]) => `#define K_${k.toUpperCase()} ${v}.0`)
  .join('\n');

const VERTEX_HEADER = /* glsl */ `
attribute vec4 aProp;
attribute vec4 aCone;
varying vec3 vPLocal;
varying vec3 vPN;
varying vec3 vPSize;
varying vec4 vProp;
`;

const NORMAL_VERTEX = /* glsl */ `
{
  float pCapN = aProp.z / max(length(instanceMatrix[1].xyz), 1e-4);
  if (aCone.z > 0.5) objectNormal = normalize(vec3(aCone.x * pCapN, 0.5, aCone.y * pCapN));
}
`;

const VERTEX = /* glsl */ `
${CONE_VERTEX}
vPSize = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
vPLocal = transformed * vPSize;
vPN = objectNormal;
vProp = aProp;
`;

const FRAGMENT_HEADER = /* glsl */ `
${K}
${ROOF_TEXTURE_GLSL}
varying vec3 vPLocal;
varying vec3 vPN;
varying vec3 vPSize;
varying vec4 vProp;
float pHash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
// 화면 미분으로 만든 접선 틀(텍스처 좌표가 면마다 달라도 노멀맵이 맞게).
mat3 pFrame(vec3 N, vec3 p, vec2 uv) {
  vec3 dp1 = dFdx(p);
  vec3 dp2 = dFdy(p);
  vec2 duv1 = dFdx(uv);
  vec2 duv2 = dFdy(uv);
  vec3 dp2perp = cross(dp2, N);
  vec3 dp1perp = cross(N, dp1);
  vec3 T = dp2perp * duv1.x + dp1perp * duv2.x;
  vec3 B = dp2perp * duv1.y + dp1perp * duv2.y;
  float invmax = inversesqrt(max(max(dot(T, T), dot(B, B)), 1e-12));
  return mat3(T * invmax, B * invmax, N);
}
`;

/** 종류마다 재질(사진 텍스처 층·색·거칠기)과 무늬(공조기 팬, 헬기장 H, 태양광 셀, 줄무늬 차양 등). */
const COLOR = /* glsl */ `
float pKind = floor(vProp.x + 0.5);
float pSeed = vProp.y;
vec3 pN = normalize(vPN);
vec3 pL = vPLocal;
float pTop = step(0.5, pN.y);
float pBottom = step(pN.y, -0.5);
bool pRoundS = pKind == K_TANK || pKind == K_COOLER || pKind == K_VENT || pKind == K_MAST || pKind == K_BEACON;
float pAround = atan(pL.z, pL.x) * vPSize.x * 0.5;
vec2 pUv = pTop + pBottom > 0.5 ? pL.xz : pRoundS ? vec2(pAround, pL.y) : abs(pN.x) > abs(pN.z) ? vec2(pL.z, pL.y) : vec2(pL.x, pL.y);
float pLayer = RL_METAL;
float pScale = 0.5;
vec3 pAlb = vec3(0.6);
float pRough = 0.55;
float pMetal = 0.0;
float pNs = 0.6;
float pTex = 1.0;
vec3 pEmit = vec3(0.0);
float pR = length(pL.xz);
if (pKind == K_HVAC) {
  pAlb = mix(vec3(0.66, 0.67, 0.65), vec3(0.72, 0.69, 0.6), fract(pSeed * 7.0));
  pRough = 0.5;
  pMetal = 0.25;
  pScale = 0.6;
  if (pTop > 0.5) {
    // 윗면 팬 1~2개: 어두운 원 + 날개 + 테두리
    bool alongX = vPSize.x > vPSize.z;
    float longS = max(vPSize.x, vPSize.z);
    float shortS = min(vPSize.x, vPSize.z);
    bool two = longS > 1.8 * shortS || longS > 2.6;
    vec2 q = pL.xz;
    if (two) {
      if (alongX) q.x = abs(q.x) - vPSize.x * 0.25; else q.y = abs(q.y) - vPSize.z * 0.25;
    }
    float fr = min(two ? longS * 0.5 : longS, shortS) * 0.36;
    float d = length(q);
    float blade = step(0.5, fract(atan(q.y, q.x) * 0.95 + pSeed * 7.0));
    float disc = 1.0 - smoothstep(fr - 0.03, fr, d);
    pAlb = mix(pAlb, mix(vec3(0.06), vec3(0.16), blade * step(fr * 0.25, d)), disc);
    pAlb = mix(pAlb, vec3(0.32), (1.0 - smoothstep(0.015, 0.04, abs(d - fr))) );
  } else if (pBottom < 0.5) {
    // 옆면: 위쪽 루버(가는 가로 줄) + 패널 이음매
    float halfW = abs(pN.x) > abs(pN.z) ? vPSize.z * 0.5 : vPSize.x * 0.5;
    float lou = step(vPSize.y * 0.45, pL.y) * step(pL.y, vPSize.y - 0.12) * step(abs(pUv.x), halfW - 0.12);
    pAlb *= 1.0 - lou * 0.45 * step(0.5, fract(pL.y / 0.06));
    pAlb *= 1.0 - 0.35 * (1.0 - smoothstep(0.01, 0.025, abs(fract(pUv.x / 1.1 + 0.5) - 0.5) * 1.1));
    pAlb *= 0.75 + 0.25 * smoothstep(0.0, 0.4, pL.y);
  }
} else if (pKind == K_HOUSING) {
  pLayer = RL_CONCRETE;
  pScale = 0.45;
  pAlb = mix(vec3(0.78, 0.76, 0.72), vec3(0.62, 0.62, 0.62), fract(pSeed * 5.0)) * 1.15;
  pRough = 0.85;
  if (pTop > 0.5) {
    pLayer = RL_ROOF;
    pAlb = vec3(0.75);
  } else if (pN.z > 0.5) {
    // 문 + 문 위 등
    float door = step(abs(pL.x), 0.48) * step(pL.y, 2.1);
    float frame = door * (1.0 - step(abs(pL.x), 0.42) * step(pL.y, 2.04));
    pAlb = mix(pAlb, mix(vec3(0.16, 0.17, 0.18), vec3(0.3), frame), door);
    pMetal = door * 0.6;
    float lamp = step(abs(pL.x), 0.1) * step(2.25, pL.y) * step(pL.y, 2.38);
    pAlb = mix(pAlb, vec3(0.9), lamp);
    pEmit += vec3(1.0, 0.8, 0.55) * lamp * uWindowLights * 4.0;
  } else if (pN.x > 0.5) {
    // 환기 루버
    float lv = step(abs(pL.z), 0.45) * step(abs(pL.y - vPSize.y * 0.62), 0.3);
    pAlb = mix(pAlb, vec3(0.35) * (0.7 + 0.3 * step(0.5, fract(pL.y / 0.07))), lv);
  }
  pAlb *= 0.8 + 0.2 * smoothstep(0.0, 0.6, pL.y);
} else if (pKind == K_STEEL) {
  pAlb = mix(vec3(0.2, 0.21, 0.22), vec3(0.26, 0.14, 0.09), step(0.55, fract(pSeed * 3.0)));
  pRough = 0.5;
  pMetal = 0.5;
} else if (pKind == K_TANK) {
  pLayer = RL_WOOD;
  pAlb = vec3(0.72, 0.64, 0.56);
  pRough = 0.85;
  pScale = 0.8;
  if (pTop > 0.5) {
    // 원뿔 지붕: 어두운 널판 + 꼭대기 장식
    pAlb = vec3(0.3, 0.26, 0.22);
    pUv = vec2(atan(pL.z, pL.x) * 0.8, pR);
  } else {
    pUv = vec2(pL.y, pAround);
    float hoop = 1.0 - smoothstep(0.018, 0.04, abs(fract(pL.y / 0.55) - 0.5) * 0.55);
    pAlb = mix(pAlb, vec3(0.1, 0.09, 0.08), hoop);
    pMetal = hoop * 0.5;
    pAlb *= 0.75 + 0.25 * smoothstep(0.0, 1.2, pL.y);
  }
} else if (pKind == K_COOLER) {
  pLayer = RL_CORRUGATED;
  pScale = 0.7;
  pAlb = mix(vec3(0.6, 0.64, 0.66), vec3(0.72, 0.72, 0.7), fract(pSeed * 3.0));
  pRough = 0.45;
  pMetal = 0.6;
  if (pTop > 0.5) {
    float fr = vPSize.x * 0.42;
    float blade = step(0.5, fract(atan(pL.z, pL.x) * 0.95 + pSeed * 5.0));
    float disc = 1.0 - smoothstep(fr - 0.04, fr, pR);
    pAlb = mix(pAlb * 0.8, mix(vec3(0.05), vec3(0.14), blade * step(fr * 0.22, pR)), disc);
    pTex = 0.0;
  }
} else if (pKind == K_VENT) {
  pAlb = vec3(0.62, 0.64, 0.66);
  pRough = 0.35;
  pMetal = 0.85;
} else if (pKind == K_MAST) {
  float bands = step(0.5, fract(pSeed * 3.7));
  pAlb = mix(vec3(0.55, 0.56, 0.58), mix(vec3(0.6, 0.06, 0.04), vec3(0.85), step(0.5, fract(pL.y / 3.0))), bands);
  pRough = 0.45;
  pMetal = 0.6 * (1.0 - bands);
} else if (pKind == K_BEACON) {
  pAlb = vec3(0.5, 0.05, 0.04);
  pTex = 0.0;
  float blink = 0.55 + 0.45 * sin(uTime * 2.2 + pSeed * 40.0);
  pEmit = vec3(1.0, 0.06, 0.03) * (0.6 + uWindowLights * 9.0 * blink);
} else if (pKind == K_HELIPAD) {
  pLayer = RL_CONCRETE;
  pAlb = vec3(0.32, 0.34, 0.33);
  pRough = 0.8;
  if (pTop > 0.5) {
    vec2 q = pL.xz;
    float hh = min(vPSize.x, vPSize.z) * 0.5;
    float edge = hh - max(abs(q.x), abs(q.y));
    float ring = 1.0 - smoothstep(0.22, 0.3, abs(pR - hh * 0.68));
    float hx = step(abs(abs(q.x) - hh * 0.16), hh * 0.045) * step(abs(q.y), hh * 0.27);
    float hy = step(abs(q.x), hh * 0.16) * step(abs(q.y), hh * 0.04);
    float border = step(edge, 0.35) * step(0.05, edge);
    vec3 paint = mix(vec3(0.85, 0.85, 0.82), vec3(0.9, 0.72, 0.1), step(0.5, fract(pSeed * 9.0)));
    pAlb = mix(pAlb, paint, max(max(ring, max(hx, hy)), border));
    // 가장자리 초록 등(밤)
    float lamp = step(edge, 0.25) * (1.0 - smoothstep(0.08, 0.14, abs(fract((q.x + q.y) / 1.6) - 0.5) * 1.6));
    pEmit += vec3(0.1, 1.0, 0.25) * lamp * uWindowLights * 5.0;
  } else {
    pAlb = vec3(0.2);
    pMetal = 0.5;
  }
} else if (pKind == K_SOLAR) {
  pTex = 0.0;
  if (pTop > 0.5) {
    vec2 c = vec2(fract(pL.x / 0.165), fract((pL.z + vPSize.z * 0.5) / 0.283));
    float cellL = 1.0 - step(0.06, min(min(c.x, 1.0 - c.x), min(c.y, 1.0 - c.y)));
    float panel = 1.0 - smoothstep(0.012, 0.03, abs(fract(pL.x / 1.0 + 0.5) - 0.5));
    pAlb = mix(vec3(0.025, 0.04, 0.09), vec3(0.06, 0.07, 0.1), cellL * 0.5);
    pAlb = mix(pAlb, vec3(0.6), panel);
    pRough = mix(0.12, 0.4, panel);
    pMetal = panel * 0.8;
  } else {
    pAlb = vec3(0.55);
    pMetal = 0.8;
    pRough = 0.4;
  }
} else if (pKind == K_PLANTER) {
  bool woodBox = fract(pSeed * 5.0) < 0.6;
  pLayer = woodBox ? RL_WOOD : RL_CONCRETE;
  pAlb = woodBox ? vec3(0.5, 0.38, 0.28) : vec3(0.7);
  pRough = 0.85;
  if (pTop > 0.5) {
    pLayer = RL_GRASS;
    pScale = 0.9;
    float rim = 1.0 - step(0.09, min(vPSize.x * 0.5 - abs(pL.x), vPSize.z * 0.5 - abs(pL.z)));
    pAlb = mix(vec3(0.75, 0.85, 0.7) * mix(0.8, 1.15, pHash(floor(pL.xz * 2.0) + pSeed)), woodBox ? vec3(0.4, 0.3, 0.22) : vec3(0.6), rim);
    pNs = 1.0;
  }
} else if (pKind == K_SKYLIGHT) {
  pAlb = vec3(0.5);
  pMetal = 0.7;
  pRough = 0.4;
  if (pTop > 0.5) {
    float mull = 1.0 - smoothstep(0.02, 0.045, abs(fract(max(pL.x, pL.z) / 1.2 + 0.5) - 0.5) * 1.2);
    float rim = 1.0 - step(0.08, min(vPSize.x * 0.5 - abs(pL.x), vPSize.z * 0.5 - abs(pL.z)));
    float frame = max(mull, rim);
    pAlb = mix(vec3(0.03, 0.04, 0.05), vec3(0.5), frame);
    pRough = mix(0.06, 0.4, frame);
    pMetal = mix(0.2, 0.7, frame);
    pTex = frame;
    pEmit += vec3(1.0, 0.85, 0.65) * (1.0 - frame) * uWindowLights * 0.35 * step(0.4, fract(pSeed * 7.0));
  }
} else if (pKind == K_AWNING) {
  pLayer = RL_CORRUGATED;
  pTex = 0.0;
  float ci = floor(fract(pSeed * 7.31) * 10.0);
  vec3 cloth = ci < 1.0 ? vec3(0.05, 0.2, 0.11) : ci < 2.0 ? vec3(0.32, 0.035, 0.05) : ci < 3.0 ? vec3(0.035, 0.06, 0.17) : ci < 4.0 ? vec3(0.025) : ci < 5.0 ? vec3(0.5, 0.17, 0.07) : ci < 6.0 ? vec3(0.55, 0.38, 0.05) : ci < 7.0 ? vec3(0.1, 0.1, 0.11) : ci < 8.0 ? vec3(0.7, 0.65, 0.55) : ci < 9.0 ? vec3(0.02, 0.25, 0.26) : vec3(0.5, 0.04, 0.04);
  float stripes = step(0.55, fract(pSeed * 3.97)) * step(ci, 7.5);
  float st = step(0.5, fract(pL.x / 0.5 + 0.25));
  pAlb = mix(cloth, vec3(0.8, 0.78, 0.72), stripes * st);
  // 천 결·주름(앞쪽으로 갈수록 처짐 그늘)
  pAlb *= 0.88 + 0.12 * pHash(floor(pL.xz * vec2(18.0, 3.0)));
  pAlb *= mix(1.0, 0.55, pBottom);
  pAlb *= 1.0 - 0.25 * smoothstep(vPSize.z * 0.3, vPSize.z * 0.5, pL.z) * (1.0 - pBottom);
  pRough = 0.88;
} else if (pKind == K_DUCT) {
  // 아연 도금 덕트: 1.2m마다 이음 띠, 윗면은 살짝 밝게
  pAlb = vec3(0.6, 0.62, 0.63) * mix(0.85, 1.05, pTop);
  pRough = 0.38;
  pMetal = 0.75;
  pScale = 0.8;
  float along = vPSize.x > vPSize.z ? pL.x : pL.z;
  pAlb *= 1.0 - 0.3 * (1.0 - smoothstep(0.02, 0.05, abs(fract(along / 1.2 + 0.5) - 0.5) * 1.2));
} else if (pKind == K_DECK) {
  pLayer = RL_WOOD;
  pScale = 0.9;
  pAlb = vec3(0.62, 0.48, 0.36);
  pRough = 0.75;
}
// 사진 텍스처(층별) + 눈·젖음
vec3 pOrm = vec3(1.0, pRough, pMetal);
vec2 pUvT = pUv * pScale + pSeed * 13.0;
vec2 pDx = dFdx(pUvT);
vec2 pDy = dFdy(pUvT);
if (uRoofReady > 0.5 && pTex > 0.0) {
  vec3 tc = textureGrad(uRoofColor, vec3(pUvT, pLayer), pDx, pDy).rgb;
  pOrm = textureGrad(uRoofOrm, vec3(pUvT, pLayer), pDx, pDy).rgb;
  float lum = dot(tc, vec3(0.299, 0.587, 0.114));
  // 금속·콘크리트는 사진 명암만, 나무·풀·자갈은 사진 색을 그대로 쓴다.
  vec3 detail = (pLayer == RL_WOOD || pLayer == RL_GRASS || pLayer == RL_ROOF) ? tc * 1.6 : vec3(lum / 0.55);
  pAlb = mix(pAlb, pAlb * detail, pTex);
  pRough = mix(pRough, clamp(pOrm.g * 1.1, 0.2, 1.0), pTex * 0.6);
  pAlb *= mix(1.0, pOrm.r, 0.6 * pTex);
}
pAlb = mix(pAlb, vec3(0.86, 0.89, 0.93), uSnow * pTop * (pKind == K_BEACON ? 0.0 : 1.0));
pAlb *= 1.0 - uWetness * 0.25;
diffuseColor.rgb = pAlb;
`;

const ROUGHNESS = /* glsl */ `
roughnessFactor = mix(pRough, min(pRough, 0.25), uWetness * 0.7);
`;

const METALNESS = /* glsl */ `
metalnessFactor = pMetal;
`;

const NORMAL = /* glsl */ `
mat3 pTbn = pFrame(normal, -vViewPosition, pUvT);
if (uRoofReady > 0.5 && pTex > 0.0) {
  vec3 tn = textureGrad(uRoofNormal, vec3(pUvT, pLayer), pDx, pDy).xyz * 2.0 - 1.0;
  tn.xy *= pNs * pTex;
  normal = normalize(pTbn * tn);
}
`;

const EMISSIVE = /* glsl */ `
totalEmissiveRadiance += pEmit;
`;

function createPropMaterial(): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ color: 0xffffff, roughness: 0.6, metalness: 0 });
  return patchMaterial(m, {
    key: 'apex-roofprops',
    uniforms: { ...roofTextureUniforms() },
    vertexHeader: VERTEX_HEADER,
    fragmentHeader: FRAGMENT_HEADER,
    vertexAfter: [
      ['#include <beginnormal_vertex>', NORMAL_VERTEX],
      ['#include <begin_vertex>', VERTEX],
    ],
    fragmentAfter: [
      ['#include <color_fragment>', COLOR],
      ['#include <roughnessmap_fragment>', ROUGHNESS],
      ['#include <metalnessmap_fragment>', METALNESS],
      ['#include <normal_fragment_maps>', NORMAL],
      ['#include <emissivemap_fragment>', EMISSIVE],
    ],
  });
}

function createConeDepthMaterial(): MeshDepthMaterial {
  const m = new MeshDepthMaterial();
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = 'attribute vec4 aProp;\nattribute vec4 aCone;\n' + shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\n${CONE_VERTEX}`);
  };
  m.customProgramCacheKey = () => 'apex-roofprops-depth';
  return m;
}

export interface RoofPropMeshes {
  /** 상자(그림자 O) / 원기둥(그림자 O) / 가는 원기둥(그림자 X). */
  meshes: { mesh: InstancedMesh; cast: boolean }[];
  /** 그려지는 삼각형 수(그림자 패스 제외). */
  triangles: number;
  dispose(): void;
}

const m4 = new Matrix4();
const q = new Quaternion();
const e = new Euler(0, 0, 0, 'YXZ');
const pv = new Vector3();
const sv = new Vector3();

/** 옥상 설비·상가 차양 목록 → 모양별 인스턴스 메시 3개(재질 하나 공유). */
export function buildRoofProps(props: readonly RoofProp[]): RoofPropMeshes {
  const material = createPropMaterial();
  const extra: Material[] = [material];
  const shapes = [
    { shape: PROP_SHAPE.box, geo: boxGeometry(), cast: true },
    { shape: PROP_SHAPE.round, geo: roundGeometry(12), cast: true },
    { shape: PROP_SHAPE.thin, geo: roundGeometry(6), cast: false },
  ];
  const meshes: { mesh: InstancedMesh; cast: boolean }[] = [];
  let triangles = 0;
  for (const s of shapes) {
    const list = props.filter((p) => p.shape === s.shape);
    if (list.length === 0) {
      s.geo.dispose();
      continue;
    }
    const mesh = new InstancedMesh(s.geo, material, list.length);
    const attr = new Float32Array(list.length * 4);
    list.forEach((p, i) => {
      e.set(p.tilt, p.yaw, 0, 'YXZ');
      q.setFromEuler(e);
      m4.compose(pv.set(p.x, p.y, p.z), q, sv.set(p.sx, p.sy, p.sz));
      mesh.setMatrixAt(i, m4);
      attr.set([p.kind, p.seed, p.cap, 0], i * 4);
    });
    s.geo.setAttribute('aProp', new InstancedBufferAttribute(attr, 4));
    if (s.shape !== PROP_SHAPE.box) {
      const depth = createConeDepthMaterial();
      mesh.customDepthMaterial = depth;
      extra.push(depth);
    }
    mesh.computeBoundingSphere();
    mesh.name = `roofProps:${s.shape}`;
    meshes.push({ mesh, cast: s.cast });
    triangles += list.length * SHAPE_TRIANGLES[s.shape]!;
  }
  return {
    meshes,
    triangles,
    dispose() {
      for (const m of meshes) m.mesh.geometry.dispose();
      for (const m of extra) m.dispose();
    },
  };
}
