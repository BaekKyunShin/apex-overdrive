import { BufferGeometry, Color, DoubleSide, Float32BufferAttribute, MeshPhysicalMaterial } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { patchMaterial } from '../core/materialPatch';

/** 정점 PBR 무늬: 0 없음, 1 카본 직조, 2 타이어(트레드 홈·옆면), 3 브레이크 디스크. */
export const PATTERN = { none: 0, carbon: 1, tire: 2, disc: 3 } as const;

export interface PbrPaint {
  color: Color | number;
  roughness: number;
  metalness: number;
  clearcoat?: number;
  pattern?: number;
}

/** 지오메트리 전체에 같은 재질 값을 정점 속성으로 칠한다(여러 부품을 한 번에 그리려고). */
export function paint(geo: BufferGeometry, p: PbrPaint): BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.deleteAttribute('uv');
  g.deleteAttribute('uv1');
  const n = g.getAttribute('position').count;
  const c = p.color instanceof Color ? p.color : new Color(p.color);
  const col = new Float32Array(n * 3);
  const pbr = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    col[i * 3] = c.r;
    col[i * 3 + 1] = c.g;
    col[i * 3 + 2] = c.b;
    pbr[i * 4] = p.roughness;
    pbr[i * 4 + 1] = p.metalness;
    pbr[i * 4 + 2] = p.clearcoat ?? 0;
    pbr[i * 4 + 3] = p.pattern ?? 0;
  }
  g.setAttribute('color', new Float32BufferAttribute(col, 3));
  g.setAttribute('aPbr', new Float32BufferAttribute(pbr, 4));
  if (!g.getAttribute('normal')) g.computeVertexNormals();
  return g;
}

export function mergeParts(parts: BufferGeometry[]): BufferGeometry {
  const merged = mergeGeometries(parts, false);
  if (!merged) throw new Error('mergeParts: 속성이 맞지 않는 부품이 있다');
  merged.computeBoundingSphere();
  return merged;
}

const VERTEX_HEADER = /* glsl */ `
attribute vec4 aPbr;
varying vec4 vPbr;
varying vec3 vPartPos;
`;

const FRAGMENT_HEADER = /* glsl */ `
varying vec4 vPbr;
varying vec3 vPartPos;
float partWeave(vec2 p) {
  vec2 g = p * 95.0;
  vec2 c = floor(g);
  vec2 f = fract(g);
  float along = mod(c.x + c.y, 2.0) > 0.5 ? f.x : f.y;
  return 0.55 + 0.45 * sin(along * 3.14159);
}
`;

const COLOR = /* glsl */ `
float partPattern = floor(vPbr.w + 0.5);
if (partPattern == 1.0) {
  diffuseColor.rgb *= partWeave(vPartPos.xz + vPartPos.yy * 0.7);
} else if (partPattern == 2.0) {
  // 타이어(vPbr.z = 바깥 반지름): 트레드에 원주 홈, 옆면은 살짝 밝은 고무
  float r = length(vPartPos.yz);
  float tread = smoothstep(vPbr.z - 0.014, vPbr.z - 0.005, r);
  float groove = smoothstep(0.43, 0.47, abs(fract(vPartPos.x * 12.0 + 0.25) - 0.5));
  diffuseColor.rgb *= mix(1.25, 1.0 - 0.6 * groove, tread);
} else if (partPattern == 3.0) {
  float r = length(vPartPos.yz);
  float slots = smoothstep(0.9, 0.97, fract(atan(vPartPos.y, vPartPos.z) * 3.82 + r * 25.0));
  diffuseColor.rgb *= 1.0 - 0.5 * slots;
}
`;

/** 바퀴·윙·미러·디퓨저 등 작은 부품용: 색·거칠기·금속성·클리어코트를 정점 속성으로 받는다. */
export function createPartsMaterial(): MeshPhysicalMaterial {
  const m = new MeshPhysicalMaterial({ vertexColors: true, roughness: 1, metalness: 1, clearcoat: 1, clearcoatRoughness: 0.05, side: DoubleSide });
  return patchMaterial(m, {
    key: 'apex-car-parts',
    vertexHeader: VERTEX_HEADER,
    fragmentHeader: FRAGMENT_HEADER,
    vertexAfter: [['#include <begin_vertex>', 'vPbr = aPbr; vPartPos = position;']],
    fragmentAfter: [
      ['#include <color_fragment>', COLOR],
      ['#include <roughnessmap_fragment>', 'roughnessFactor = vPbr.x;'],
      ['#include <metalnessmap_fragment>', 'metalnessFactor = vPbr.y;'],
      ['#include <lights_physical_fragment>', '#ifdef USE_CLEARCOAT\n material.clearcoat = partPattern == 2.0 ? 0.0 : vPbr.z;\n#endif'],
    ],
  });
}
