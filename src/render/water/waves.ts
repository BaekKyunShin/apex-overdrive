/**
 * 바다 수면의 거스트너 파(Gerstner wave) — CPU 참조 구현과 같은 식의 GLSL 생성기.
 *
 * 한 파의 점 이동(Catlike Coding·GPU Gems 1장 식, 진폭 a = 가파름 s / 파수 k):
 *   f  = k(D·p) − ωt,  ω = √(gk)(심해 분산 관계)
 *   P  = p + (Dx·a_h·cos f,  a_v·sin f,  Dz·a_h·cos f)
 * a_v = amp·a(높이), a_h = min(amp, 접힘 한계)·a(수평). 수평 변위가 가파름 합 × 배수 ≥ 1이 되면
 * 물마루가 고리처럼 접히므로 수평 쪽 배수만 한계에서 멈춘다(높이는 amp 그대로 커진다).
 * 법선은 두 접선 ∂P/∂x, ∂P/∂z의 외적(근사 없이) — CPU와 GPU가 같은 상수(waveTerms)로 계산한다.
 */

/** 거스트너 파 하나: 진행 방향(라디안, x축에서 z축 쪽으로), 파장(m), 가파름(kA, 0~1 — 합이 1 미만이어야 고리가 안 생긴다). */
export interface Wave {
  dir: number;
  length: number;
  steep: number;
}

export const G = 9.81;

/**
 * 바람(파가 나아가는) 방향. 바다는 해안선 남쪽(z가 작은 쪽)이라 파는 +z(북쪽)로 밀려와야 한다.
 * 정면(π/2)에서 17°쯤 기울여 안벽에 비스듬히 부딪치게 했다(정면이면 줄무늬가 안벽과 나란해 인공적으로 보인다).
 */
export const WIND_DIR = Math.PI / 2 - 0.3;

/**
 * 맑은 날 해안 도로 옆 바다(amp = 1): 먼바다 너울(60·38m) + 바람 물결(17·11m) + 잔물결(6·3.5m).
 * 진폭 a = s·L/2π → 0.105 · 0.079 · 0.122 · 0.096 · 0.062 · 0.036m.
 * 유의 파고 Hs = 4σ ≈ 0.61m(σ² = Σa²/2), 모든 파가 한 점에 겹치는 최악 마루~골 2Σa ≈ 1.0m.
 * 실제 바다 기준: 산들바람(보퍼트 3)의 파고 0.5~1m. 너울은 낮고 길게(H/L ≈ 0.01), 바람에 막 생긴 짧은 물결은
 * 가파르게(H/L 1/30~1/20 → kA 0.045~0.065) 했다 — 처음엔 짧은 파도 0.03 안팎이었는데, 수면 높이 2~3m에서 보면
 * 파 모양(마루·골 명암)이 안 보이고 잔물결 텍스처만 고르게 깔려 모래판처럼 보였다(lab/water.html로 비교).
 * 방향은 바람 방향 ±40° 안에서 긴 파일수록 바람에 가깝게 퍼뜨렸다.
 */
export const SEA_WAVES: readonly Wave[] = [
  { dir: WIND_DIR + 0.05, length: 60, steep: 0.011 },
  { dir: WIND_DIR - 0.3, length: 38, steep: 0.013 },
  { dir: WIND_DIR + 0.35, length: 17, steep: 0.045 },
  { dir: WIND_DIR - 0.55, length: 11, steep: 0.054 },
  { dir: WIND_DIR + 0.65, length: 6, steep: 0.064 },
  { dir: WIND_DIR - 0.68, length: 3.5, steep: 0.064 },
];

/** 셰이더·CPU가 같이 쓰는 파 하나의 상수. */
export interface WaveTerm {
  /** 진행 방향 단위 벡터(x, z). */
  dx: number;
  dz: number;
  /** 파수 2π/L. */
  k: number;
  /** 각진동수 √(gk). */
  omega: number;
  /** 진폭(amp = 1일 때) s/k. */
  a: number;
  /** 이 파를 끄기 시작·끝내는 격자 간격(m): L/6 · L/3. */
  lodLo: number;
  lodHi: number;
}

