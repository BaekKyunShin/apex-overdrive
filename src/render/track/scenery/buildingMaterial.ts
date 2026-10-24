import { BoxGeometry, InstancedBufferAttribute, InstancedMesh, Matrix4, MeshStandardMaterial, Quaternion, Vector3, Vector4, type DataArrayTexture } from 'three';
import facadeMeta from '../../../data/facadeMeta.json';
import { patchMaterial } from '../../core/materialPatch';
import { loadTextureArray } from '../../core/textureArray';
import type { BuildingSpot } from './cityPlan';

/** 실사 외벽(ambientCG) 층 순서 = facadeMeta.json 순서. */
export const FACADES = facadeMeta as unknown as { key: string; tile: [number, number]; grid: [number, number] }[];
const FACADE_INDEX = Object.fromEntries(FACADES.map((f, i) => [f.key, i])) as Record<string, number>;

/** 건물 양식·시드 → 외벽 층 번호(무작위 상태를 더 쓰지 않아 도시 배치는 그대로). */
export function facadeFor(style: number, seed: number): number {
  const r = (seed * 7.31) % 1;
  const pick = (...keys: [string, number][]): number => {
    for (const [k, p] of keys) if (r < p) return FACADE_INDEX[k] ?? 0;
    return FACADE_INDEX[keys[keys.length - 1]![0]] ?? 0;
  };
  switch (style) {
    case 0:
      return pick(['glass', 0.7], ['office', 1]);
    case 1:
      return pick(['office', 0.45], ['stone', 0.75], ['glass', 1]);
    case 2:
      return pick(['brick', 0.4], ['pillar', 0.75], ['stone', 1]);
    case 3:
      return pick(['brick', 0.6], ['pillar', 1]);
    default:
      return FACADE_INDEX['office'] ?? 0;
  }
}

const VERTEX_HEADER = /* glsl */ `
attribute vec4 aStyle;
varying vec3 vFacT;
varying vec3 vFacB;
attribute vec3 aTint;
varying vec3 vLocal;
varying vec3 vLocalN;
varying vec3 vSize;
varying vec4 vStyle;
varying vec3 vTint;
`;

const VERTEX = /* glsl */ `
vec3 bSize = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
vLocal = position * bSize;
vLocalN = normal;
vSize = bSize;
vStyle = aStyle;
vTint = aTint;
// 외벽 노멀맵용 접선(뷰 공간): u = 벽면 가로(bF.x), v = 위
vec3 fTanL = abs(normal.x) > 0.5 ? vec3(0.0, 0.0, sign(normal.x)) : vec3(-sign(normal.z), 0.0, 0.0);
vFacT = normalize(mat3(modelViewMatrix) * (mat3(instanceMatrix) * fTanL));
vFacB = normalize(mat3(modelViewMatrix) * (mat3(instanceMatrix) * vec3(0.0, 1.0, 0.0)));
`;

const FRAGMENT_HEADER = /* glsl */ `
varying vec3 vLocal;
varying vec3 vLocalN;
varying vec3 vSize;
varying vec4 vStyle;
varying vec3 vTint;
varying vec3 vFacT;
varying vec3 vFacB;
uniform highp sampler2DArray uFacadeColor;
uniform highp sampler2DArray uFacadeNormal;
uniform highp sampler2DArray uFacadeOrm;
uniform highp sampler2DArray uFacadeEmit;
uniform vec4 uFacadeTile[${Math.max(1, FACADES.length)}];
uniform float uFacadeReady;
float bHash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
`;

