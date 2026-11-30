import { BufferGeometry, Color, CustomBlending, Float32BufferAttribute, MeshStandardMaterial, OneFactor, Points, ShaderMaterial, ZeroFactor, type FogExp2 } from 'three';
import { GLOBAL_UNIFORMS, patchMaterial } from '../../core/materialPatch';
import { glf } from '../../water/waves';
import type { BuildingSpot } from './cityPlan';
import { GLASS_TYPES } from './windowRooms';

/**
 * 먼 스카이라인(도심 바깥 고리 0.9~1.9km, 만 건너편 2.6~3.4km) 전용 재질.
 * 가까운 건물 재질(실사 외벽·실내 매핑)은 이 거리에서 모두 평균돼 안개에 묻혀 무늬 없는 상자가 되므로,
 * 먼 거리에서 읽히는 것만 계산한다: 판·층마다 다른 외벽색, 창 격자(칸이 화면 픽셀보다 작아지면 평균 + 덩어리 얼룩),
 * 코팅 유리의 하늘 반사, 밤 창 불빛(칸마다 켜짐/꺼짐 — 가까운 건물과 같은 점유율 규칙), 꼭대기 항공 장애등(빨강, 깜빡임).
 * 안개는 거리 배수(APEX_FOG_SCALE)로 줄여 대기 원근은 남기되 3km에서도 형체가 보이게 한다(비 오는 날은 그래도 사라진다).
 * 셰이더 하나(만들 때 고정), 밤·낮은 전역 유니폼 세기(uWindowLights)만.
 */

/** 먼 스카이라인 안개 거리 배수: 맑은 낮 3km에서 안개 ≈ 0.53(기본이면 0.999로 하얗게 묻힌다), 비 오면 0.97. */
export const skylineFogScale = 0.32;

/** 항공 장애등: 꼭대기 높이(m) 이상인 건물에, 지붕 위 이만큼 띄워. */
export const AVIATION = { minTop: 100, above: 1.5 } as const;

export interface AviationLight {
  x: number;
  y: number;
  z: number;
  /** 깜빡임 위상(0~1). */
  phase: number;
}

/** 높은 건물 지붕 가운데 위에 하나씩(셋백 왕관이 가운데라 공중에 뜨지 않는다). */
export function aviationLights(spots: readonly BuildingSpot[]): AviationLight[] {
  return spots
    .filter((s) => s.y + s.h >= AVIATION.minTop)
    .map((s) => {
      const p = s.seed * 13.37;
      return { x: s.x, y: s.y + s.h + AVIATION.above, z: s.z, phase: p - Math.floor(p) };
    });
}

const HASH = /* glsl */ `
float skHash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
`;

/** 유리 종류(windowRooms.GLASS_TYPES 순서)별 정면 반사 색 — 멀리서 보이는 유리 색. */
const GLASS_F0 = `vec3 skGlassF0(float k) {
${GLASS_TYPES.map((g, i) => `  if (k < ${glf(i + 0.5)}) return vec3(${g.f0.map((v) => glf(v)).join(', ')});`).join('\n')}
  return vec3(0.1);
}
`;

