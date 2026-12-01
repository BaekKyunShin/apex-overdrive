import { BufferGeometry, Float32BufferAttribute, Mesh, MeshStandardMaterial } from 'three';
import { createRng } from '../../../core/rng';
import { patchMaterial } from '../../core/materialPatch';
import { glf } from '../../water/waves';
import type { CityPlan } from './cityPlan';
import { skylineFogScale } from './skylineMaterial';

/**
 * 만 건너편 먼 해안 띠: 건너편 스카이라인(도심 중심에서 남쪽 2.6~3.4km) 빌딩이 물에서 바로 솟지 않도록
 * 그 아래에 낮은 땅(저층 건물·나무 덩어리 윤곽 + 항만 크레인)을 호(arc)로 깐다. 앞면(도심 쪽)과 윗면만, 그리기 1회.
 * 밤에는 앞면에 창 불빛·해안 가로등 줄이 켜진다(uWindowLights·uStreetLights). 안개는 스카이라인과 같은 배수.
 * 칸 종류(aShore.z): 0 땅·나무, 1 건물, 2 크레인, 3 윗면.
 */

export const FAR_SHORE = {
  /** 앞면 반지름(m): 가장 가까운 건너편 빌딩(2600m − 반폭)보다 앞. */
  rIn: 2450,
  /** 뒤 끝 반지름(m): 가장 먼 빌딩(3400m + 반폭) 뒤. */
  rOut: 3560,
  /** 호 범위(도심 중심에서 본 각, rad — x = sin, z = cos): 건너편 빌딩 범위(cos < −0.35)보다 조금 넓게. */
  a0: 1.78,
  a1: 4.5,
  /** 앞면 칸 수(칸 하나 ≈ 9m). */
  segments: 720,
  /** 윤곽 최대 높이(수면 위, m). */
  maxHeight: 30,
  /** 땅 윗면 높이(수면 위, m). 빌딩 바닥(y −2)을 덮는다. */
  ground: 2.5,
  /** 양 끝에서 높이가 0으로 잦아드는 길이(호 비율). */
  fade: 0.04,
} as const;

export interface FarShoreFrame {
  cx: number;
  cz: number;
  rIn: number;
  rOut: number;
  a0: number;
  a1: number;
}

/** 스카이라인을 놓은 기준(도심 경계 상자 가운데)과 같은 중심. */
export function farShoreFrame(plan: Pick<CityPlan, 'bounds'>): FarShoreFrame {
  const b = plan.bounds;
  return { cx: (b.minX + b.maxX) / 2, cz: (b.minZ + b.maxZ) / 2, rIn: FAR_SHORE.rIn, rOut: FAR_SHORE.rOut, a0: FAR_SHORE.a0, a1: FAR_SHORE.a1 };
}

export interface FarShoreCrane {
  /** 호 위치(0~1). */
  u: number;
  height: number;
  /** 붐 길이(m). */
  boom: number;
}

export interface FarShore {
  /** 칸 경계마다가 아니라 칸마다(segments + 1개, 마지막은 끝 값): 수면 위 윤곽 높이(m). */
  heights: Float32Array;
  /** 칸마다 종류: 0 땅·나무, 1 건물. */
  kinds: Uint8Array;
  cranes: FarShoreCrane[];
}

/**
 * 윤곽: 낮은 땅(2.5~5m) 위에 건물 덩어리(20~90m 폭, 6~24m)와 나무 덩어리(둥근 7~13m), 빈 땅이 번갈아.
 * 양 끝 4%는 0으로 잦아든다. 크레인은 가운데 70% 안에 3~8개.
 */
export function planFarShore(frame: FarShoreFrame, seed: number): FarShore {
  const rng = createRng((seed * 2654435761) ^ 0x51f0a);
  const n = FAR_SHORE.segments;
  const len = (frame.a1 - frame.a0) * frame.rIn;
  const cell = len / n;
  const heights = new Float32Array(n + 1);
  const kinds = new Uint8Array(n + 1);
  let k = 0;
  while (k < n) {
    const w = Math.max(1, Math.round(rng.range(20, 90) / cell));
    const r = rng.next();
    const kind = r < 0.45 ? 1 : r < 0.8 ? 2 : 0;
    const top = kind === 1 ? rng.range(6, 24) : kind === 2 ? rng.range(7, 13) : 0;
    for (let j = 0; j < w && k < n; j++, k++) {
      const ground = FAR_SHORE.ground + 2.5 * (0.5 + 0.5 * Math.sin(k * 0.031 + seed));
      let h = ground;
      if (kind === 1) h = Math.max(ground, top - (j === 0 || j === w - 1 ? rng.range(0, 4) : 0));
      else if (kind === 2) h = ground + (top - ground) * Math.sin((Math.PI * (j + 0.5)) / w) ** 0.6;
      heights[k] = h;
      kinds[k] = kind === 1 ? 1 : 0;
    }
  }
  heights[n] = heights[n - 1]!;
  kinds[n] = kinds[n - 1]!;
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    const e = Math.min(u, 1 - u) / FAR_SHORE.fade;
    const f = e >= 1 ? 1 : e * e * (3 - 2 * e);
    heights[i] = Math.min(FAR_SHORE.maxHeight, heights[i]! * f);
  }
  heights[0] = 0;
  heights[n] = 0;
  const cranes: FarShoreCrane[] = [];
  const count = rng.int(3, 8);
  for (let c = 0; c < count; c++) cranes.push({ u: rng.range(0.15, 0.85), height: rng.range(42, 68), boom: rng.range(30, 55) });
  return { heights, kinds, cranes };
}

