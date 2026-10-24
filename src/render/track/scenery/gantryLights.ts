import { AdditiveBlending, BufferGeometry, DataTexture, Float32BufferAttribute, Group, LinearFilter, Mesh, MeshBasicMaterial, Vector3 } from 'three';
import { GANTRY, toWorld, type GantryFrame } from './venueLayout';

/**
 * 출발 게이트 신호등 판 사각형(갠트리 좌표계: x = 왼쪽 +, y = 트러스 빔 밑면 기준 높이, z = 진행 방향).
 * venue.ts가 같은 값으로 신호등 간판(아틀라스 'lights')을 붙이고, 여기서는 그 그림의 렌즈 자리에 켜지는 등을 얹는다.
 */
export const LIGHT_PANEL = { x0: -2.15, x1: 2.15, y0: -1.15, y1: -0.1, z: -0.33 } as const;

/** 조절값. 색은 선형 HDR(블룸 문턱 1.2를 크게 넘겨야 번진다). */
export const GANTRY_LIGHTS = {
  /**
   * 켜진 렌즈 가운데·가장자리 색. ACES 톤매핑은 R≈2를 넘는 빨강을 주황·노랑으로 바래게 하므로(빨강이 초록으로 샘),
   * 가장자리는 R≈2의 진한 빨강으로 두고, 가운데만 블룸 문턱(밝기 1.2)을 조금 넘기되 파랑을 섞어
   * 노란 점이 아니라 분홍빛 흰 점(카메라에 찍힌 LED처럼)이 되게 한다.
   */
  core: [6.2, 0.04, 0.45] as const,
  rim: [2.2, 0.012, 0.01] as const,
  /** 꺼진 렌즈(어두운 붉은 유리). */
  off: [0.03, 0.0035, 0.003] as const,
  /** 렌즈 둘레 빛 번짐 판(반지름 m, 색): 가운데는 비워 렌즈 색을 지키고 둘레로 붉은 기운을 퍼뜨린다. */
  haloRadius: 0.75,
  halo: [1.4, 0.016, 0.012] as const,
  /** 렌즈 원 분할 수. */
  segments: 20,
  /** 판이 화면에서 이 폭(px) 이상이어야 갠트리 신호등이 보인다고 본다(HUD 신호등을 숨김). */
  minPixels: 40,
} as const;

/** 아틀라스 그림(venueSigns.ts drawLights)의 픽셀 배치: 504×128, 열 가운데 52 + 100c, 줄 가운데 38·90, 렌즈 반지름 21. */
const PX = { w: 504, h: 128, inset: 2, col0: 52, colStep: 100, rows: [38, 90], r: 21 } as const;

export interface LampSpot {
  /** 0 = 운전자 기준 왼쪽 첫 열(처음 켜지는 열). */
  column: number;
  /** 0 = 윗줄. */
  row: number;
  x: number;
  y: number;
  radius: number;
}

/** 신호등 렌즈 10개(5열 × 2줄)의 갠트리 좌표(x, y는 LIGHT_PANEL과 같은 기준). */
export function lampSpots(): LampSpot[] {
  const sx = (LIGHT_PANEL.x1 - LIGHT_PANEL.x0) / (PX.w - 2 * PX.inset);
  const sy = (LIGHT_PANEL.y1 - LIGHT_PANEL.y0) / (PX.h - 2 * PX.inset);
  const radius = PX.r * Math.min(sx, sy);
  const out: LampSpot[] = [];
  for (let column = 0; column < 5; column++)
    for (let row = 0; row < 2; row++)
      out.push({
        column,
        row,
        // −z를 보는 간판은 그림 왼쪽(u0)이 +x(운전자 왼쪽)에 붙는다.
        x: LIGHT_PANEL.x1 - (PX.col0 + column * PX.colStep - PX.inset) * sx,
        y: LIGHT_PANEL.y1 - (PX.rows[row]! - PX.inset) * sy,
        radius,
      });
  return out;
}

/** NDC(x, y: −1~1, z < 1 = 카메라 앞)와 화면 폭(px)으로 신호등 판이 잘 보이는지. */
export function panelOnScreen(ndc: { x: number; y: number; z: number }, widthPx: number): boolean {
  return ndc.z > -1 && ndc.z < 1 && Math.abs(ndc.x) < 0.92 && Math.abs(ndc.y) < 0.88 && widthPx >= GANTRY_LIGHTS.minPixels;
}

export interface GantryLights {
  group: Group;
  /** 판 가운데(월드). */
  readonly center: Vector3;
  /** 판 폭(m): 화면 크기 어림용. */
  readonly width: number;
  /** 켜진 열 수(0~5). 바뀔 때만 색을 고쳐 쓴다. */
  set(lightsOn: number): void;
  dispose(): void;
}

/** 빛 번짐 세기(r = 가운데 0 ~ 가장자리 1): 렌즈 안쪽은 비우고 렌즈 둘레에서 가장 밝다가 바깥으로 사라진다. */
export function haloAlpha(r: number): number {
  if (r >= 1) return 0;
  const t = Math.min(1, Math.max(0, (r - 0.12) / 0.3));
  return Math.pow(1 - r, 2.2) * t * t * (3 - 2 * t);
}