export function createSkylineMaterial(): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, metalness: 0 });
  m.defines = { APEX_FOG_SCALE: glf(skylineFogScale) };
  return patchMaterial(m, {
    key: 'apex-skyline',
    vertexHeader: /* glsl */ `
attribute vec4 aStyle;
attribute vec3 aTint;
attribute vec4 aGlass;
varying vec3 vSkL;
varying vec3 vSkN;
varying vec4 vSkStyle;
varying vec3 vSkTint;
varying vec4 vSkGlass;
`,
    vertexAfter: [
      [
        '#include <begin_vertex>',
        /* glsl */ `
vec3 skSize = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
vSkL = position * skSize;
vSkN = normal;
vSkStyle = aStyle;
vSkTint = aTint;
vSkGlass = aGlass;
`,
      ],
    ],
    fragmentHeader:
      HASH +
      GLASS_F0 +
      /* glsl */ `
varying vec3 vSkL;
varying vec3 vSkN;
varying vec4 vSkStyle;
varying vec3 vSkTint;
varying vec4 vSkGlass;
`,
    fragmentAfter: [
      [
        '#include <color_fragment>',
        /* glsl */ `
bool skRoof = vSkN.y > 0.5;
float skSeed = vSkStyle.y;
bool skCurtain = vSkStyle.x < 0.5;
float skU = abs(vSkN.x) > 0.5 ? vSkL.z : vSkL.x;
float skBay = (skCurtain ? 1.6 : 2.8) + 1.6 * fract(skSeed * 31.7);
float skFloorH = max(vSkStyle.z, 3.0);
vec2 skCell = vec2(skU / skBay, vSkL.y / skFloorH);
vec2 skFw = fwidth(skCell) + 1e-4;
// 칸이 화면 2픽셀보다 작아지면 평균으로(멀리서 줄무늬가 깜빡이지 않게).
float skFine = 1.0 - smoothstep(0.35, 0.8, max(skFw.x, skFw.y));
vec2 skF = fract(skCell);
vec4 skBox = skCurtain ? vec4(0.06, 0.94, 0.1, 0.9) : vec4(0.2, 0.8, 0.3, 0.82);
float skWx = smoothstep(skBox.x - skFw.x, skBox.x + skFw.x, skF.x) * (1.0 - smoothstep(skBox.y - skFw.x, skBox.y + skFw.x, skF.x));
float skWy = smoothstep(skBox.z - skFw.y, skBox.z + skFw.y, skF.y) * (1.0 - smoothstep(skBox.w - skFw.y, skBox.w + skFw.y, skF.y));
float skAvg = (skBox.y - skBox.x) * (skBox.w - skBox.z);
float skWin = skRoof ? 0.0 : mix(skAvg, skWx * skWy, skFine);
// 판(6칸)·층 무리(8층)마다 밝기·색이 조금씩 다르다(멀리서 건물 면이 한 색 판으로 보이지 않게).
float skBlock = skHash(floor(skCell / vec2(6.0, 8.0)) + skSeed * 17.0);
vec3 skWall = vSkTint * (0.7 + 0.6 * fract(skSeed * 7.13)) * (0.88 + 0.24 * skBlock);
vec3 skGlass = skGlassF0(vSkGlass.x) * (1.2 + 0.6 * skBlock);
vec3 skRoofC = vec3(0.3, 0.3, 0.29) * (0.8 + 0.4 * fract(skSeed * 3.1));
diffuseColor.rgb = skRoof ? skRoofC : mix(skWall, skGlass, skWin);
`,
      ],
      // 유리: 매끈하고 코팅 반사색(금속처럼 반사색 = 바탕색)으로 하늘을 비춘다. 벽·지붕은 거칠다.
      ['#include <roughnessmap_fragment>', 'roughnessFactor = mix(0.85, skCurtain ? 0.1 : 0.2, skWin);'],
      ['#include <metalnessmap_fragment>', 'metalnessFactor = skWin * 0.85;'],
      [
        '#include <emissivemap_fragment>',
        /* glsl */ `
// 밤 창 불빛: 칸마다 켜짐/꺼짐(건물 점유율), 층마다 통째로 꺼진 곳도 있다. 칸이 픽셀보다 작으면 평균 × 덩어리 얼룩.
float skOn = (0.08 + 0.36 * clamp(vSkGlass.z, 0.0, 1.0)) * uWindowLights;
vec2 skId = floor(skCell);
float skFloorOn = step(0.3, skHash(vec2(skId.y + 0.5, skSeed * 91.0)));
float skLit = step(skHash(skId + skSeed * 53.0), skOn) * skFloorOn;
// 멀어 칸이 안 보이면 평균. 네모 덩어리로 얼룩지지 않게 층마다(가로 띠) 켜진 비율이 다르고, 세로로는 3칸 무리마다 조금만 다르다.
float skRow = skHash(vec2(skId.y * 1.37 + 0.5, skSeed * 77.0));
float skCol = skHash(vec2(floor(skCell.x / 3.0) + skSeed * 13.0, 9.1));
float skLitAvg = skOn * skFloorOn * (0.15 + 1.3 * skRow * skRow) * (0.75 + 0.5 * skCol);
float skL = skRoof ? 0.0 : mix(skLitAvg * skAvg, skLit * skWx * skWy, skFine);
vec3 skLc = mix(vec3(1.0, 0.74, 0.46), vec3(0.82, 0.9, 1.0), step(0.55 + 0.35 * vSkGlass.w, skHash(skId * 1.7 + 3.0)));
// 밝은 불빛은 연무를 뚫는다: 안개에 묻히는 만큼 조금 키운다.
float skFogK = 0.0;
#if defined(USE_FOG) && defined(FOG_EXP2)
  float skFd = fogDensity * vFogDepth * APEX_FOG_SCALE;
  skFogK = 1.0 - exp(-skFd * skFd);
#endif
totalEmissiveRadiance += skLc * skL * 1.2 * (1.0 + 0.6 * skFogK);
`,
      ],
    ],
  });
}

