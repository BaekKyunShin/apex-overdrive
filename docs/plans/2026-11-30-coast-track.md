# 해안 코스 + 실사 바다 구현 계획

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (또는 subagent-driven-development) to implement this plan task-by-task.

**Goal:** 직각 없는 쉬운 해안 코스(`coast`)를 추가하고, 메뉴에서 고른 트랙으로 달리게 하며, 바다를 물결이 실제로 일렁이는 실사 수면으로 바꾼다.

**Architecture:** 코스는 `filletLoop` 꼭짓점 데이터. 배경은 기존 도시 생성기(`buildCityScenery`)를 트랙별 설정(`TrackDef.scenery`)으로 일반화해 재사용. 바다는 `src/render/water/`에 순수 수학(거스트너 파·해안 거리·바다 상태)과 three 재질·카메라 추종 격자를 나눠 만들고, 기존 SSR 패스를 수면도 받게 확장. 트랙 전환은 `Game`의 트랙 의존 객체를 `loadTrack(def)` 한 곳에서 짓고 버린다.

**Tech Stack:** TypeScript, three 0.186.1(고정), postprocessing 6.39.5, Vitest(unit/browser/slow), Playwright, sharp(에셋 굽기).

**설계:** [`2026-11-30-coast-track-design.md`](2026-11-30-coast-track-design.md)

**공통 규칙(CLAUDE.md):** TDD · enum/생성자 매개변수 속성 금지 · 광원 수·후처리 목록 고정(세기만) · 커밋은 한국어 `type: 요약`(35자 이내), `git add`는 파일 하나씩 · `src/audio` 수정 금지(사운드 세션 작업 중) · 작업 디렉터리는 `.claude/worktrees/coast`(dev 서버는 `npx vite --config vite.agent.config.ts --port <빈 포트>`; 5173은 메인이 쓸 수 있다).

---

## 단계 A — 코스 데이터

### Task A1: 해안 코스 정의 + 레이아웃 시험

**Files:**
- Create: `src/data/tracks/coast.ts`
- Create: `src/data/tracks/coast.test.ts`
- Modify: `src/data/tracks/index.ts`

**Step 1: 실패하는 시험** — `city.test.ts`를 본떠 다음을 검사한다.

```ts
import { describe, expect, it } from 'vitest';
import { buildRacingLine } from '../../sim/ai/racingLine';
import { buildTrack } from '../../sim/track/track';
import { CITY_CIRCUIT } from './city';
import { COAST_CIRCUIT } from './coast';

const track = buildTrack(COAST_CIRCUIT.layout);
const minRadius = (t = track) => {
  let r = Infinity;
  for (let i = 0; i < t.count; i++) {
    const k = Math.abs(t.curvature[i]!);
    if (k > 1e-6) r = Math.min(r, 1 / k);
  }
  return r;
};

describe('Crescent Bay Circuit 레이아웃', () => {
  it('길이 3.0~3.6km', () => {
    expect(track.length).toBeGreaterThan(3000);
    expect(track.length).toBeLessThan(3600);
  });
  it('가장 좁은 코너 반지름 80m 이상(직각·헤어핀 없음)', () => {
    expect(minRadius()).toBeGreaterThanOrEqual(80);
  });
  it('100m 안에서 방향이 60° 넘게 꺾이지 않는다', () => {
    const win = Math.round(100 / track.spacing);
    for (let i = 0; i < track.count; i++) {
      const j = (i + win) % track.count;
      const dot = track.tx[i]! * track.tx[j]! + track.tz[i]! * track.tz[j]!;
      expect(dot).toBeGreaterThan(Math.cos((60 * Math.PI) / 180));
    }
  });
  it('도로 폭 16m, 런오프 8m 이상', () => {
    for (let i = 0; i < track.count; i += 5) {
      expect(track.halfWidth[i]! * 2).toBeGreaterThanOrEqual(15.9);
      expect(track.wallLeft[i]! - track.halfWidth[i]!).toBeGreaterThanOrEqual(8);
      expect(track.wallRight[i]! - track.halfWidth[i]!).toBeGreaterThanOrEqual(8);
    }
  });
  it('서로 다른 구간의 도로·벽이 겹치지 않는다', () => { /* city.test.ts와 같은 검사 */ });
  it('출발선이 직선 위(앞뒤 120m 곡률 거의 0)', () => { /* city.test.ts와 같은 검사, ±60 샘플 */ });
  it('레이싱 라인 최저 속도가 도심보다 훨씬 높다(쉬움의 수치 기준)', () => {
    const opts = { margin: 1.5, lateralAccel: 10, brakeAccel: 9, topSpeed: 90 };
    const minV = (l: ReturnType<typeof buildRacingLine>) => Math.min(...l.speed);
    const coast = minV(buildRacingLine(track, opts));
    const city = minV(buildRacingLine(buildTrack(CITY_CIRCUIT.layout), opts));
    expect(coast).toBeGreaterThan(28); // ≈100km/h
    expect(coast).toBeGreaterThan(city * 1.8);
  });
});
```

