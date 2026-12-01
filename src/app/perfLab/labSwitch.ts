import type { Material, Mesh, Object3D } from 'three';

/**
 * 성능 실험실(개발·측정 빌드 전용) 스위치: 패스 하나를 건너뛰거나(pass) 이름 경로가 맞는 메시를 숨긴다(hide).
 * 끄는 동안 화면은 달라져도 셰이더는 그대로다(재컴파일 없음) — 켜고 끈 프레임 간격의 차이가 그 일의 몫이다.
 */
export const PASS_SWITCHES = [
  /** 태양 그림자맵 다시 그리기(지난 맵을 그대로 쓴다). */
  'shadow',
  /** 차 반사 프로브 면 갱신 + 필터. */
  'probe',
  /** 반사 프로브 면 그리기만(필터는 그대로). */
  'probefaces',
  /** 반사 프로브 필터(cubeUV 굽기)만. */
  'probefilter',
  /** N8AO. */
  'ao',
  /** 젖은 노면 반사. */
  'ssr',
  /** 눈 적응(측광·적응). */
  'ae',
  /** 블룸 흐림(밝은 곳 뽑기·밉맵 흐림, 지난 결과를 그대로 섞는다). */
  'bloom',
  /** 비·눈 입자. */
  'precip',
  /** 가로등 실제 점광원 갱신(밤). */
  'lamps',
  /** 상대 차(AI) 전부 숨김. */
  'rivals',
  /** 그림자맵에서 트랙 장면(정적 물체)만 빼고 그린다(차만 그림자를 드리운다) — 정적 그림자 캐시가 아낄 수 있는 최대치. */
  'staticshadow',
  /**
   * 불투명 물체를 three 기본(재질 번호 먼저) 대신 앞→뒤(깊이, drawOrder.ts) 순으로 그린다(끈 쪽 = 앞→뒤, 감소가 양수면 앞→뒤가 싸다).
   * 이 맥에서는 상한 없는 간격이 줄지 않아 게임에는 넣지 않았다(설계 3-4절 ⑤) — 다른 GPU에서 다시 잴 때 쓴다.
   */
  'depthsort',
] as const;
export type PassSwitch = (typeof PASS_SWITCHES)[number];

export type LabSwitch = { kind: 'pass'; name: PassSwitch } | { kind: 'hide'; pattern: RegExp; source: string };

export function parseSwitch(spec: string): LabSwitch | undefined {
  const s = spec.trim();
  if ((PASS_SWITCHES as readonly string[]).includes(s)) return { kind: 'pass', name: s as PassSwitch };
  if (s.startsWith('hide:')) {
    const body = s.slice(5);
    if (!body) return undefined;
    try {
      return { kind: 'hide', pattern: new RegExp(body, 'i'), source: s };
    } catch {
      return undefined;
    }
  }
  return undefined;
}

/** 주소의 `off=` 목록(쉼표): 처음부터 꺼 둘 스위치. */
export function parseOffList(search: string): { switches: LabSwitch[]; unknown: string[] } {
  const raw = new URLSearchParams(search).get('off');
  const switches: LabSwitch[] = [];
  const unknown: string[] = [];
  if (!raw) return { switches, unknown };
  for (const part of raw.split(',')) {
    if (!part.trim()) continue;
    const s = parseSwitch(part);
    if (s) switches.push(s);
    else unknown.push(part.trim());
  }
  return { switches, unknown };
}

/** 메시마다 '조상 이름/…/이름' 경로. 이름이 없으면 부모 안 번호와 재질 종류(`#3:MeshStandardMaterial`). */
export function meshPaths(root: Object3D): Map<Mesh, string> {
  const out = new Map<Mesh, string>();
  const walk = (o: Object3D, prefix: string, index: number): void => {
    const mesh = o as Mesh;
    let label = o.name;
    if (!label) {
      const mat = mesh.isMesh ? (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) : undefined;
      label = `#${index}:${(mat as Material | undefined)?.type ?? o.type}`;
    }
    const path = prefix ? `${prefix}/${label}` : label;
    if (mesh.isMesh) out.set(mesh, path);
    o.children.forEach((c, i) => walk(c, path, i));
  };
  walk(root, '', 0);
  return out;
}
