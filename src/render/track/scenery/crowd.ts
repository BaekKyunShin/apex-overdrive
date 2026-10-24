import {
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  MeshStandardMaterial,
  Quaternion,
  Vector3,
} from 'three';
import { createRng } from '../../../core/rng';
import { patchMaterial } from '../../core/materialPatch';

/** 관중 한 명의 자리: 엉덩이 아래 디딤판 위치, 바라보는 방향(+z가 yaw로 돈 쪽). */
export interface Spectator {
  x: number;
  y: number;
  z: number;
  yaw: number;
}

/** 부위: 0 피부, 1 옷, 2 머리카락(모자). */
const SKIN = 0;
const SHIRT = 1;
const HAIR = 2;

/**
 * 앉은 관중(+z를 바라봄, 원점 = 엉덩이 아래 디딤판). 몸통(앞·옆·어깨) 8 + 머리(팔면체) 8 = 삼각형 16개.
 * 다리는 앞줄 사람·등받이에 가려 뺐다.
 */
export function personGeometry(): BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  const part: number[] = [];
  const idx: number[] = [];
  const vert = (p: readonly number[], n: readonly number[], k: number): number => {
    pos.push(p[0]!, p[1]!, p[2]!);
    nor.push(n[0]!, n[1]!, n[2]!);
    part.push(k);
    return part.length - 1;
  };
  const face = (q: readonly (readonly number[])[], k: number): void => {
    const [a, b, c, d] = q as [number[], number[], number[], number[]];
    const e1 = [c[0]! - a[0]!, c[1]! - a[1]!, c[2]! - a[2]!];
    const e2 = [d[0]! - b[0]!, d[1]! - b[1]!, d[2]! - b[2]!];
    const n = [e1[1]! * e2[2]! - e1[2]! * e2[1]!, e1[2]! * e2[0]! - e1[0]! * e2[2]!, e1[0]! * e2[1]! - e1[1]! * e2[0]!];
    const l = Math.hypot(n[0]!, n[1]!, n[2]!) || 1;
    const nn = n.map((x) => x / l);
    const i = q.map((p) => vert(p, nn, k));
    idx.push(i[0]!, i[1]!, i[2]!, i[0]!, i[2]!, i[3]!);
  };
  // 몸통: 엉덩이(폭 0.34) → 어깨(폭 0.43)가 목(폭 0.15) 쪽으로 비탈지고, 살짝 뒤로 기댄다.
  const hip = { y: 0.44, w: 0.17, f: 0.1, b: -0.13 };
  const sh = { y: 0.9, w: 0.215, f: 0.05, b: -0.16 };
  const nk = { y: 0.99, w: 0.075, f: 0.03, b: -0.12 };
  // 앞면(육각형, 부채꼴 4삼각형)
  {
    const ring = [
      [-hip.w, hip.y, hip.f],
      [hip.w, hip.y, hip.f],
      [sh.w, sh.y, sh.f],
      [nk.w, nk.y, nk.f],
      [-nk.w, nk.y, nk.f],
      [-sh.w, sh.y, sh.f],
    ];
    const n = [0, 0.11, 1];
    const l = Math.hypot(n[0]!, n[1]!, n[2]!);
    const ids = ring.map((p) => vert(p, n.map((x) => x / l), SHIRT));
    for (let k = 1; k + 1 < ids.length; k++) idx.push(ids[0]!, ids[k]!, ids[k + 1]!);
  }
  face(
    [
      [hip.w, hip.y, hip.f],
      [hip.w, hip.y, hip.b],
      [sh.w, sh.y, sh.b],
      [sh.w, sh.y, sh.f],
    ],
    SHIRT,
  );
  face(
    [
      [-hip.w, hip.y, hip.b],
      [-hip.w, hip.y, hip.f],
      [-sh.w, sh.y, sh.f],
      [-sh.w, sh.y, sh.b],
    ],
    SHIRT,
  );
  face(
    [
      [sh.w, sh.y, sh.f],
      [sh.w, sh.y, sh.b],
      [nk.w, nk.y, nk.b],
      [nk.w, nk.y, nk.f],
    ],
    SHIRT,
  );
  face(
    [
      [-nk.w, nk.y, nk.f],
      [-nk.w, nk.y, nk.b],
      [-sh.w, sh.y, sh.b],
      [-sh.w, sh.y, sh.f],
    ],
    SHIRT,
  );
  // 머리: 매끈한 육각 쌍뿔(정수리·뒤통수 = 머리카락, 얼굴 쪽 = 피부).
  const c = [0, 1.12, -0.04];
  const [rx, rz, top, chin] = [0.085, 0.1, 0.13, 0.12];
  const ell = (o: readonly number[]) => {
    const n = [o[0]! / (rx * rx), o[1]! / ((o[1]! > 0 ? top : chin) ** 2), o[2]! / (rz * rz)];
    const l = Math.hypot(n[0]!, n[1]!, n[2]!) || 1;
    return n.map((x) => x / l);
  };
  const T = vert([c[0]!, c[1]! + top, c[2]!], [0, 1, 0], HAIR);
  const B = vert([c[0]!, c[1]! - chin, c[2]! + 0.01], [0, -1, 0], SKIN);
  const eq = Array.from({ length: 6 }, (_, k) => {
    const a = (k / 6) * Math.PI * 2;
    const o = [rx * Math.sin(a), 0, rz * Math.cos(a)];
    // 앞쪽 셋(얼굴)은 피부, 뒤쪽 셋은 머리카락.
    return vert([c[0]! + o[0]!, c[1]!, c[2]! + o[2]!], ell(o), Math.cos(a) > -0.1 ? SKIN : HAIR);
  });
  for (let k = 0; k < 6; k++) {
    const a = eq[k]!;
    const b = eq[(k + 1) % 6]!;
    idx.push(T, a, b, B, b, a);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new Float32BufferAttribute(nor, 3));
  g.setAttribute('aPart', new Float32BufferAttribute(part, 1));
  g.setIndex(idx);
  return g;
}