/** 칸 종류 값: 앞면 무늬(셰이더)가 쓴다. */
const KIND = { ground: 0, building: 1, crane: 2, top: 3 } as const;

function shoreGeometry(frame: FarShoreFrame, shore: FarShore, level: number): BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  const col: number[] = [];
  const attr: number[] = [];
  const idx: number[] = [];
  const n = FAR_SHORE.segments;
  const quad = (p: number[][], normal: number[], color: number[], a: number[][]) => {
    const base = pos.length / 3;
    for (let i = 0; i < 4; i++) {
      pos.push(p[i]![0]!, p[i]![1]!, p[i]![2]!);
      nor.push(normal[0]!, normal[1]!, normal[2]!);
      col.push(color[0]!, color[1]!, color[2]!);
      attr.push(a[i]![0]!, a[i]![1]!, a[i]![2]!);
    }
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };
  const at = (a: number, r: number, y: number) => [frame.cx + Math.sin(a) * r, y, frame.cz + Math.cos(a) * r];
  const rng = createRng(0x7a11);
  const len = (frame.a1 - frame.a0) * frame.rIn;
  for (let i = 0; i < n; i++) {
    const a = frame.a0 + ((frame.a1 - frame.a0) * i) / n;
    const b = frame.a0 + ((frame.a1 - frame.a0) * (i + 1)) / n;
    const h = shore.heights[i]!;
    const kind = shore.kinds[i]!;
    const am = (a + b) / 2;
    const normal = [-Math.sin(am), 0, -Math.cos(am)];
    const v = rng.next();
    // 선형 색(대기 원근은 안개가 맡는다): 건물 회색·베이지·흰색, 땅·나무 어두운 녹회색.
    const color = kind === KIND.building ? [0.3 + 0.25 * v, 0.29 + 0.24 * v, 0.27 + 0.2 * v] : [0.06 + 0.03 * v, 0.08 + 0.03 * v, 0.06 + 0.02 * v];
    const u0 = (len * i) / n;
    const u1 = (len * (i + 1)) / n;
    const y0 = level - 4;
    const y1 = level + h;
    // 앞면(도심 쪽을 본다): 시계 반대 방향이 바깥(도심 쪽)이 되게 a → b 순서를 뒤집는다.
    quad([at(b, frame.rIn, y0), at(a, frame.rIn, y0), at(a, frame.rIn, y1), at(b, frame.rIn, y1)], normal, color, [
      [u1, -4, kind],
      [u0, -4, kind],
      [u0, h, kind],
      [u1, h, kind],
    ]);
    // 윗면(빌딩 바닥을 덮는 땅).
    const g = level + Math.min(h, FAR_SHORE.ground + 2.5) * (h > 0 ? 1 : 0);
    quad([at(b, frame.rIn, g), at(a, frame.rIn, g), at(a, frame.rOut, g), at(b, frame.rOut, g)], [0, 1, 0], [0.07, 0.08, 0.07], [
      [u1, 0, KIND.top],
      [u0, 0, KIND.top],
      [u0, 0, KIND.top],
      [u1, 0, KIND.top],
    ]);
  }
  // 항만 크레인: 다리 둘 + 위 붐(앞면, 얇은 판).
  for (const c of shore.cranes) {
    const a = frame.a0 + (frame.a1 - frame.a0) * c.u;
    const r = frame.rIn - 6;
    const normal = [-Math.sin(a), 0, -Math.cos(a)];
    const da = 1 / r;
    const red = [0.32, 0.07, 0.04];
    const u = len * c.u;
    const leg = (off: number) =>
      quad([at(a + (off + 1.2) * da, r, level), at(a + off * da, r, level), at(a + off * da, r, level + c.height), at(a + (off + 1.2) * da, r, level + c.height)], normal, red, [
        [u + off + 1.2, 0, KIND.crane],
        [u + off, 0, KIND.crane],
        [u + off, c.height, KIND.crane],
        [u + off + 1.2, c.height, KIND.crane],
      ]);
    leg(-9);
    leg(8);
    const y0 = level + c.height - 3;
    const y1 = level + c.height;
    const bl = -c.boom * 0.35;
    const br = c.boom * 0.65;
    quad([at(a + br * da, r - 0.5, y0), at(a + bl * da, r - 0.5, y0), at(a + bl * da, r - 0.5, y1), at(a + br * da, r - 0.5, y1)], normal, red, [
      [u + br, c.height - 3, KIND.crane],
      [u + bl, c.height - 3, KIND.crane],
      [u + bl, c.height, KIND.crane],
      [u + br, c.height, KIND.crane],
    ]);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new Float32BufferAttribute(col, 3));
  g.setAttribute('aShore', new Float32BufferAttribute(attr, 3));
  g.setIndex(idx);
  g.computeBoundingSphere();
  return g;
}