(`track.halfWidth`·`wallLeft`·`curvature`·`tx` 등 필드 이름은 `src/sim/track/track.ts`의 `Track` 클래스로 확인. `RacingLine`의 속도 배열 이름도 `src/sim/ai/racingLine.ts`에서 확인해 맞춘다.)

**Step 2:** `npx vitest run src/data/tracks/coast.test.ts` → 모듈 없음으로 FAIL.

**Step 3: 구현** — 첫 안(시험이 통과할 때까지 꼭짓점·반지름을 조정한다. `lab/track.html`로 평면도 확인):

```ts
import { filletLoop, type FilletVertex } from '../../sim/track/fillet';
import type { TrackDef } from './types';

/**
 * Crescent Bay Circuit — 해안 도로 서킷(약 3.3km), 쉬운 코스.
 * 서쪽 출발 직선(관중석·피트) → 북쪽 도심 S자 → 동쪽 내리막 → 남쪽 바다를 끼고 길게 휘는 해안 스위퍼.
 * 직각·헤어핀·시케인 없이 반지름 80m 이상의 곡선만. 도로 16m, 런오프 9m.
 */
const W = { width: 16, runoffLeft: 9, runoffRight: 9 };
const VERTICES: FilletVertex[] = [
  { x: 0, z: -300, r: 110, y: 0.6, ...W },
  { x: 0, z: 420, r: 120, y: 3, ...W },
  { x: 300, z: 560, r: 220, y: 6, ...W },
  { x: 620, z: 430, r: 180, y: 8, ...W },
  { x: 900, z: 560, r: 200, y: 7, ...W },
  { x: 1150, z: 300, r: 140, y: 4, ...W, bank: 2 },
  { x: 1000, z: -220, r: 260, y: 1, ...W, bank: 3 },
  { x: 500, z: -420, r: 600, y: 0.6, ...W, bank: 2 },
];
const fillet = filletLoop(VERTICES, { straightStep: 45, arcStep: 5 });

export const COAST_CIRCUIT: TrackDef = {
  id: 'coast',
  name: { ko: '크레센트 베이 서킷', en: 'Crescent Bay Circuit' },
  theme: 'coastal',
  laps: 3,
  startS: 250, // 시험(출발선 직선)이 통과하도록 조정
  layout: { points: fillet.points, defaultWidth: 16, defaultRunoff: 9, defaultRunoffSurface: 'asphalt' },
};
```

`index.ts`: `TRACKS = [CITY_CIRCUIT, COAST_CIRCUIT, PROVING_GROUND]`.

**Step 4:** 시험 통과 + `npm test`(메뉴 모델 시험 등이 트랙 수를 가정하면 고친다).

**Step 5: 커밋** `feat(트랙): 해안 코스 레이아웃 추가`

### Task A2: AI 완주(느린 시험)

**Files:** Create `src/sim/ai/coastLap.slow.test.ts` — `cityLap.slow.test.ts`와 같은 구조(12종 마른 노면 벽 접촉 0, 빗길 3종). 시간 상한은 처음 실행 결과 + 10%로 정한다.

Run: `npx vitest run --project slow src/sim/ai/coastLap.slow.test.ts` (프로젝트 이름은 `vitest.config.ts`로 확인) → 통과.

커밋 `test(트랙): 해안 코스 AI 완주 시험 추가`

---

## 단계 B — 배경 설정 일반화

### Task B1: 도심 배치 특성 시험(리팩터링 전 고정)

**Files:** Modify `src/render/track/scenery/cityPlan.test.ts`

