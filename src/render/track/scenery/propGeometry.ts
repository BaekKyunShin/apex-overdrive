import {
  BoxGeometry,
  CircleGeometry,
  CylinderGeometry,
  Float32BufferAttribute,
  LatheGeometry,
  PlaneGeometry,
  SphereGeometry,
  Vector2,
  type BufferGeometry,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** 소품 재질 텍스처 배열의 층 번호. */
export interface PropLayers {
  /** 검은 분체 도장 강판. */
  powder: number;
  /** 밝은 도장 강판(정점 색으로 물들인다). */
  paint: number;
  /** 아연 도금 강관. */
  galv: number;
  soil: number;
  /** 거리 이름 표지판 4줄 아틀라스. */
  sign: number;
}

/** 빛 채널(aProp.y): 보도 가로등, 신호 렌즈 셋, 보행 신호. */
export const GLOW = { none: 0, lamp: 1, red: 2, amber: 3, green: 4, walk: 5 } as const;

/** 거리 이름 표지판 아틀라스의 줄 수. */
const SIGN_ROWS = 4;

type Rgb = readonly [number, number, number];

interface PartOptions {
  layer: number;
  glow?: number;
  tint?: Rgb;
  /** uv 배율(타일 텍스처를 실제 크기 1m ≈ 한 장에 맞춘다). */
  uv?: readonly [number, number];
}

/** 기본 도형 → 배치용 부품: uv 배율, 정점 색(물들임), aProp(층, 빛 채널). */
function part(g: BufferGeometry, o: PartOptions): BufferGeometry {
  for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(name)) g.deleteAttribute(name);
  const n = g.getAttribute('position').count;
  const uv = g.getAttribute('uv');
  if (o.uv) for (let i = 0; i < n; i++) uv.setXY(i, uv.getX(i) * o.uv[0], uv.getY(i) * o.uv[1]);
  const tint = o.tint ?? [1, 1, 1];
  const color = new Float32Array(n * 3);
  const prop = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    color.set(tint, i * 3);
    prop[i * 2] = o.layer;
    prop[i * 2 + 1] = o.glow ?? GLOW.none;
  }
  g.setAttribute('color', new Float32BufferAttribute(color, 3));
  g.setAttribute('aProp', new Float32BufferAttribute(prop, 2));
  return g;
}

function merge(parts: BufferGeometry[]): BufferGeometry {
  const m = mergeGeometries(parts, false);
  if (!m) throw new Error('propGeometry: 병합 실패');
  for (const p of parts) p.dispose();
  m.computeBoundingSphere();
  return m;
}

function flipWinding(g: BufferGeometry): BufferGeometry {
  const idx = g.index!;
  for (let t = 0; t < idx.count; t += 3) {
    const b = idx.getX(t + 1);
    idx.setX(t + 1, idx.getX(t + 2));
    idx.setX(t + 2, b);
  }
  return g;
}

/** 열린 도형(차양 등)의 안쪽도 보이게 뒤집은 면을 덧붙인다. */
function twoSided(g: BufferGeometry): BufferGeometry {
  const back = flipWinding(g.clone());
  const nor = back.getAttribute('normal');
  for (let i = 0; i < nor.count; i++) nor.setXYZ(i, -nor.getX(i), -nor.getY(i), -nor.getZ(i));
  const m = mergeGeometries([g, back], false)!;
  g.dispose();
  back.dispose();
  return m;
}

/** 상자 각 면 uv를 표지판 아틀라스 한 줄에 맞춘다. faces: 글자가 보일 면 번호(+X,−X,+Y,−Y,+Z,−Z 순). 나머지 면은 초록 테두리 한 점. */
function signUv(g: BufferGeometry, row: number, faces: readonly number[]): BufferGeometry {
  const uv = g.getAttribute('uv');
  const top = 1 - row / SIGN_ROWS;
  const bottom = 1 - (row + 1) / SIGN_ROWS;
  for (let f = 0; f < 6; f++) {
    for (let k = 0; k < 4; k++) {
      const i = f * 4 + k;
      if (faces.includes(f)) uv.setXY(i, uv.getX(i), bottom + uv.getY(i) * (top - bottom));
      else uv.setXY(i, 0.006, (top + bottom) / 2);
    }
  }
  return g;
}