/** 먼 해안 띠 메시(그리기 1회). level = 잔잔한 수면 높이. */
export function buildFarShore(plan: Pick<CityPlan, 'bounds'>, level: number, seed: number): { mesh: Mesh; dispose(): void } {
  const frame = farShoreFrame(plan);
  const geometry = shoreGeometry(frame, planFarShore(frame, seed), level);
  const material = new MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0 });
  material.defines = { APEX_FOG_SCALE: glf(skylineFogScale) };
  patchMaterial(material, {
    key: 'apex-far-shore',
    vertexHeader: 'attribute vec3 aShore;\nvarying vec3 vShore;',
    vertexAfter: [['#include <begin_vertex>', 'vShore = aShore;']],
    fragmentHeader: /* glsl */ `
varying vec3 vShore;
float fsHash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
`,
    fragmentAfter: [
      [
        '#include <emissivemap_fragment>',
        /* glsl */ `
{
  float fsKind = floor(vShore.z + 0.5);
  vec2 fsP = vShore.xy;
  // 건물 창: 4m × 3.3m 칸, 켜짐은 칸마다(점유율 30%·층마다 통째로 꺼진 곳). 칸이 픽셀보다 작으면 평균.
  vec2 fsCell = vec2(fsP.x / 4.0, fsP.y / 3.3);
  vec2 fsFw = fwidth(fsCell) + 1e-4;
  float fsFine = 1.0 - smoothstep(0.35, 0.8, max(fsFw.x, fsFw.y));
  vec2 fsId = floor(fsCell);
  float fsOn = 0.3 * uWindowLights * step(0.25, fsHash(vec2(fsId.y, floor(fsP.x / 40.0))));
  float fsLit = step(fsHash(fsId + 7.0), fsOn) * step(0.3, fract(fsCell.x)) * step(0.35, fract(fsCell.y));
  float fsWin = fsKind == 1.0 && fsP.y > 2.0 ? mix(fsOn * 0.35, fsLit, fsFine) : 0.0;
  // 해안 가로등 줄: 땅 높이(2~3.5m)에 28m마다 주황 점. 칸이 작으면 평균.
  float fsLampU = fract(fsP.x / 28.0);
  float fsLampFw = fwidth(fsP.x / 28.0) + 1e-4;
  float fsLampDot = mix(0.06, 1.0 - smoothstep(0.02, 0.02 + fsLampFw * 1.5, abs(fsLampU - 0.5)), 1.0 - smoothstep(0.08, 0.3, fsLampFw));
  // 가로등은 칸마다 빠지거나 밝기가 달라 고른 점선이 되지 않게.
  float fsLampK = fsHash(vec2(floor(fsP.x / 28.0), 3.1));
  float fsLamp = fsKind < 1.5 ? fsLampDot * step(0.3, fsLampK) * (0.5 + 0.6 * fsLampK) * (1.0 - smoothstep(0.6, 1.2, abs(fsP.y - 3.0))) * uStreetLights : 0.0;
  float fsFogK = 0.0;
  #if defined(USE_FOG) && defined(FOG_EXP2)
    float fsFd = fogDensity * vFogDepth * APEX_FOG_SCALE;
    fsFogK = 1.0 - exp(-fsFd * fsFd);
  #endif
  vec3 fsLc = mix(vec3(1.0, 0.74, 0.46), vec3(0.85, 0.9, 1.0), step(0.6, fsHash(fsId * 1.3)));
  totalEmissiveRadiance += (fsLc * fsWin * 1.2 + vec3(1.0, 0.72, 0.42) * fsLamp * 2.5) * (1.0 + 0.6 * fsFogK);
}
`,
      ],
    ],
  });
  const mesh = new Mesh(geometry, material);
  mesh.name = 'far-shore';
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  return {
    mesh,
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