지금 `planCity(cityTrack, CITY_CIRCUIT, CITY_OVERPASS, 7, 1)` 결과를 요약(건물·스카이라인·가로등·나무·교각 개수 + 앞 20개 건물의 x·z·h·style 반올림)해 `toMatchInlineSnapshot()`으로 고정한다. 품질 0.55·0.8도 개수만. 통과 확인 후 커밋 `test(배경): 도심 배치 회귀 시험 추가`.

### Task B2: `TrackDef.scenery` 도입

**Files:**
- Modify: `src/data/tracks/types.ts` — `Overpass` 인터페이스를 여기로 옮기고 추가:
  ```ts
  /** 도시형 배경 설정(없으면 들판 배경). zoning: 건물 구역 판정 방식. */
  export interface CitySceneryDef {
    zoning: 'city' | 'coast';
    overpass?: Overpass;
  }
  // TrackDef에: scenery?: CitySceneryDef;
  ```
- Modify: `src/data/tracks/city.ts` — `CITY_CIRCUIT.scenery = { zoning: 'city', overpass: CITY_OVERPASS }`(`CITY_OVERPASS` export는 유지).
- Modify: `src/data/tracks/coast.ts` — `scenery: { zoning: 'coast' }`.
- Modify: `cityPlan.ts` `planCity(track, def, seed, density)` — 고가는 `def.scenery?.overpass`에서. 고가가 없으면 고가 띠 예약·교각·가로등 고가 아래 건너뛰기를 생략. `Overpass` 타입은 types에서 다시 내보낸다(기존 import 유지용).
- Modify: `propsPlan.ts`(`planStreetProps`), `venue.ts`(`buildVenue`·`buildOverpass`), `city.ts` — 같은 방식으로 `overpass` 인자 제거·선택 처리.
- Modify: `trackScene.ts:55` — `def.scenery ? buildCityScenery(...) : undefined`. `Game.ts:374` — `if (this.def.scenery)`.

시험 먼저: `cityPlan.test.ts`에 "고가 없는 트랙에서 교각 0개, 예외 없음". B1 스냅숏이 그대로 통과해야 한다(도심 불변).

커밋 `refactor(배경): 트랙별 도시 배경 설정 분리`

### Task B3: 해안 구역 판정

**Files:** Modify `cityPlan.ts`, `cityPlan.test.ts`

- `zoneOf`를 `zoning`에 따라 고른다. `'city'`는 지금 식 그대로. `'coast'`는 해안 거리 `d = z - seaLimit(x)`(바다는 `z < seaLimit(x)`):
  - `d < 160` → `'seafront'`(새 구역): 리조트 호텔·콘도 — 유리 0.35 / 주거 0.45 / 사무 0.2, 높이 15~60m, 창고 없음.
  - `160 ≤ d < 450` → `'mid'`, `d ≥ 450` → `'downtown'`.
- 시험(코스트 트랙으로 `planCity`): 해안 160m 안 건물 중 창고 0, 평균 높이가 450m 밖 건물보다 낮다. 모든 건물이 바다·도로 위에 없다(`isSea`·`TrackField` 검사). 바다 구역이 남쪽 해안 구간 트랙 길이의 30% 이상에 붙어 있다(해안 도로 느낌의 수치 기준: 트랙 점에서 남쪽 `wall + 40m`가 바다인 비율).

커밋 `feat(배경): 해안 코스 건물 구역 판정 추가`

### Task B4: 화면 확인(평면도 + 실제 화면)

`lab/track.html`(트랙 선택이 없으면 `?track=` 쿼리 추가)에서 해안 평면도·건물 배치 확인. dev 서버 `/?track=coast&autopilot=1&laps=1&tod=day&weather=clear&quality=high`로 한 바퀴 눈으로 확인(스크린샷 4장 이상: 출발, 도심 S자, 해안 진입, 해안 스위퍼). 이상한 곳(건물이 도로에 붙음, 빈 땅, 관중석 위치)을 고친다.

---

## 단계 C — 트랙 전환(메뉴에서 고른 트랙으로 달리기)

### Task C1: 시작 트랙을 저장값에서

**Files:** `src/app/App.ts`(`launchFor`), `src/app/App.test.ts`

시험: `launchFor(parseLaunchParams(''), false, save{last.trackId:'coast'}).track === 'coast'`, 직접 실행(`?track=city`)은 쿼리 우선. 구현: 메뉴 경유일 때 `track: last.trackId`. 커밋 `feat(메뉴): 마지막 고른 트랙으로 시작`

