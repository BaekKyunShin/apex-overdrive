import { BufferGeometry, Float32BufferAttribute, MeshStandardMaterial, Uint32BufferAttribute, Vector2 } from 'three';
import { ROAD_SSR_UNIFORMS, SSR_RECEIVER_GLSL, ssrAlphaGlsl, ssrRadianceGlsl } from '../core/ssrState';
import { photoTexture } from './trackMaterials';
import { patchMaterial } from '../core/materialPatch';

/** 높이 함수로 만든 격자 지면(도로 주변은 도로 높이에 맞춘다). */
export function buildTerrainGeometry(x0: number, z0: number, x1: number, z1: number, cell: number, heightAt: (x: number, z: number) => number): BufferGeometry {
  const nx = Math.ceil((x1 - x0) / cell) + 1;
  const nz = Math.ceil((z1 - z0) / cell) + 1;
  const pos = new Float32Array(nx * nz * 3);
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const x = x0 + i * cell;
      const z = z0 + j * cell;
      const o = (j * nx + i) * 3;
      pos[o] = x;
      pos[o + 1] = heightAt(x, z);
      pos[o + 2] = z;
    }
  }
  const idx = new Uint32Array((nx - 1) * (nz - 1) * 6);
  let k = 0;
  for (let j = 0; j < nz - 1; j++) {
    for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i;
      const b = a + 1;
      const c = a + nx;
      const d = c + 1;
      idx[k++] = a;
      idx[k++] = c;
      idx[k++] = b;
      idx[k++] = b;
      idx[k++] = c;
      idx[k++] = d;
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setIndex(new Uint32BufferAttribute(idx, 1));
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}

/** 포장 판석 텍스처 한 장이 덮는 길이(m) — Poly Haven concrete_pavement_02(1.8m). */
const PAVE_TILE = 1.8;

/**
 * 도시 바닥·해안 산책로: 실사 판석 포장(세계 좌표 uv, 1.8m 한 장) + 큰 얼룩(반복 무늬 깨기), 젖음(줄눈부터 물이 차
 * 어둡고 매끈해짐 — 비 오면 다른 노면처럼 화면 반사를 받는다)·눈. 노드 시험 환경에서는 사진 없이 단색.
 */
export function createPavementMaterial(): MeshStandardMaterial {
  const photo = typeof document !== 'undefined';
  const orm = photo ? photoTexture('paving', 'orm') : null;
  const m = new MeshStandardMaterial({
    // 사진이 누런 편이라 회색 쪽으로(보도·산책로 화강암 판석).
    color: 0xb4b8bc,
    map: photo ? photoTexture('paving', 'color') : null,
    normalMap: photo ? photoTexture('paving', 'normal') : null,
    normalScale: new Vector2(0.8, 0.8),
    roughnessMap: orm,
    aoMap: orm,
    aoMapIntensity: 0.6,
    roughness: 1,
    metalness: 0,
  });
  return patchMaterial(m, {
    key: 'apex-pavement',
    uniforms: { ...ROAD_SSR_UNIFORMS },
    vertexHeader: 'varying vec3 vPaveW;',
    vertexAfter: [
      [
        '#include <uv_vertex>',
        /* glsl */ `
// 세계 좌표 uv: 지형 격자와 안벽 뒤 보도(seawall)가 이음매 없이 같은 판석 무늬를 쓴다.
vec2 pWuv = (modelMatrix * vec4(position, 1.0)).xz / ${PAVE_TILE.toFixed(2)};
#ifdef USE_MAP
vMapUv = pWuv;
#endif
#ifdef USE_NORMALMAP
vNormalMapUv = pWuv;
#endif
#ifdef USE_ROUGHNESSMAP
vRoughnessMapUv = pWuv;
#endif
#ifdef USE_AOMAP
vAoMapUv = pWuv;
#endif
`,
      ],
      ['#include <begin_vertex>', 'vPaveW = (modelMatrix * vec4(position, 1.0)).xyz;'],
    ],
    fragmentHeader: /* glsl */ `
varying vec3 vPaveW;
${SSR_RECEIVER_GLSL}
float pHash(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float pNoise(vec2 p) { vec2 i = floor(p); vec2 f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(pHash(i), pHash(i + vec2(1.0, 0.0)), u.x), mix(pHash(i + vec2(0.0, 1.0)), pHash(i + vec2(1.0, 1.0)), u.x), u.y); }
`,
    fragmentAfter: [
      [
        '#include <map_fragment>',
        /* glsl */ `
vec2 pw = vPaveW.xz;
// 큰 얼룩(수십 m)·중간 얼룩: 판석 한 장(1.8m)의 반복이 멀리서 격자로 보이지 않게.
float stain = pNoise(pw * 0.05) * 0.5 + pNoise(pw * 0.21) * 0.3 + pNoise(pw * 0.9) * 0.2;
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15))), 0.45);
diffuseColor.rgb *= 0.8 + 0.34 * stain;
#ifdef USE_AOMAP
float pCav = clamp((0.92 - texture2D(aoMap, vAoMapUv).r) * 3.0, 0.0, 1.0);
#else
float pCav = 0.3;
#endif
// 젖음: 줄눈(AO 어두운 곳)부터 물이 차 어두워진다.
diffuseColor.rgb *= 1.0 - uWetness * (0.42 + 0.15 * pCav);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.89, 0.93), uSnow * (0.75 + 0.25 * stain));
// 반사 세기(물 덮임): 판석 면 0.45, 줄눈·패인 곳 0.85.
float pSsr = uWetness * mix(0.45, 0.85, pCav) * (1.0 - uSnow);
`,
      ],
      [
        '#include <roughnessmap_fragment>',
        'roughnessFactor = mix(roughnessFactor, mix(0.3, 0.12, pCav), uWetness);\nroughnessFactor = mix(roughnessFactor, 0.9, uSnow);',
      ],
      // 젖은 날: 환경 반사 대신 화면 반사(노면과 같은 약속).
      ['#include <lights_fragment_maps>', ssrRadianceGlsl('vPaveW')],
      ['#include <dithering_fragment>', ssrAlphaGlsl('pSsr')],
    ],
  });
}
