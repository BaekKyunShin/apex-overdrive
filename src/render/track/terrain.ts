import { BufferGeometry, Float32BufferAttribute, Mesh, MeshStandardMaterial, PlaneGeometry, Uint32BufferAttribute } from 'three';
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

/** 도시 바닥: 큰 보도블록 줄눈 + 얼룩, 젖음·눈. */
export function createPavementMaterial(): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ color: 0x8c8d8f, roughness: 0.9 });
  return patchMaterial(m, {
    key: 'apex-pavement',
    vertexHeader: 'varying vec3 vPaveW;',
    vertexAfter: [['#include <begin_vertex>', 'vPaveW = (modelMatrix * vec4(position, 1.0)).xyz;']],
    fragmentHeader: /* glsl */ `
varying vec3 vPaveW;
float pHash(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float pNoise(vec2 p) { vec2 i = floor(p); vec2 f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(pHash(i), pHash(i + vec2(1.0, 0.0)), u.x), mix(pHash(i + vec2(0.0, 1.0)), pHash(i + vec2(1.0, 1.0)), u.x), u.y); }
`,
    fragmentAfter: [
      [
        '#include <color_fragment>',
        /* glsl */ `
vec2 pw = vPaveW.xz;
vec2 tile = abs(fract(pw / 2.4) - 0.5);
float joint = 1.0 - smoothstep(0.47, 0.49, max(tile.x, tile.y));
float pFar = smoothstep(0.08, 0.3, length(fwidth(pw / 2.4)));
joint = mix(joint, 0.92, pFar);
float stain = pNoise(pw * 0.05) * 0.5 + pNoise(pw * 0.21) * 0.3 + pNoise(pw * 0.9) * 0.2;
diffuseColor.rgb *= (0.72 + 0.4 * stain) * (0.8 + 0.2 * joint);
diffuseColor.rgb *= 1.0 - uWetness * 0.4;
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.89, 0.93), uSnow * (0.75 + 0.25 * stain));
`,
      ],
      ['#include <roughnessmap_fragment>', 'roughnessFactor = mix(roughnessFactor, 0.28, uWetness * (0.6 + 0.4 * stain));'],
    ],
  });
}

/** 바다: 겹친 물결 법선 + 하늘 반사(반사맵). */
export function buildWater(x0: number, z0: number, x1: number, z1: number, level: number): Mesh {
  const g = new PlaneGeometry(x1 - x0, z1 - z0, 1, 1);
  g.rotateX(-Math.PI / 2);
  g.translate((x0 + x1) / 2, level, (z0 + z1) / 2);
  const m = new MeshStandardMaterial({ color: 0x0b2630, roughness: 0.05, metalness: 0.15 });
  patchMaterial(m, {
    key: 'apex-water',
    vertexHeader: 'varying vec3 vWaterW;',
    vertexAfter: [['#include <begin_vertex>', 'vWaterW = (modelMatrix * vec4(position, 1.0)).xyz;']],
    fragmentHeader: 'varying vec3 vWaterW;',
    fragmentAfter: [
      [
        '#include <normal_fragment_maps>',
        /* glsl */ `
{
  vec2 p = vWaterW.xz;
  float t = uTime;
  vec2 g = vec2(0.0);
  g += vec2(cos(p.x * 0.11 + t * 0.9), cos(p.y * 0.13 - t * 0.7)) * 0.08;
  g += vec2(cos((p.x + p.y) * 0.37 + t * 1.7), cos((p.x - p.y) * 0.31 - t * 1.3)) * 0.05;
  g += vec2(cos(p.x * 1.3 - p.y * 0.4 + t * 2.9), cos(p.y * 1.1 + p.x * 0.5 + t * 2.3)) * 0.025;
  vec3 nW = normalize(vec3(-g.x, 1.0, -g.y));
  normal = normalize((viewMatrix * vec4(nW, 0.0)).xyz);
}
`,
      ],
    ],
  });
  const mesh = new Mesh(g, m);
  mesh.receiveShadow = true;
  mesh.name = 'water';
  return mesh;
}