### Task C2: `Game.loadTrack(def)` 추출

**Files:** `src/app/Game.ts`, Create `src/app/trackSwap.browser.test.ts`(또는 기존 Game 브라우저 시험이 있으면 그곳)

- 트랙에 묶인 것: `def`, `track`, `line`, `trackScene`, `passBy`, `lampLights`, `probe`(트랙 띠·장식), `hud.setTrack`, `rivals`, `startLine`, `gantryLights`, 반사맵 굽기(`env.apply`의 `bakeProps`). `readonly`를 풀고 생성자의 해당 줄들을 `loadTrack(def, seed)`로 옮긴다. 생성자는 `loadTrack`을 부른다.
- 옛 것 정리: `trackScene.dispose()` + 장면에서 제거, `lampLights.dispose()`, `probe.dispose()` 후 새로 만들어 하늘(`addStatic`)·띠·장식 다시 등록, `rivals.dispose()`, `gantryLights?.dispose()`.
- `PassBySounds`는 생성만 옮긴다(오디오 파일은 수정하지 않는다).
- 끝에 `applyConditions(false)`(반사맵 다시 굽기)와 `startRace`(메뉴면 `MENU_RIVALS`) 호출.
- 공개 메서드 `setTrack(id: string): void` — 같은 트랙이면 아무것도 안 한다.
- 시험(브라우저): city로 만든 뒤 `setTrack('coast')` → `raceSnapshot()`의 트랙 이름·길이가 바뀌고, 장면에 `track:city` 그룹이 남지 않고, `renderer.info.memory.geometries`가 두 번 왕복(city→coast→city) 뒤 처음과 ±5% 이내(누수 없음).
- 측정: 전환 시간(console.time). 300ms를 넘으면 메모해 두고 C3에서 가림막을 쓴다.

커밋 `refactor(게임): 트랙 짓기를 loadTrack으로 분리` → `feat(게임): 실행 중 트랙 바꾸기`

### Task C3: 메뉴 연결

**Files:** `src/app/App.ts`, `src/ui/menu/Menu.ts`(콜백 형식), `src/ui/menu/screens/setup.ts`, 해당 시험

- 콜백 `previewTrack(id)` 추가: 레이스 설정에서 트랙을 고르면 `STAGE.previewDelay` 뒤(연속 이동 중엔 마지막 것만) `game.setTrack(id)`.
- `start`: `beginRace({... trackId: l.trackId })` → `Game.beginRace`가 다른 트랙이면 `setTrack` 먼저.
- 전환이 300ms를 넘으면 메뉴 배경 위에 짧은 어둡게-밝게(0.25s) 가림막(kit 토큰 사용).
- 시험: setup 화면에서 트랙 칸 이동 → 콜백이 마지막 id로 한 번 불린다(가짜 타이머).
- E2E(`e2e/menu.spec.ts`): 레이스 설정에서 해안 트랙을 고르고 출발 → HUD 미니맵/자막에 `크레센트 베이 서킷`.

커밋 `feat(메뉴): 고른 트랙으로 출발`

---

## 단계 D — 실사 바다

> 목표는 "해안 도로에서 보는 진짜 바다". 수학은 순수 모듈로 시험하고, 화면은 `lab/coast.html`에서 반복해서 직접 보며 다듬는다. 기준 사진: 맑은 낮 해안 도로(짙은 남색 먼바다 + 청록 연안 + 해 반짝임 + 안벽 물거품), 노을 금빛 길, 밤 도시 불빛 반사.

### Task D1: 거스트너 파 수학(순수)

**Files:** Create `src/render/water/waves.ts`, `waves.test.ts`