/** 신호기 하나(몸통·뒤판·렌즈 셋·차양). 렌즈는 +Z를 향한다. */
function signalHead(cx: number, cy: number, cz: number, l: PropLayers): BufferGeometry[] {
  const out: BufferGeometry[] = [
    part(new BoxGeometry(0.36, 1.06, 0.26).translate(cx, cy, cz), { layer: l.powder, uv: [0.4, 1] }),
    part(new BoxGeometry(0.62, 1.32, 0.025).translate(cx, cy, cz - 0.14), { layer: l.powder, uv: [0.6, 1.3] }),
  ];
  const lenses: [number, number, Rgb][] = [
    [0.34, GLOW.red, [0.42, 0.05, 0.03]],
    [0, GLOW.amber, [0.45, 0.24, 0.03]],
    [-0.34, GLOW.green, [0.04, 0.32, 0.22]],
  ];
  for (const [dy, glow, tint] of lenses) {
    out.push(part(new CircleGeometry(0.125, 20).translate(cx, cy + dy, cz + 0.132), { layer: l.galv, glow, tint }));
    const visor = twoSided(new CylinderGeometry(0.15, 0.15, 0.24, 10, 1, true, Math.PI / 2, Math.PI).rotateX(Math.PI / 2));
    out.push(part(visor.translate(cx, cy + dy, cz + 0.25), { layer: l.powder, uv: [0.5, 0.25] }));
  }
  return out;
}

/**
 * 교차로 신호등(마스트 암형): 아연 도금 기둥 6m + +X로 4.3m 뻗은 팔, 팔 끝 신호기와 기둥 신호기(렌즈 +Z),
 * 도로 쪽(+X)을 보는 보행 신호, 팔에 단 거리 이름 표지판. mirror면 팔이 −X로 뻗는다(글자는 뒤집지 않는다).
 */
export function trafficLightGeometry(mirror: boolean, l: PropLayers): BufferGeometry {
  const armTilt = 0.05;
  const armY = (x: number) => 5.6 + x * Math.tan(armTilt);
  const parts: BufferGeometry[] = [
    part(new BoxGeometry(0.46, 0.06, 0.46).translate(0, 0.03, 0), { layer: l.galv, uv: [0.5, 0.5] }),
    part(new CylinderGeometry(0.16, 0.18, 0.42, 12).translate(0, 0.27, 0), { layer: l.galv, uv: [1, 0.4] }),
    part(new CylinderGeometry(0.1, 0.13, 6, 12, 1, true).translate(0, 3, 0), { layer: l.galv, uv: [0.7, 6] }),
    part(new SphereGeometry(0.105, 10, 4, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 6, 0), { layer: l.galv, uv: [0.6, 0.2] }),
    part(new CylinderGeometry(0.06, 0.095, 4.3, 10, 1, true).translate(0, 2.15, 0).rotateZ(-Math.PI / 2 + armTilt).translate(0, 5.6, 0), {
      layer: l.galv,
      uv: [0.5, 4.3],
    }),
    part(new BoxGeometry(0.3, 0.34, 0.24).translate(0.1, 5.6, 0), { layer: l.galv, uv: [0.3, 0.3] }),
    // 팔 끝 신호기 + 걸이
    part(new CylinderGeometry(0.025, 0.025, 0.16, 6, 1, true).translate(3.5, armY(3.5) - 0.13, 0), { layer: l.powder }),
    ...signalHead(3.5, armY(3.5) - 0.74, 0, l),
    // 기둥 신호기 + 받침
    part(new BoxGeometry(0.1, 0.1, 0.2).translate(0, 3.3, 0.15), { layer: l.powder }),
    ...signalHead(0, 3.3, 0.3, l),
    // 보행 신호(도로 쪽 +X를 본다)
    part(new BoxGeometry(0.22, 0.36, 0.34).translate(0.23, 2.6, 0), { layer: l.powder, uv: [0.3, 0.4] }),
    part(new PlaneGeometry(0.24, 0.26).rotateY(Math.PI / 2).translate(0.342, 2.6, 0), { layer: l.galv, glow: GLOW.walk, tint: [0.12, 0.1, 0.08] }),
    // 누름 버튼 상자
    part(new BoxGeometry(0.09, 0.16, 0.1).translate(0.15, 1.1, 0), { layer: l.paint, tint: [0.75, 0.62, 0.15] }),
  ];
  let body = merge(parts);
  if (mirror) body = flipWinding(body.scale(-1, 1, 1));
  // 팔에 단 거리 이름 표지판(앞뒤 ±Z 면에 글자). 거울상이어도 글자는 그대로.
  const sx = mirror ? -1.9 : 1.9;
  const blade = signUv(new BoxGeometry(1.5, 0.34, 0.02), mirror ? 3 : 1, [4, 5]).translate(sx, armY(1.9) - 0.32, 0);
  const clamps = new BoxGeometry(0.04, 0.2, 0.03);
  const g = merge([
    body,
    part(blade, { layer: l.sign }),
    part(clamps.clone().translate(sx - 0.5, armY(1.9) - 0.1, 0), { layer: l.galv }),
    part(clamps.translate(sx + 0.5, armY(1.9) - 0.1, 0), { layer: l.galv }),
  ]);
  return g;
}