const hex = (h: number): [number, number, number] => {
  const c = new Color(h);
  return [c.r, c.g, c.b];
};
/** 옷: 실제 관중처럼 검정·남색·회색·흰색이 대부분이고, 팀 색(조금 탁하게)이 섞인다. */
const SHIRTS = [
  0x1b1d22, 0x1b1d22, 0x2a2f3a, 0x2a2f3a, 0x1f2a44, 0x1f2a44, 0x3b4252, 0x3b4252,
  0xe6e6e2, 0xe6e6e2, 0xd5d7d9, 0xd5d7d9, 0xbfc3c8, 0xbfc3c8,
  0x6f7782, 0x4c6a92, 0x7a6a58,
  0xa82430, 0x2a52a8, 0xc9991f, 0x2f7f52, 0xc2622a, 0x5e3d82, 0x2a8fae, 0xb44a7e,
].map(hex);
const SKINS = [0xf1c9a5, 0xe0ac69, 0xc68642, 0x8d5524, 0x5c3a21, 0xf5d5bc, 0xd9a57b].map(hex);
const HAIRS = [0x1b1410, 0x2e2018, 0x4a3426, 0x7a5a3a, 0xb08850, 0xd8c08a, 0x8f8f8f, 0x0f0f0f].map(hex);
const CAPS = [0xd61f2c, 0xf2f2f2, 0x15171b, 0x1d4ed8, 0xffc542].map(hex);

/** 관중 인스턴싱(그리기 1회, 그림자는 받기만). 일부는 들썩인다(밤에는 투광등을 받은 듯 밝힌다). */
export function buildCrowd(spots: readonly Spectator[], seed: number): { mesh: InstancedMesh; material: MeshStandardMaterial } {
  const geo = personGeometry();
  const material = patchMaterial(new MeshStandardMaterial({ roughness: 0.82, metalness: 0 }), {
    key: 'apex-crowd',
    vertexHeader: 'attribute float aPart;\nattribute vec3 aShirt;\nattribute vec3 aSkin;\nattribute vec4 aHair;\nvarying vec3 vCrowd;',
    vertexAfter: [
      [
        '#include <begin_vertex>',
        /* glsl */ `
vCrowd = aPart < 0.5 ? aSkin : aPart < 1.5 ? aShirt : aHair.rgb;
transformed.y += aHair.a > 0.0 ? 0.045 * max(0.0, sin(uTime * 6.5 + aHair.a * 40.0)) : 0.0;
`,
      ],
    ],
    fragmentHeader: 'varying vec3 vCrowd;',
    fragmentAfter: [
      ['#include <color_fragment>', 'diffuseColor.rgb = vCrowd * (1.0 - uWetness * 0.15);'],
      ['#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * uStreetLights * 0.22;'],
    ],
  });
  const n = Math.max(1, spots.length);
  const mesh = new InstancedMesh(geo, material, n);
  const shirt = new Float32Array(n * 3);
  const skin = new Float32Array(n * 3);
  const hair = new Float32Array(n * 4);
  const rng = createRng((seed ^ 0xc20d) >>> 0);
  const m4 = new Matrix4();
  const q = new Quaternion();
  const p = new Vector3();
  const s = new Vector3();
  const up = new Vector3(0, 1, 0);
  spots.forEach((sp, i) => {
    const k = rng.chance(0.06) ? rng.range(0.74, 0.84) : rng.range(0.93, 1.07);
    q.setFromAxisAngle(up, sp.yaw + rng.range(-0.18, 0.18));
    p.set(sp.x + rng.range(-0.05, 0.05), sp.y, sp.z + rng.range(-0.04, 0.04));
    s.set(k * rng.range(0.94, 1.08), k, k);
    m4.compose(p, q, s);
    mesh.setMatrixAt(i, m4);
    const shade = rng.range(0.78, 1.08);
    shirt.set(rng.pick(SHIRTS).map((c) => c * shade), i * 3);
    skin.set(rng.pick(SKINS), i * 3);
    hair.set(rng.chance(0.25) ? rng.pick(CAPS) : rng.pick(HAIRS), i * 4);
    hair[i * 4 + 3] = rng.chance(0.12) ? rng.range(0.01, 1) : 0;
  });
  mesh.count = spots.length;
  geo.setAttribute('aShirt', new InstancedBufferAttribute(shirt, 3));
  geo.setAttribute('aSkin', new InstancedBufferAttribute(skin, 3));
  geo.setAttribute('aHair', new InstancedBufferAttribute(hair, 4));
  mesh.computeBoundingSphere();
  mesh.name = 'venue:crowd';
  return { mesh, material };
}