```ts
/** 거스트너 파 하나: 방향(라디안), 파장(m), 가파름(0~1, 합이 1 미만이어야 고리가 안 생긴다), 위상 속도는 심해 분산 관계. */
export interface Wave { dir: number; length: number; steep: number }
export const SEA_WAVES: readonly Wave[] = [ /* 6개: 긴 너울 2(60·38m) + 중간 2(17·11m) + 짧은 2(6·3.5m), 바람 방향 ±40° 안에 퍼뜨림 */ ];
export const G = 9.81;
/** 세계 좌표(x, z), 시간 t, 진폭 배수 amp → 변위(dx, dy, dz)와 법선. CPU 참조 구현(시험·물보라 위치용). */
export function gerstner(x: number, z: number, t: number, waves: readonly Wave[], amp: number): { dx: number; dy: number; dz: number; nx: number; ny: number; nz: number };
/** 같은 파 목록을 GLSL 함수 `vec3 seaDisplace(vec2 p, float t, float amp, out vec3 n)`로 만든다(상수로 펼쳐 넣는다). */
export function wavesGlsl(waves: readonly Wave[]): string;
/** 해안까지 거리 d(m) → 파 진폭 배수(안벽 바로 앞 0.25, 60m 밖 1). */
export function shoreFade(d: number): number;
```

시험: 법선 단위 길이, 평평한 바다(amp 0)는 변위 0·법선 (0,1,0), 가파름 합 < 0.9, 시간 주기성(긴 너울 주기 뒤 같은 높이), 최대 높이 ≤ 진폭 합, `shoreFade` 단조 증가·경계값, `wavesGlsl` 출력에 파 개수만큼 항이 있고 `seaDisplace`가 들어 있음.

커밋 `feat(바다): 거스트너 파 수학 추가`

### Task D2: 바다 상태(시간대·날씨 → 바다 값)

**Files:** Create `src/render/water/seaState.ts`, `seaState.test.ts`

`seaState(c: Conditions)` → `{ amp, chop, deep: Rgb, shallow: Rgb, sss: number, foam: number, rainRipples: number, roughness: number }`. 맑음 1.0, 비 1.7(+빗방울 파문), 안개 0.6, 눈 0.9. 밤은 물색을 어둡게(하늘·불빛 반사가 주인공). 시험: 값 범위, 비 > 맑음 > 안개, 밤 deep 밝기 < 낮.

커밋 `feat(바다): 시간대·날씨별 바다 상태 추가`

### Task D3: 해안 거리 텍스처 + 카메라 추종 격자(순수 지오메트리)

**Files:** Create `src/render/water/shoreField.ts`(+시험), `src/render/water/oceanGrid.ts`(+시험)

- `shoreField(seaEdge)`: x 1m 간격 `Float32Array`(해안선 z) + `x0`, `step` → 셰이더용 `DataTexture`(R32F, 1×N)로 만드는 함수는 따로(three). 시험: 표본점 사이 보간, 범위 밖은 끝값.
- `oceanGrid({ inner: 1.0, rings: 140, segments: 256, outer: 8000 })`: 원점 중심 동심 고리 격자. 반지름 간격이 안쪽 1m에서 바깥으로 기하급수 증가. 시험: 정점 수 ≤ 40k, 첫 고리 간격 ≤ 1.2m, 마지막 반지름 ≥ outer, 삼각형이 뒤집히지 않음(모두 위를 향함).

커밋 `feat(바다): 해안 거리장·수면 격자 추가`

### Task D4: 바다 수면 텍스처 굽기(자체 제작)

**Files:** Create `scripts/assets/ocean.mjs`; 출력 `public/assets/water/ocean_normal.png`(1024², 이음매 없는 법선), `public/assets/water/ocean_foam.png`(512², 물거품 무늬)

- 법선: 정수 파수 벡터만 쓰는 스펙트럼 합(필립스 스펙트럼 진폭, 무작위 위상, 시드 고정) → 높이장 → 법선(이음매 없음). 물거품: 여러 옥타브 셀룰러/값 노이즈를 이음매 없게. sharp로 PNG 저장.
- 자체 제작물이라 `credits.json` 항목 없음(로고와 같은 취급) — 첫 줄 주석에 하는 일·실행법.
- `CLAUDE.md` 에셋 파이프라인 절에 한 줄 추가.

커밋 `feat(바다): 수면 법선·물거품 텍스처 굽기`

### Task D5: 바다 재질·메시(`ocean.ts`)

**Files:** Create `src/render/water/ocean.ts`, `ocean.browser.test.ts`; Modify `src/render/track/scenery/city.ts`(현재 `buildWater` 자리), `src/render/track/terrain.ts`(`buildWater`는 들판 테마용으로 남기거나 제거 — 쓰는 곳 확인)