function haloTexture(): DataTexture {
  const n = 32;
  const data = new Uint8Array(n * n * 4);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const r = Math.hypot((i + 0.5) / n - 0.5, (j + 0.5) / n - 0.5) * 2;
      const k = (j * n + i) * 4;
      data[k] = data[k + 1] = data[k + 2] = 255;
      data[k + 3] = Math.round(haloAlpha(r) * 255);
    }
  const tex = new DataTexture(data, n, n);
  tex.magFilter = LinearFilter;
  tex.minFilter = LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/** 갠트리 신호등: 렌즈(불투명, 1회) + 빛 번짐(더하기 혼합, 1회). 월드 좌표로 구워 둔다. */
export function buildGantryLights(frame: GantryFrame): GantryLights {
  const lamps = lampSpots();
  const seg = GANTRY_LIGHTS.segments;
  const yB = GANTRY.clearance;
  const zLens = LIGHT_PANEL.z - 0.02;
  const zHalo = LIGHT_PANEL.z - 0.045;

  // 렌즈: 가운데 점 + 둘레 seg개 부채꼴. −z 쪽(그리드)에서 볼 때 반시계 = 앞면.
  const lensPos: number[] = [];
  const lensIdx: number[] = [];
  for (const l of lamps) {
    const base = lensPos.length / 3;
    lensPos.push(...toWorld(frame, l.x, yB + l.y, zLens));
    for (let k = 0; k < seg; k++) {
      const a = (k / seg) * Math.PI * 2;
      lensPos.push(...toWorld(frame, l.x - Math.cos(a) * l.radius, yB + l.y + Math.sin(a) * l.radius, zLens));
      lensIdx.push(base, base + 1 + k, base + 1 + ((k + 1) % seg));
    }
  }
  const lensGeo = new BufferGeometry();
  lensGeo.setAttribute('position', new Float32BufferAttribute(lensPos, 3));
  const lensColor = new Float32BufferAttribute(new Float32Array(lensPos.length), 3);
  lensGeo.setAttribute('color', lensColor);
  lensGeo.setIndex(lensIdx);
  const lensMat = new MeshBasicMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
  const lens = new Mesh(lensGeo, lensMat);
  lens.name = 'gantry:lamps';

  // 빛 번짐: 렌즈마다 판과 나란한 사각형 하나.
  const haloPos: number[] = [];
  const haloUv: number[] = [];
  const haloIdx: number[] = [];
  const hr = GANTRY_LIGHTS.haloRadius;
  for (const l of lamps) {
    const base = haloPos.length / 3;
    // (x 왼쪽 +이므로 화면 오른쪽 = −x)
    haloPos.push(...toWorld(frame, l.x + hr, yB + l.y - hr, zHalo), ...toWorld(frame, l.x - hr, yB + l.y - hr, zHalo));
    haloPos.push(...toWorld(frame, l.x - hr, yB + l.y + hr, zHalo), ...toWorld(frame, l.x + hr, yB + l.y + hr, zHalo));
    haloUv.push(0, 0, 1, 0, 1, 1, 0, 1);
    haloIdx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  const haloGeo = new BufferGeometry();
  haloGeo.setAttribute('position', new Float32BufferAttribute(haloPos, 3));
  haloGeo.setAttribute('uv', new Float32BufferAttribute(haloUv, 2));
  const haloColor = new Float32BufferAttribute(new Float32Array(haloPos.length), 3);
  haloGeo.setAttribute('color', haloColor);
  haloGeo.setIndex(haloIdx);
  const tex = haloTexture();
  // 안개를 섞으면 꺼진 판이 안개색으로 더해지므로 끈다.
  const haloMat = new MeshBasicMaterial({ map: tex, vertexColors: true, transparent: true, blending: AdditiveBlending, depthWrite: false, fog: false });
  const halo = new Mesh(haloGeo, haloMat);
  halo.name = 'gantry:glow';
  halo.visible = false;

  const group = new Group();
  group.name = 'gantry:lights';
  for (const m of [lens, halo]) {
    m.castShadow = false;
    m.receiveShadow = false;
    group.add(m);
  }

  const [cx, cy, cz] = toWorld(frame, 0, yB + (LIGHT_PANEL.y0 + LIGHT_PANEL.y1) / 2, LIGHT_PANEL.z);
  let shown = -1;
  const set = (lightsOn: number): void => {
    const on = Math.max(0, Math.min(5, Math.round(lightsOn)));
    if (on === shown) return;
    shown = on;
    const c = lensColor.array as Float32Array;
    const h = haloColor.array as Float32Array;
    lamps.forEach((l, k) => {
      const lit = l.column < on;
      const core = lit ? GANTRY_LIGHTS.core : GANTRY_LIGHTS.off;
      const rim = lit ? GANTRY_LIGHTS.rim : GANTRY_LIGHTS.off;
      const base = k * (seg + 1) * 3;
      c.set(core, base);
      for (let v = 1; v <= seg; v++) c.set(rim, base + v * 3);
      for (let v = 0; v < 4; v++) h.set(lit ? GANTRY_LIGHTS.halo : [0, 0, 0], (k * 4 + v) * 3);
    });
    lensColor.needsUpdate = true;
    haloColor.needsUpdate = true;
    halo.visible = on > 0;
  };
  set(0);

  return {
    group,
    center: new Vector3(cx, cy, cz),
    width: LIGHT_PANEL.x1 - LIGHT_PANEL.x0,
    set,
    dispose() {
      lensGeo.dispose();
      haloGeo.dispose();
      lensMat.dispose();
      haloMat.dispose();
      tex.dispose();
    },
  };
}