/** 외벽 무늬: 층·기둥 격자 창문, 1층 상가, 옥상, 밤 창문 불빛. 먼 곳은 평균 색으로 바꿔 모아레를 막는다. */
const COLOR = /* glsl */ `
vec3 bN = normalize(vLocalN);
float bRoof = step(0.5, bN.y);
bool sideX = abs(bN.x) > 0.5;
vec2 bF = sideX ? vec2(vLocal.z * sign(bN.x), vLocal.y) : vec2(-vLocal.x * sign(bN.z), vLocal.y);
float bFaceW = sideX ? vSize.z : vSize.x;
float bStyle = floor(vStyle.x + 0.5);
float bSeed = vStyle.y;
float bFloor = vStyle.z;
float colW = bStyle == 0.0 ? 1.7 : bStyle == 1.0 ? 2.4 : bStyle == 2.0 ? 3.1 : bStyle == 3.0 ? 5.5 : 4.2;
vec2 bG = vec2((bF.x + bFaceW * 0.5) / colW, bF.y / bFloor);
vec2 bCell = floor(bG);
vec2 bQ = fract(bG);
vec2 bM = bStyle == 0.0 ? vec2(0.05, 0.09) : bStyle == 1.0 ? vec2(0.17, 0.24) : bStyle == 2.0 ? vec2(0.24, 0.3) : bStyle == 3.0 ? vec2(0.3, 0.4) : vec2(0.04, 0.12);
vec2 bFw = fwidth(bG) + 1e-4;
float wx = smoothstep(bM.x - bFw.x, bM.x + bFw.x, bQ.x) * (1.0 - smoothstep(1.0 - bM.x - bFw.x, 1.0 - bM.x + bFw.x, bQ.x));
float wy = smoothstep(bM.y - bFw.y, bM.y + bFw.y, bQ.y) * (1.0 - smoothstep(1.0 - bM.y - bFw.y, 1.0 - bM.y + bFw.y, bQ.y));
float bFar = smoothstep(0.22, 0.55, max(bFw.x, bFw.y));
float bWin = mix(wx * wy, (1.0 - 2.0 * bM.x) * (1.0 - 2.0 * bM.y), bFar);
bWin *= step(0.7, bFaceW * 0.5 - abs(bF.x)) * step(bF.y, vSize.y - 1.4) * step(0.4, bF.y);
if (bStyle == 3.0) bWin *= step(0.6, bQ.y) * step(1.0, mod(bCell.x, 3.0));
float bGround = (1.0 - step(4.4, bF.y)) * (bStyle == 3.0 ? 0.0 : 1.0);
float shopU = fract((bF.x + bFaceW * 0.5) / 5.0);
float bShop = bGround * step(0.5, bF.y) * step(0.06, shopU) * step(shopU, 0.94) * step(0.7, bFaceW * 0.5 - abs(bF.x));
bWin = max(bWin * (1.0 - bGround), bShop) * (1.0 - bRoof);

vec3 bWall = vTint;
if (bStyle == 1.0 || bStyle == 2.0) bWall *= 1.0 - (1.0 - smoothstep(0.0, 0.07, bQ.y)) * 0.25 * (1.0 - bFar);
if (bStyle == 3.0) bWall *= 0.85 + 0.15 * step(0.5, fract(bF.x * 2.0));
// 유리: 밝은 금속성 반사(하늘·주변 반사맵이 비친다). 칸마다 살짝 다른 색·블라인드.
float bPane = bHash(bCell + bSeed * 31.0);
vec3 bGlass = mix(vec3(0.42, 0.5, 0.58), vec3(0.62, 0.68, 0.72), bPane) * mix(vec3(1.0), vTint * 2.2 + 0.25, 0.35);
bGlass *= mix(1.0, 1.35, step(0.82, bPane) * (1.0 - bFar));
vec3 bCol = mix(bWall, bGlass, bWin);
if (bStyle == 0.0) bCol = mix(bGlass * 0.55, bGlass, bWin);
if (bStyle == 4.0) bCol = mix(vec3(0.82), bGlass, bWin);
vec3 bRoofCol = vec3(0.15, 0.15, 0.16) * (0.85 + 0.3 * fract(bSeed * 91.0));
bCol = mix(bCol, bRoofCol, bRoof);
bCol *= 0.8 + 0.2 * smoothstep(0.0, 14.0, bF.y);
bCol = mix(bCol, vec3(0.86, 0.89, 0.93), bRoof * uSnow);
bCol *= 1.0 - uWetness * 0.25 * (1.0 - bWin);
// 실사 외벽: 1층(상가 띠) 위쪽 벽면은 사진 텍스처로 덮는다.
float fLayer = floor(vStyle.w + 0.5);
vec4 fTile = uFacadeTile[int(fLayer)];
vec2 fUv = vec2((bF.x + bFaceW * 0.5) / fTile.x, (bF.y - 4.4) / fTile.y);
float fMask = uFacadeReady * (1.0 - bRoof) * step(4.4, bF.y) * step(bF.y, vSize.y - 0.6);
vec3 fOrm = vec3(1.0, 0.8, 0.0);
vec3 fEmit = vec3(0.0);
if (fMask > 0.0) {
  vec3 fCol = texture(uFacadeColor, vec3(fUv, fLayer)).rgb;
  fOrm = texture(uFacadeOrm, vec3(fUv, fLayer)).rgb;
  fEmit = texture(uFacadeEmit, vec3(fUv, fLayer)).rgb;
  fCol *= 0.82 + 0.3 * fract(bSeed * 17.3);
  fCol *= mix(1.0, fOrm.r, 0.8);
  fCol = mix(fCol, vec3(0.86, 0.89, 0.93), uSnow * 0.15);
  fCol *= 1.0 - uWetness * 0.2;
  bCol = mix(bCol, fCol, fMask);
}
diffuseColor.rgb = bCol;

float bH = bHash(bCell + vec2(bSeed * 173.0, (sideX ? 3.0 : 7.0) + sign(bN.x + bN.z) * 11.0));
// 건물마다 켜진 비율이 다르다(사무동은 밤에 대부분 꺼짐). 켜진 창은 블라인드로 일부 가린다.
float bOcc = (0.15 + 0.85 * fract(bSeed * 7.13)) * (bStyle == 3.0 ? 0.3 : bStyle == 1.0 ? 0.6 : 1.0);
float bLit = step(bH, uWindowLights * 0.42 * bOcc) * bWin * (1.0 - bGround);
float bBlind = fract(bH * 5.31) * 0.7;
float bWinV = clamp((bQ.y - bM.y) / max(1.0 - 2.0 * bM.y, 0.01), 0.0, 1.0);
bLit *= mix(step(bWinV, 1.0 - bBlind) * (0.75 + 0.25 * (1.0 - bWinV)), 1.0, bFar);
bLit = mix(bLit, bWin * uWindowLights * 0.16 * bOcc, bFar);
vec3 bWarm = mix(vec3(1.0, 0.68, 0.38), vec3(0.7, 0.84, 1.0), step(0.72, fract(bH * 7.31)));
float bShopOn = step(0.35, bHash(vec2(floor((bF.x + bFaceW * 0.5) / 5.0), bSeed * 91.0)));
vec3 bShopCol = mix(vec3(1.0, 0.8, 0.55), mix(vec3(0.3, 0.85, 1.0), vec3(1.0, 0.3, 0.55), step(0.5, fract(bSeed * 3.7 + bH))), step(0.8, fract(bSeed * 13.1 + floor(bF.x / 5.0) * 0.37)));
vec3 bLight = (bWarm * bLit * (0.45 + 1.1 * fract(bH * 13.7)) * 1.7 * (1.0 - fMask) + bShopCol * bShop * bShopOn * 1.25) * uWindowLights;
// 실사 외벽 밤 불빛: 창 칸마다 켜짐/꺼짐을 섞는다(건물마다 켜진 비율이 다름).
vec2 fCell = floor(fUv * fTile.zw);
float fOn = step(bHash(fCell + vec2(bSeed * 57.0, fLayer * 13.0)), smoothstep(0.25, 1.0, uWindowLights) * 0.38 * bOcc);
// 통유리·사무동 발광은 칸 전체가 빛나므로 어둡고 따뜻하게(사진 발광 지도가 있는 외벽은 그대로).
vec3 fEmitTint = fLayer < 0.5 ? vec3(0.34, 0.27, 0.19) : fLayer < 1.5 ? vec3(0.45, 0.4, 0.32) : vec3(1.0);
bLight += fEmit * fEmitTint * fMask * fOn * uWindowLights * (0.35 + 0.65 * fract(bHash(fCell * 1.7 + bSeed) * 9.1)) * 0.9;
`;