/** 검은 강철 볼라드(높이 약 1m, 흰 반사띠). */
export function bollardGeometry(l: PropLayers): BufferGeometry {
  const profile = [
    [0.115, 0],
    [0.115, 0.035],
    [0.098, 0.07],
    [0.092, 0.1],
    [0.092, 0.88],
    [0.086, 0.95],
    [0.058, 1.0],
    [0, 1.016],
  ].map(([r, y]) => new Vector2(r, y));
  return merge([
    part(new LatheGeometry(profile, 14), { layer: l.powder, tint: [1.3, 1.3, 1.3], uv: [0.6, 1] }),
    part(new CylinderGeometry(0.0945, 0.0945, 0.07, 14, 1, true).translate(0, 0.82, 0), { layer: l.paint, tint: [0.95, 0.95, 0.9], uv: [0.6, 0.07] }),
  ]);
}

/** 길거리 휴지통: 세로 골이 진 짙은 초록 원통 + 검은 돔 뚜껑 + 받침. */
export function binGeometry(l: PropLayers): BufferGeometry {
  // 정점 하나 걸러 반지름을 줄여 세로 골을 만들고, 면마다 법선을 따로 둬 골이 음영으로 보이게 한다.
  const ring = new CylinderGeometry(0.255, 0.24, 0.8, 32, 1, true);
  const rp = ring.getAttribute('position');
  for (let i = 0; i < rp.count; i++) if ((i % 33) % 2 === 1) rp.setXYZ(i, rp.getX(i) * 0.94, rp.getY(i), rp.getZ(i) * 0.94);
  const body = ring.toNonIndexed();
  ring.dispose();
  body.computeVertexNormals();
  body.setIndex(Array.from({ length: body.getAttribute('position').count }, (_, i) => i));
  body.translate(0, 0.46, 0);
  const dome = new SphereGeometry(0.27, 18, 4, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.32, 1).translate(0, 0.9, 0);
  return merge([
    part(new CylinderGeometry(0.27, 0.29, 0.06, 18).translate(0, 0.03, 0), { layer: l.powder, uv: [1.7, 0.06] }),
    part(body, { layer: l.paint, tint: [0.09, 0.17, 0.12], uv: [1.6, 0.8] }),
    part(new CylinderGeometry(0.275, 0.275, 0.05, 24).translate(0, 0.875, 0), { layer: l.powder, uv: [1.7, 0.05] }),
    part(dome, { layer: l.powder, uv: [1.7, 0.3] }),
  ]);
}

/** 거리 이름 표지판: 가는 기둥 3m + 십자로 엇갈린 두 날개(위 날개는 ±Z, 아래 날개는 ±X 면에 글자). */
export function signGeometry(l: PropLayers): BufferGeometry {
  return merge([
    part(new CylinderGeometry(0.035, 0.035, 3, 8, 1, true).translate(0, 1.5, 0), { layer: l.galv, uv: [0.22, 3] }),
    part(new CylinderGeometry(0.042, 0.042, 0.05, 8).translate(0, 3.02, 0), { layer: l.galv }),
    part(signUv(new BoxGeometry(0.95, 0.24, 0.016), 0, [4, 5]).translate(0, 2.86, 0), { layer: l.sign }),
    part(signUv(new BoxGeometry(0.016, 0.24, 0.95), 2, [0, 1]).translate(0, 2.6, 0), { layer: l.sign }),
  ]);
}

/** 화분 흙(위를 보는 판). 화분 안쪽 크기 w×d, 높이 y. */
export function soilGeometry(w: number, d: number, y: number, l: PropLayers): BufferGeometry {
  return merge([part(new PlaneGeometry(w, d).rotateX(-Math.PI / 2).translate(0, y, 0), { layer: l.soil, uv: [w / 0.7, d / 0.7] })]);
}