- `buildOcean({ seaEdge, level: -1.2, quality })` → `{ mesh, applyConditions(c), dispose() }`.
- 메시: `oceanGrid` 격자. `onBeforeRender`에서 카메라 x·z로 옮기되 바깥 고리 간격 단위로 맞춰(스냅) 정점이 미끄러지지 않게. `frustumCulled = false`.
- 재질: `MeshStandardMaterial` + `patchMaterial`(key `'apex-ocean'`). 정점: `wavesGlsl` 변위 × `shoreFade(해안 거리)` × 먼 거리 감쇠, 해안선 북쪽(육지)은 수면을 땅 아래로 내림. 프래그먼트:
  - 법선 = 파 해석 법선 + 법선 텍스처 두 장(다른 방향·속도·축척) 섞기, 거리에 따라 잔물결을 줄이고 거칠기를 올림(먼 바다가 반짝이 점 대신 부드러운 하늘 반사로).
  - 물색: 시선 각·파 높이로 `deep`↔`shallow`, 물마루에 해 쪽 하위 산란(`sss`).
  - 물거품: 해안 거리 띠(안벽 앞 0~6m, 파 위상으로 밀려왔다 빠짐) + 물마루 가파름, 거품 텍스처로 모양. 거품은 거칠게·하얗게.
  - 비: 빗방울 파문(젖은 노면 `wetSurface`의 파문 함수가 재사용 가능하면 재사용).
  - 반사는 표준 재질의 환경 반사(PMREM) + 프레넬. SSR은 D6.
- 품질: low는 파 2개·격자 성김·텍스처 한 장, high는 전부(`#define`으로 만들 때 고정 — 실행 중 재컴파일 없음).
- 시험(브라우저): 셰이더 컴파일 오류 없음(세 품질), 맑은 낮 렌더에서 수면 픽셀 평균색이 파란 계열·검정 아님, 시간이 흐르면 같은 픽셀 색이 변한다(일렁임), 해안선 북쪽에 물이 안 보인다.

커밋 `feat(바다): 일렁이는 실사 수면 추가`

### Task D6: 수면 화면 공간 반사(건물·차·불빛이 물에 비침)

**Files:** Modify `src/render/core/ssrState.ts`, `src/render/core/ssr.ts`, `src/render/water/ocean.ts`; 시험 `ssr.browser.test.ts`·`ocean.browser.test.ts`

- 지금 SSR은 젖음 ≥ 0.35일 때만 돈다. 수면은 날씨와 무관하게 반사를 받아야 하므로:
  - `WATER_SSR_UNIFORMS.uWaterSsrOn`(수면용) 분리 — 노면의 `uSsrOn`(젖음 조건)은 그대로 둔다(마른 날 노면이 반사를 받으면 안 된다).
  - 패스 동작 조건 = 노면 반사 활성 **또는** (수면 수신자 있음 && 품질 high/medium). 수신자 등록은 `trackReflectionPass`처럼 개수로.
  - 수면은 `uWaterSsrOn`일 때 알파에 −반사 세기(프레넬 비례)를 적고 `ssrRadiance`로 환경 반사를 바꾼다(노면과 같은 약속).
- 추적이 "위로 튄 광선"을 가정하므로 수면 법선(거의 위)에서 그대로 쓰되, 물결로 흔들린 반사가 되게 화면 흔들기에 법선 xz를 넣는다.
- 시험: 마른 날 수면만 있을 때 패스가 돈다/노면 `uSsrOn`은 0, 품질 low에서는 안 돈다, 출력 알파는 1(`finishEffect` 약속, `pipeline.browser.test.ts`).
- 성능: high에서 해안 구간 프레임 시간 측정(DRS 단계가 내려가는지 F3로 확인). p95 16.8ms 넘으면 반사 해상도·광선 단계 조정.

커밋 `feat(바다): 수면 화면 공간 반사 추가`

### Task D7: 실사 안벽·방파석

**Files:** Modify `src/render/track/scenery/city.ts`(안벽 부분을 `src/render/water/seawall.ts`로 분리), Create `seawall.test.ts`(지오메트리), `scripts/assets/`에 바위 받기(기존 `props.mjs`·`textures.mjs` 방식, Poly Haven CC0), `public/assets/credits.json`