const ROUGHNESS = /* glsl */ `
roughnessFactor = mix(bStyle == 0.0 ? 0.12 : 0.86, 0.04 + 0.08 * bPane, bWin);
roughnessFactor = mix(roughnessFactor, fOrm.g, fMask);
roughnessFactor = mix(roughnessFactor, 0.95, bRoof);
roughnessFactor = mix(roughnessFactor, 0.12, uWetness * 0.5 * (1.0 - bRoof));
`;

const METALNESS = /* glsl */ `
metalnessFactor = mix(bStyle == 0.0 ? 0.85 : 0.0, 0.88, bWin) * (1.0 - bRoof);
metalnessFactor = mix(metalnessFactor, fOrm.b, fMask);
`;

const NORMAL = /* glsl */ `
if (fMask > 0.0) {
  vec3 fN = texture(uFacadeNormal, vec3(fUv, fLayer)).xyz * 2.0 - 1.0;
  normal = normalize(mix(normal, mat3(normalize(vFacT), normalize(vFacB), normal) * fN, fMask));
}
`;

const EMISSIVE = /* glsl */ `
totalEmissiveRadiance += bLight;
`;

export function createBuildingMaterial(): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, metalness: 0 });
  const uniforms = {
    uFacadeColor: { value: null as DataArrayTexture | null },
    uFacadeNormal: { value: null as DataArrayTexture | null },
    uFacadeOrm: { value: null as DataArrayTexture | null },
    uFacadeEmit: { value: null as DataArrayTexture | null },
    uFacadeTile: { value: FACADES.map((f) => new Vector4(f.tile[0], f.tile[1], f.grid[0], f.grid[1])) },
    uFacadeReady: { value: 0 },
  };
  // 사진 텍스처는 비동기로 받고, 오기 전에는 계산 외벽을 그린다.
  if (typeof document !== 'undefined' && FACADES.length > 0) {
    const url = (k: string, map: string) => `${import.meta.env.BASE_URL}assets/facades/${k}_${map}.jpg`;
    const keys = FACADES.map((f) => f.key);
    void Promise.all([
      loadTextureArray(keys.map((k) => url(k, 'color')), 1024, true),
      loadTextureArray(keys.map((k) => url(k, 'normal')), 1024, false),
      loadTextureArray(keys.map((k) => url(k, 'orm')), 1024, false),
      loadTextureArray(keys.map((k) => url(k, 'emit')), 512, true),
    ])
      .then(([color, normal, orm, emit]) => {
        uniforms.uFacadeColor.value = color;
        uniforms.uFacadeNormal.value = normal;
        uniforms.uFacadeOrm.value = orm;
        uniforms.uFacadeEmit.value = emit;
        uniforms.uFacadeReady.value = 1;
      })
      .catch(() => undefined);
  }
  return patchMaterial(m, {
    key: 'apex-building',
    uniforms,
    vertexHeader: VERTEX_HEADER,
    fragmentHeader: FRAGMENT_HEADER,
    vertexAfter: [['#include <begin_vertex>', VERTEX]],
    fragmentAfter: [
      ['#include <color_fragment>', COLOR],
      ['#include <roughnessmap_fragment>', ROUGHNESS],
      ['#include <metalnessmap_fragment>', METALNESS],
      ['#include <normal_fragment_maps>', NORMAL],
      ['#include <emissivemap_fragment>', EMISSIVE],
    ],
  });
}

const m4 = new Matrix4();
const q = new Quaternion();
const p = new Vector3();
const s = new Vector3();
const UP = new Vector3(0, 1, 0);

/** 건물 목록 → 상자 하나를 인스턴싱한 메시(그리기 1회). */
export function buildingInstances(spots: readonly BuildingSpot[], material: MeshStandardMaterial): InstancedMesh {
  const box = new BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  const mesh = new InstancedMesh(box, material, Math.max(1, spots.length));
  const style = new Float32Array(spots.length * 4);
  const tint = new Float32Array(spots.length * 3);
  spots.forEach((b, i) => {
    q.setFromAxisAngle(UP, b.yaw);
    p.set(b.x, b.y, b.z);
    s.set(b.w, b.h, b.d);
    m4.compose(p, q, s);
    mesh.setMatrixAt(i, m4);
    style.set([b.style, b.seed, b.floorH, facadeFor(b.style, b.seed)], i * 4);
    tint.set(b.tint, i * 3);
  });
  mesh.count = spots.length;
  box.setAttribute('aStyle', new InstancedBufferAttribute(style, 4));
  box.setAttribute('aTint', new InstancedBufferAttribute(tint, 3));
  mesh.computeBoundingSphere();
  return mesh;
}
