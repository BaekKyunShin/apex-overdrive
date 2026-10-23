import { BoxGeometry, InstancedBufferAttribute, InstancedMesh, Matrix4, MeshStandardMaterial, Quaternion, Vector3 } from 'three';
import { patchMaterial } from '../../core/materialPatch';
import type { BuildingSpot } from './cityPlan';

const VERTEX_HEADER = /* glsl */ `
attribute vec4 aStyle;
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
`;

const FRAGMENT_HEADER = /* glsl */ `
varying vec3 vLocal;
varying vec3 vLocalN;
varying vec3 vSize;
varying vec4 vStyle;
varying vec3 vTint;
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
vec3 bLight = (bWarm * bLit * (0.45 + 1.1 * fract(bH * 13.7)) * 1.7 + bShopCol * bShop * bShopOn * 1.25) * uWindowLights;
`;

const ROUGHNESS = /* glsl */ `
roughnessFactor = mix(bStyle == 0.0 ? 0.12 : 0.86, 0.04 + 0.08 * bPane, bWin);
roughnessFactor = mix(roughnessFactor, 0.95, bRoof);
roughnessFactor = mix(roughnessFactor, 0.12, uWetness * 0.5 * (1.0 - bRoof));
`;

const METALNESS = /* glsl */ `
metalnessFactor = mix(bStyle == 0.0 ? 0.85 : 0.0, 0.88, bWin) * (1.0 - bRoof);
`;

const EMISSIVE = /* glsl */ `
totalEmissiveRadiance += bLight;
`;

export function createBuildingMaterial(): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, metalness: 0 });
  return patchMaterial(m, {
    key: 'apex-building',
    vertexHeader: VERTEX_HEADER,
    fragmentHeader: FRAGMENT_HEADER,
    vertexAfter: [['#include <begin_vertex>', VERTEX]],
    fragmentAfter: [
      ['#include <color_fragment>', COLOR],
      ['#include <roughnessmap_fragment>', ROUGHNESS],
      ['#include <metalnessmap_fragment>', METALNESS],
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
    style.set([b.style, b.seed, b.floorH, 0], i * 4);
    tint.set(b.tint, i * 3);
  });
  mesh.count = spots.length;
  box.setAttribute('aStyle', new InstancedBufferAttribute(style, 4));
  box.setAttribute('aTint', new InstancedBufferAttribute(tint, 3));
  mesh.computeBoundingSphere();
  return mesh;
}