- 안벽 단면: 위 갓돌(폭 0.6m, 둥근 모서리) + 수직 면 + 물 닿는 아랫단(젖어 어둡고 이끼·따개비 띠 — 높이에 따라 색·거칠기). 재질은 기존 `concrete_*` 텍스처 또는 Poly Haven 콘크리트 벽(CC0), 세계 좌표 UV.
- 방파석: Poly Haven 바위 모델 2~3종(CC0, 삼각형 줄여 `public/assets/props/`)을 해안선을 따라 안벽 앞 물속에 인스턴싱(관중석·피트 앞 제외, 띄엄띄엄 구간). 물거품이 바위 둘레에도 생기도록 해안 거리장에 포함하거나 바위 위치로 거품 점 추가.
- 출처를 `credits.json`에 추가(크레딧 화면 자동 반영).
- 시험: 안벽 지오메트리 정점이 seaEdge를 따름, 바위가 도로·런오프와 겹치지 않음.

커밋 `feat(바다): 실사 안벽·방파석 추가`

### Task D8: 해안 확인용 랩 페이지

**Files:** Create `lab/coast.html`, `lab/coast.ts`

해안 코스 장면 + OrbitControls + 시간대·날씨 버튼 + 시간 정지/재생 + 품질 전환. 고정 시점 6개 버튼(해안 도로 운전자 눈높이, 안벽 근접, 만 전체, 노을 역광, 밤 해안, 비). 이 페이지로 D5~D7을 반복 조정한다. (배포 빌드에 안 들어감 — 기존 lab과 같음.)

커밋 `chore(랩): 해안 확인 페이지 추가`

### Task D9: 화면 다듬기(반복)

`lab/coast.html` 고정 시점 × 12가지 조건 스크린샷을 찍어 기준 사진과 비교하며 조정: 물색·프레넬·반짝임 세기, 먼 바다 거칠기, 거품 양, 파 진폭(운전자 눈높이에서 일렁임이 보이되 과하지 않게), 밤 반사, 안개 낀 수평선. 도심 코스 바다도 같이 확인(항구 구간). 조정값은 `seaState.ts`·`waves.ts` 상수에 모으고, 바꾼 이유를 주석에.

커밋 단위: 조정 묶음마다 `fix(바다): …`

---

## 단계 E — 마무리

### Task E1: 전체 검증

- `npm test`, `npm run test:browser`, `npm run test:slow`, `npm run typecheck`, `npm run build`, `npm run test:e2e`(4173에 낡은 preview가 떠 있지 않은지 먼저 확인).
- E2E 추가: `e2e/race.spec.ts`에 `?track=coast&laps=1&ai=7&autopilot=1&timescale=8&quality=low` 완주(@smoke 아님, 크로미움).
- 성능: 프로덕션 빌드, high, 1600×900, 해안 구간 노을·비 오는 밤 — 59~60fps, p95 ≤ 16.8ms.
- 스크린샷: 실제 플레이 화면 12가지 조합(해안 구간) + 근접 컷 → `docs/screenshots/coast-*.jpg`(용량 줄여서). 사용자에게 보여 준다.

### Task E2: 문서

- `CLAUDE.md` URL 표 `track`: `city`(기본)·`coast`·`proving`. 구조 절에 `src/render/water`.
- `docs/STATUS.md`: M5/M9 칸, 다음 할 일 1·2번 완료 처리, 검증 현황 숫자, 3-5절(해안 코스·실사 바다).
- 설계 문서 「현재 상태」 갱신.

커밋 `docs: 해안 코스·실사 바다 현황 기록`

### Task E3: 병합 준비

- `git fetch` 없이 메인 체크아웃의 `main`을 이 브랜치에 병합해 충돌 확인(`git merge main`). 사운드 세션의 `Game.ts` 변경과 충돌하면 양쪽 의도를 살려 해결하고 전체 시험 다시.
- 메인 병합은 사용자에게 알린 뒤(사운드 세션이 진행 중일 수 있다). 배포는 하지 않는다(사용자 승인 필요).

---

## 실행 순서·병렬화

- 직렬 의존: A1 → B2 → B3 → C2. D1~D4는 A·B·C와 독립(순수 모듈·스크립트).
- 병렬 안: ① 에이전트 1 — A·B·C(코스·배경·전환), ② 에이전트 2 — D1~D4(바다 수학·텍스처) 다른 워크트리에서. 이후 D5~D9(화면 반복)는 메인 세션이 직접 보며 진행(사실성이 핵심이라 눈으로 판단해야 한다).