/**
 * 항공 장애등(빨강, 0.6Hz로 깜빡임): 화면 크기 고정 점(멀어도 몇 픽셀). 해 질 녘·밤에만(uWindowLights).
 * 안개는 스카이라인과 같은 배수로 약하게, 빛을 더해(장면 값 수십) 블룸이 작은 빛 번짐을 만든다.
 */
export function buildAviationLights(lights: readonly AviationLight[]): { points: Points; dispose(): void } {
  const pos = new Float32Array(lights.length * 3);
  const phase = new Float32Array(lights.length);
  lights.forEach((l, i) => {
    pos.set([l.x, l.y, l.z], i * 3);
    phase[i] = l.phase;
  });
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('aPhase', new Float32BufferAttribute(phase, 1));
  g.computeBoundingSphere();
  const uniforms = {
    uTime: GLOBAL_UNIFORMS.uTime,
    uWindowLights: GLOBAL_UNIFORMS.uWindowLights,
    uFogDensity: { value: 0 },
    uFogColor: { value: new Color() },
    uPixel: { value: 1 },
  };
  const mat = new ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
attribute float aPhase;
uniform float uTime;
uniform float uWindowLights;
uniform float uFogDensity;
uniform float uPixel;
varying float vA;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  float ph = fract(uTime * 0.6 + aPhase);
  float blink = smoothstep(0.0, 0.05, ph) * (1.0 - smoothstep(0.4, 0.5, ph));
  float d = -mv.z * ${glf(skylineFogScale)} * uFogDensity;
  // 안개에 건물과 같이 묻힌다(짙은 안개·비에는 3km 밖 불빛만 떠 보이지 않게). 맑은 밤 3km ≈ 0.5.
  vA = blink * exp(-d * d) * smoothstep(0.05, 0.4, uWindowLights);
  gl_PointSize = 6.0 * uPixel;
}
`,
    fragmentShader: /* glsl */ `
varying float vA;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float a = exp(-dot(c, c) * 22.0) * vA;
  if (a < 0.002) discard;
  gl_FragColor = vec4(vec3(1.0, 0.05, 0.02) * a * 40.0, 1.0);
}
`,
    transparent: true,
    depthWrite: false,
    // 색은 더하고 알파는 그대로(장면 알파는 반사 표시에 쓴다).
    blending: CustomBlending,
    blendSrc: OneFactor,
    blendDst: OneFactor,
    blendSrcAlpha: ZeroFactor,
    blendDstAlpha: OneFactor,
  });
  const points = new Points(g, mat);
  points.name = 'aviation-lights';
  points.onBeforeRender = (renderer, scene) => {
    const fog = scene.fog as FogExp2 | null;
    uniforms.uFogDensity.value = fog && 'density' in fog ? fog.density : 0;
    uniforms.uPixel.value = renderer.getPixelRatio();
  };
  return {
    points,
    dispose() {
      g.dispose();
      mat.dispose();
    },
  };
}