export function waveTerms(waves: readonly Wave[]): WaveTerm[] {
  return waves.map((w) => {
    const k = (2 * Math.PI) / w.length;
    return {
      dx: Math.cos(w.dir),
      dz: Math.sin(w.dir),
      k,
      omega: Math.sqrt(G * k),
      a: w.steep / k,
      lodLo: w.length / 6,
      lodHi: w.length / 3,
    };
  });
}

/** 수평 변위 배수의 한계: 가파름 합 × 배수가 0.95를 넘지 않게(물마루가 접히지 않게). */
export function foldLimit(waves: readonly Wave[]): number {
  const sum = waves.reduce((s, w) => s + w.steep, 0);
  return sum > 0 ? 0.95 / sum : Infinity;
}

function smoothstep(e0: number, e1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

/**
 * 격자 간격 spacing(m)에서 파장 length인 파를 얼마나 남길지(1 = 그대로, 0 = 끔).
 * 한 파장에 정점이 6개 이상이면 그대로, 3개 이하면 끈다 — 성긴 먼 격자가 짧은 파를 잘못 짚어 일렁임이 깨지는 것(앨리어싱)을 막는다.
 */
export function lodFade(length: number, spacing: number): number {
  return 1 - smoothstep(length / 6, length / 3, spacing);
}

export interface SeaSample {
  dx: number;
  dy: number;
  dz: number;
  nx: number;
  ny: number;
  nz: number;
}

/**
 * 세계 좌표(x, z), 시간 t(초), 진폭 배수 amp → 수면 점 이동(dx, dy, dz)과 법선(단위).
 * spacing(m)을 주면 그 격자 간격으로 표현할 수 없는 짧은 파를 뺀다(lodFade). CPU 참조 구현(시험·물보라 위치용).
 */
export function gerstner(x: number, z: number, t: number, waves: readonly Wave[], amp: number, spacing = 0): SeaSample {
  const q = Math.min(amp, foldLimit(waves));
  let dx = 0;
  let dy = 0;
  let dz = 0;
  // 접선 ∂P/∂x = (txx, txy, txz), ∂P/∂z = (tzx, tzy, tzz)
  let txx = 1;
  let txy = 0;
  let txz = 0;
  let tzx = 0;
  let tzy = 0;
  let tzz = 1;
  for (const w of waveTerms(waves)) {
    const fade = 1 - smoothstep(w.lodLo, w.lodHi, spacing);
    if (fade <= 0) continue;
    const f = w.k * (w.dx * x + w.dz * z) - w.omega * t;
    const s = Math.sin(f);
    const c = Math.cos(f);
    const av = amp * fade * w.a;
    const ah = q * fade * w.a;
    dx += w.dx * ah * c;
    dy += av * s;
    dz += w.dz * ah * c;
    txx -= w.k * w.dx * w.dx * ah * s;
    txy += w.k * w.dx * av * c;
    txz -= w.k * w.dx * w.dz * ah * s;
    tzx -= w.k * w.dx * w.dz * ah * s;
    tzy += w.k * w.dz * av * c;
    tzz -= w.k * w.dz * w.dz * ah * s;
  }
  // n = ∂P/∂z × ∂P/∂x (평평하면 (0,1,0))
  let nx = tzy * txz - tzz * txy;
  let ny = tzz * txx - tzx * txz;
  let nz = tzx * txy - tzy * txx;
  const l = Math.hypot(nx, ny, nz);
  nx /= l;
  ny /= l;
  nz /= l;
  return { dx, dy, dz, nx, ny, nz };
}

/** 파 목록의 높이 통계(amp 배수 적용): 유의 파고 4σ와 모든 파가 겹칠 때의 마루~골 상한 2Σa. */
export function seaHeightStats(waves: readonly Wave[], amp: number): { significant: number; crestToTroughBound: number } {
  const terms = waveTerms(waves);
  const variance = terms.reduce((s, w) => s + (amp * w.a) ** 2 / 2, 0);
  return { significant: 4 * Math.sqrt(variance), crestToTroughBound: 2 * amp * terms.reduce((s, w) => s + w.a, 0) };
}

/** 해안 감쇠: 안벽 바로 앞(거리 0 이하) 0.25, 60m 밖 1. 그 사이는 부드럽게(smoothstep). */
export const SHORE_FADE = { near: 0.25, range: 60 } as const;

/** 해안까지 거리 d(m, 바다 쪽 양수) → 파 진폭 배수. 얕은 연안은 파가 부서져 낮아지고, 안벽 반사가 남는 정도만 둔다. */
export function shoreFade(d: number): number {
  return SHORE_FADE.near + (1 - SHORE_FADE.near) * smoothstep(0, SHORE_FADE.range, d);
}

/** GLSL float 리터럴(항상 소수점, 지수 표기 없음). */
export function glf(v: number): string {
  if (!Number.isFinite(v)) throw new Error(`GLSL 상수가 유한하지 않다: ${v}`);
  let s = v.toFixed(9).replace(/0+$/, '');
  if (s.endsWith('.')) s += '0';
  if (s === '-0.0') s = '0.0';
  return s;
}

/**
 * 같은 파 목록을 GLSL 함수로 만든다(상수로 펼쳐 넣는다 — 반복문·배열 유니폼 없음).
 *  - `vec3 seaDisplaceLod(vec2 p, float t, float amp, float spacing, out vec3 n)`: p = 세계 (x, z), spacing = 그 자리 격자 간격(m)
 *  - `vec3 seaDisplace(vec2 p, float t, float amp, out vec3 n)`: 간격 0(모든 파)
 *  - `float seaShoreFade(float d)`: shoreFade와 같은 식
 * 반환값은 점 이동(dx, dy, dz), n은 단위 법선(세계 공간).
 */
export function wavesGlsl(waves: readonly Wave[]): string {
  const terms = waveTerms(waves);
  const limit = foldLimit(waves);
  const lines: string[] = [];
  lines.push(`// 거스트너 파 ${terms.length}개 — src/render/water/waves.ts가 생성(CPU gerstner()와 같은 식·상수)`);
  lines.push('vec3 seaDisplaceLod(vec2 p, float t, float amp, float spacing, out vec3 n) {');
  lines.push(Number.isFinite(limit) ? `  float q = min(amp, ${glf(limit)});` : '  float q = amp;');
  lines.push('  vec3 d = vec3(0.0);');
  lines.push('  vec3 tx = vec3(1.0, 0.0, 0.0);');
  lines.push('  vec3 tz = vec3(0.0, 0.0, 1.0);');
  lines.push('  float f; float s; float c; float w; float av; float ah;');
  terms.forEach((w, i) => {
    lines.push(`  // wave ${i}: ${waves[i]!.length} m`);
    lines.push(`  w = 1.0 - smoothstep(${glf(w.lodLo)}, ${glf(w.lodHi)}, spacing);`);
    lines.push(`  f = dot(p, vec2(${glf(w.k * w.dx)}, ${glf(w.k * w.dz)})) - ${glf(w.omega)} * t;`);
    lines.push('  s = sin(f); c = cos(f);');
    lines.push(`  av = amp * w * ${glf(w.a)}; ah = q * w * ${glf(w.a)};`);
    lines.push(`  d += vec3(${glf(w.dx)} * ah * c, av * s, ${glf(w.dz)} * ah * c);`);
    lines.push(
      `  tx += vec3(${glf(-w.k * w.dx * w.dx)} * ah * s, ${glf(w.k * w.dx)} * av * c, ${glf(-w.k * w.dx * w.dz)} * ah * s);`,
    );
    lines.push(
      `  tz += vec3(${glf(-w.k * w.dx * w.dz)} * ah * s, ${glf(w.k * w.dz)} * av * c, ${glf(-w.k * w.dz * w.dz)} * ah * s);`,
    );
  });
  lines.push('  n = normalize(cross(tz, tx));');
  lines.push('  return d;');
  lines.push('}');
  lines.push('vec3 seaDisplace(vec2 p, float t, float amp, out vec3 n) { return seaDisplaceLod(p, t, amp, 0.0, n); }');
  lines.push(
    `float seaShoreFade(float d) { return ${glf(SHORE_FADE.near)} + ${glf(1 - SHORE_FADE.near)} * smoothstep(0.0, ${glf(SHORE_FADE.range)}, d); }`,
  );
  return lines.join('\n') + '\n';
}
