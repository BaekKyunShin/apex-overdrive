# 기록 도전 구현 계획

> **완료(2026-12-07): Task 1~19 모두 끝.** 기록 도전(온라인화 1-a)이 다 들어갔고 `main`을 합쳐(AI 교착 수정·실력 82~92%, README·LICENSE) 전체 시험을 다시 돌렸다. 마지막에 람보르기니 짧은 이름을 「SVJ」 → 「Aventador」로. `main` 병합·배포는 사용자 승인 후. 결과 요약·알려진 문제는 `docs/STATUS.md` 3-13절, 다음(1-b)은 4-1절.

> 현재 상태(2026-12-05): Task 1~7 완료(코드 리뷰 반영으로 API가 계획 코드와 달라짐 — `GhostRecorder.begin(run)`/`onTick(run, input, r)`, `SIM_STEP`/`MARK_M`(`src/sim/step.ts`), `SoloRun`이 드리프트 점수·부스트 충전, `placeAt`이 새 차 상태로 초기화, 결정론·기준값 시험은 unit 프로젝트, 기준값 6경우(보조 0·1·2, 핸드브레이크, 평지 펄스)). Task 8~10 완료(리뷰 반영: 시간 차는 표지끼리 + 멈춤 하한, `ChallengeSession.opponent`/`opponentEntry`(이번 판이 겨루는 기록 — 감속 주행까지)와 `target`(다음 판 상대) 분리, `starts`(시작한 판 수)·`attempts`(끝낸 판 수), `reset()`이 저장 안 된 결승을 먼저 저장, 세션이 `setup`에서 접지·보조를 만든다, `KeyboardInput.clearPresses()`, 편집 칸 키는 건드리지 않음, `outcomeView(r, lapMs, saved)`·결과 종류 first/best/unsaved/carBest/tie/close/slower, 같은 시각 「최고 기록과 같은 시각」, 생성자 `new ChallengeSession(store, setup, { track, startS }, vehicle, start, { keepInputs })`). Task 11 완료(색 패스는 `depthWrite` + Less + `gl_FragDepth = z ∓ 2^-22`(겹친 면 두 번 섞임 방지, 표준·로그·뒤집힌 깊이 모두 대응), 깊이 짝은 색 메시의 자식, 접지 그림자·렌즈·가까운 버전 메시는 떼어 냄(램프 속이 고스트 셰이더로 빛남), `apply(conditions)`(시간대 세기·전조등)·`update(pose, cam, dt, fade)`, `lab/ghost.html`. 고스트 아래 옅은 AO는 받아들임(사용자 스크린샷에서 다시 봄). 사용자가 「차가운 흰빛」 느낌 유지로 결정). Task 12~13 완료(`showChallengeResult(view)`는 키 인자 없음, `setRetryKey`는 `ControlsHint`, 안내 카드는 Enter를 직접 듣지 않음, `RewardVoice.record()`, `lab/hud.html?challenge=…`). Task 14·16 완료(리뷰 반영: 반투명한 차 시각은 화면의 내 차와 같은 `ghostTimeMs = (ticks − 1 + alpha) × 틱`(계획의 `run.timeMs + alpha × 틱`은 한 틱 앞섬), 기본 색은 Game이 기록에 `STOCK_PAINT = -1`로 남김(App은 색을 그대로 넘긴다), 내 차와 겹치면 흐림 `overlapFade`(내 차 진행 방향 기준 앞뒤·옆 겹침 — 같은 줄 겹침 0, 옆으로 맞닿음 1, 카메라 거리 흐림에 곱함), 2초 신호등은 다시 시작 경로(⌫·메뉴의 다시 시작 = `retryChallenge`)에서만(메뉴에서 같은 조건으로 다시 와 묶음을 이어 써도 4초), 안내 카드가 떠 있는 동안 ⌫는 무시, 결과 판이 뜨면 `Hud.showChallengeResult`가 루트 클래스 `is-result`로 미니맵·계기를 걷음, 결승 결과 내기는 다음 작업으로 미루고 실패해도 `safeFinishView`로 결과 화면까지, 메뉴 결과 화면은 Task 15 전까지 레이스와 같은 R 다시 시작 · M 메뉴로(⌫는 아직 결과 화면에서 안 됨), 주소로 바로 달릴 때 쓰는 `Game.setup`(지금 차·색·트랙·조건), 묶음 다시 쓰기는 설정·`Vehicle` 객체·`Track` 객체가 모두 같을 때만, 메뉴의 기록 도전 출발은 App의 `beginChallenge(savedSetup())`). 이후 Task는 실제 코드를 기준으로 한다.
>
> UX 검토 결정 반영(2026-12-05, Task 17 전 — 설계 2절이 기준): 반투명한 차 밤·안개 윤곽·미등(유니폼 `uRimLight`·`uTailFloor`)과 테두리 얼음빛(그때 `#9ad7ff`, 아래 2차 검토에서 `#c4e8ff`), 타워 차이 시안 B(랩 시간 옆, 1280에서 24px), 결과 판이 뜨면 타워도 걷음·NEW BEST 보라 판·이번 `--best`·차이 `--gain`(tone `gain`)·같은 시각 `±0.000`, 결과 종류 `carFirst` 추가(2차 검토에서 다시 뺐다 — 아래)(carBest는 제목만), 안내 카드 문구(숫자 예시 둘), 이름표 「내 최고 기록」(고리 없음, `TAG_FAR_SCALE` 0.92), 메뉴 문구(노면 한 문장·보조 단계 ‘’·설명 줄 두 개 덜기·기록 화면의 빈 레이스 기록은 한 줄). Task 15 코드 리뷰 반영: 설정 칸 최솟값 줄임은 낮은 창만(`--squeeze`), 구도 없는 화면은 상대 차 보이기 유지(`stageRivalsAfter`), 목표 맥락은 `TargetNote`(`{ text, car?, minor? }`), `GhostStore.takeDropped()`, 첫 판 일시정지는 이름표 없는 한 칸(2차 검토에서 줄째 뺐다), 노트북 창 저장 경고 배치 시험.
>
> 2차 UX·문구 검토 반영(2026-12-06, Task 17 전 — 설계 2절이 기준): 기록 도전 타워의 「직전」 칸을 뺐다(아래 줄은 「목표 …」 하나, 레이스 타워는 그대로) — 대신 못 깬 판(close·slower)이 같은 묶음의 바로 전 판보다 빨랐으면 결과 안내 「직전보다 0.35초 빨라졌습니다」(`outcomeView(r, lapMs, saved, previousMs)`, 세션의 `previousMs`). 결과 종류 `carFirst`는 없앴다(차례 first·best·unsaved·carBest·tie·close·slower). 문구: 첫 기록 안내 「다음 판부터 반투명한 차가 이번 주행 그대로 달립니다」(신기록 판에는 안내 없음), 아까움 「거의 다 왔습니다」, 타워 첫 판 메모 「첫 기록」, 빈 목표 「이번 주행이 첫 기록이 됩니다」, 목표 맥락은 차·보조를 한 줄로(「Porsche 911 GT3 RS · 주행 보조 ‘드리프트만’으로 세운 기록」), 안개 「안개 속에서도 마른 노면 기록과 겨룹니다」, 「저장된 기록을 읽지 못해 지웠습니다」, 메인 「기록」 힌트 「트랙별 최고 기록과 통계」, 결과 내기 실패 판도 「기록을 저장하지 못했습니다」. 안내 카드에서 「나와 같이 출발합니다.」와 아래 헤어라인을 뺐다. 일시정지: 계속하기 힌트 「멈춘 자리에서 이어서」(레이스 공용), 기록 도전 줄은 「목표 · 차이」, 첫 판은 줄 없음, 조작 안내 줄의 ⌫ 칸 없음. 기록 화면의 기록 도전 줄은 조건 칸과 한 4열 격자(subgrid). 테두리 얼음빛 `#c4e8ff`. 여러 화면이 같이 쓰는 문구는 `src/ui/copy.ts`(`RETRY_LABEL`·`FIRST_RUN_NOTE`·`STORAGE_WARNING`).

> 마무리 다듬기 반영(2026-12-07, Task 19 전 — 설계 2절이 기준): 반투명한 차 미등 바닥 빛은 램프 무리 전체가 아니라 미등 덮개만(`aGhostTail` — 미등 렌즈는 남겨 전조등 조건에서만 보이고, 렌즈가 유리에 섞인 차는 뒤 램프 속에 붙은 유리, `src/render/car/ghostTail.ts`), 비에서 몸체 흰빛 ×0.45·테두리 ×1.4(`WEATHER_LOOK`), 미니맵 고리 속을 지도 바탕색으로, 첫 판 타워의 빈 목표 줄 숨김(`LapPanel`), 차 짧은 이름 `CarSpec.shortName`(기록 화면 기록 도전 칸에서만). `lab/ghost.html`에 자유 시점 `__ghost.look()`.

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (또는 executing-plans) to implement this plan task-by-task.

**Goal:** 혼자 정지 출발 한 바퀴를 내 최고 기록의 반투명한 차와 겨루는 「기록 도전」 모드(온라인화 1-a). 움직임·조작을 함께 기록해 1-b 온라인 기록판 검증의 바탕을 만든다.

**Architecture:** 물리 쪽은 순수 TS(`src/sim/race/`): 한 대만 도는 틱 `SoloRun` → 기록기 `GhostRecorder`(조작 변화·30Hz 움직임) → 직렬화 `ghostCodec` → 재생 `GhostPlayback`(자세·거리별 시각). 저장은 별도 키 `GhostStore`. 화면은 `Game`의 기록 도전 종류(`challenge`)가 이것들을 묶고, 반투명한 차(`GhostCar`)·타워·결과 판·안내 카드·메뉴 화면이 보여 준다.

**Tech Stack:** TypeScript(`erasableSyntaxOnly`), three 0.186.1, vitest(unit·browser·slow), Playwright.

**설계:** [`2026-12-05-time-trial-design.md`](2026-12-05-time-trial-design.md) — 화면 문구·키는 거기 2절이 기준이다.

**작업 위치:** 워크트리 `.claude/worktrees/time-trial`(브랜치 `feat/time-trial`). 모든 명령은 그 안에서. dev 서버는 `npx vite --config vite.agent.config.ts`(커밋하지 않는 파일, 이미 있음). `git add`는 파일 하나씩. 커밋 메시지는 한국어 `type: 요약`(명사형·35자 이내), 끝에 빈 줄 + `Claude-Session: https://claude.ai/code/session_01SxSNXCfZyqfnSSn3McxYg3`.

**공통 규칙:** TDD(시험 먼저 → 실패 확인 → 구현 → 통과). 새 화면·부품은 `src/ui/kit` 토큰·부품만(기울임·skew 금지). 셰이더 재컴파일 금지(재질은 만들 때 고정, 세기만 바꿈). 화면 문구는 설계 2절 그대로.

---

## A. 물리·기록(순수)

### Task 1: 물리 버전과 기록 칸

**Files:**
- Create: `src/sim/version.ts`
- Create: `src/data/challenge.ts`
- Test: `src/data/challenge.test.ts`
- Modify: `src/data/handling.slow.test.ts` (실패 메시지에 버전 올리기 안내)

**Step 1: 실패하는 시험**

```ts
// src/data/challenge.test.ts
import { describe, expect, it } from 'vitest';
import { WEATHERS, resolveConditions } from './conditions';
import { SURFACES, SURFACE_RECORD_LABEL, slotKey, surfaceOf } from './challenge';

describe('기록 도전 칸', () => {
  it('날씨를 노면으로 묶는다: 맑음·안개 = 마름, 비 = 젖음, 눈 = 눈', () => {
    expect(surfaceOf('clear')).toBe('dry');
    expect(surfaceOf('fog')).toBe('dry');
    expect(surfaceOf('rain')).toBe('wet');
    expect(surfaceOf('snow')).toBe('snow');
  });

  it('같은 노면으로 묶인 날씨는 접지력이 같다(물리 기준이 바뀌면 여기가 깨진다)', () => {
    for (const s of SURFACES) {
      const grips = WEATHERS.filter((w) => surfaceOf(w) === s).map((w) => resolveConditions('day', w).grip);
      expect(new Set(grips).size, s).toBe(1);
    }
  });

  it('칸 이름은 트랙:노면', () => {
    expect(slotKey('coast', 'wet')).toBe('coast:wet');
  });

  it('노면마다 화면 이름이 있다', () => {
    expect(SURFACE_RECORD_LABEL).toEqual({ dry: '마른 노면 기록', wet: '젖은 노면 기록', snow: '눈 덮인 노면 기록' });
  });
});
```

**Step 2:** `npx vitest run --project unit src/data/challenge.test.ts` → FAIL(모듈 없음).

**Step 3: 구현**

```ts
// src/sim/version.ts
/**
 * 물리 버전: 차량 물리·충돌·진행 판정을 바꾸면 하나 올린다.
 * 기록 도전 기록에 같이 저장한다 — 반투명한 차는 움직임으로 재생하므로 버전이 달라도 보이고,
 * 화면에는 「업데이트 전 기록」만 작게 쓴다. 온라인 기록판(1-b)은 같은 버전의 조작 기록만 검증한다.
 * `src/data/handling.slow.test.ts`가 깨지면(물리가 바뀌었다는 뜻) 여기도 올린다.
 */
export const SIM_VERSION = 1;
```

```ts
// src/data/challenge.ts
import type { Weather } from './conditions';

/**
 * 기록 도전 칸의 노면: 접지력이 같은 날씨끼리 묶는다(맑음·안개 1.0 · 비 0.82 · 눈 0.68).
 * 시간대는 주행에 영향이 없어 칸을 나누지 않는다.
 */
export type Surface = 'dry' | 'wet' | 'snow';

export const SURFACES: readonly Surface[] = ['dry', 'wet', 'snow'];

export function surfaceOf(weather: Weather): Surface {
  return weather === 'rain' ? 'wet' : weather === 'snow' ? 'snow' : 'dry';
}

/** 저장 칸 이름: `<트랙 id>:<노면>`. */
export function slotKey(trackId: string, surface: Surface): string {
  return `${trackId}:${surface}`;
}

/** 설정 화면·기록 화면에서 어느 기록과 겨루는지 보여 주는 이름. */
export const SURFACE_RECORD_LABEL: Readonly<Record<Surface, string>> = {
  dry: '마른 노면 기록',
  wet: '젖은 노면 기록',
  snow: '눈 덮인 노면 기록',
};
```

`src/data/handling.slow.test.ts`: `REGEN` 안내가 나오는 두 `expect` 메시지 끝에 ` · 물리가 바뀌었으면 src/sim/version.ts의 SIM_VERSION도 올린다`를 붙인다.

**Step 4:** 같은 명령 → PASS. `npm run typecheck` 통과.

**Step 5: 커밋** — `feat: 기록 도전 칸과 물리 버전 추가`

---

### Task 2: 혼자 달리는 한 틱 `SoloRun`

`Game` 루프의 플레이어 몫(물리 → 벽)과 같은 순서를 한 곳에 모은다. 진행·랩 시각·10m 표지는 틱 단위(1/120초)로 재서 결정론적이다(지금 레이스의 세션은 프레임 단위).

**Files:**
- Create: `src/sim/race/soloRun.ts`
- Test: `src/sim/race/soloRun.test.ts`

**Step 1: 실패하는 시험**

```ts
// src/sim/race/soloRun.test.ts
import { describe, expect, it } from 'vitest';
import { CARS } from '../../data/cars';
import { PROVING_GROUND } from '../../data/tracks/proving';
import { buildTrack } from '../track/track';
import { calibrate } from '../vehicle/calibrate';
import { FULL_ASSISTS, emptyInput, type DriverInput } from '../vehicle/types';
import { Vehicle } from '../vehicle/vehicle';
import { gridSlots } from './session';
import { SOLO_STEP, SoloRun } from './soloRun';

const track = buildTrack(PROVING_GROUND.layout);

function makeRun(): SoloRun {
  const v = new Vehicle(calibrate(CARS[0]!));
  const slot = gridSlots(1, PROVING_GROUND.startS, track.length)[0]!;
  v.placeAt(track, slot.s, slot.lateral);
  return new SoloRun(v, { track, startS: PROVING_GROUND.startS, gripScale: 1, assists: FULL_ASSISTS });
}

const gas = (): DriverInput => ({ ...emptyInput(), throttle: 1 });

describe('SoloRun', () => {
  it('틱마다 1/120초씩 간다', () => {
    const run = makeRun();
    run.tick(emptyInput());
    run.tick(emptyInput());
    expect(run.ticks).toBe(2);
    expect(run.timeMs).toBeCloseTo(2 * SOLO_STEP * 1000, 9);
  });

  it('출발선(0m)부터 10m마다 처음 지난 시각을 남긴다', () => {
    const run = makeRun();
    const input = gas();
    for (let i = 0; i < 900 && run.marks.length < 3; i++) run.tick(input);
    expect(run.marks.length).toBeGreaterThanOrEqual(3);
    expect(run.marks[0]!).toBeGreaterThan(0);
    expect(run.marks[1]!).toBeGreaterThan(run.marks[0]!);
    expect(run.marks[2]!).toBeGreaterThan(run.marks[1]!);
  });

  it('트랙 복귀 요청은 다음 틱 시작에 한 번만 한다', () => {
    const run = makeRun();
    const input = gas();
    for (let i = 0; i < 240; i++) run.tick(input);
    expect(run.vehicle.speed).toBeGreaterThan(5);
    run.requestRecover();
    expect(run.tick(emptyInput()).recovered).toBe(true);
    expect(Math.abs(run.vehicle.speed)).toBeLessThan(0.5);
    expect(run.tick(emptyInput()).recovered).toBe(false);
  });

  it('같은 조작이면 두 판이 비트 단위로 같다', () => {
    const a = makeRun();
    const b = makeRun();
    for (let i = 0; i < 600; i++) {
      const input: DriverInput = { ...gas(), steer: i % 200 < 100 ? 0.3 : -0.3 };
      a.tick(input);
      b.tick({ ...input });
    }
    expect(b.vehicle.x).toBe(a.vehicle.x);
    expect(b.vehicle.z).toBe(a.vehicle.z);
    expect(b.vehicle.yaw).toBe(a.vehicle.yaw);
    expect(b.marks).toEqual(a.marks);
  });
});
```

**Step 2:** `npx vitest run --project unit src/sim/race/soloRun.test.ts` → FAIL.

**Step 3: 구현**

```ts
// src/sim/race/soloRun.ts
import { createContact, resolveWalls, type Contact } from '../collision/collision';
import type { Track } from '../track/track';
import type { Assists, DriverInput } from '../vehicle/types';
import type { Vehicle } from '../vehicle/vehicle';
import { RaceProgress } from './progress';

/** 물리 한 틱(초). Game의 고정 스텝과 같다. */
export const SOLO_STEP = 1 / 120;
/** 시간 차 표지 간격(m). 레이스 세션의 MARK와 같다. */
export const SOLO_MARK = 10;

export interface SoloRunEnv {
  track: Track;
  startS: number;
  gripScale: number;
  assists: Assists;
}

export interface SoloTick {
  /** 벽 충돌 충격량(N·s, 0 = 없음). 화면 효과용. */
  wall: number;
  /** 이 틱 시작에 트랙 복귀를 했는지(조작 기록에 남긴다). */
  recovered: boolean;
}

/**
 * 혼자 달리는 한 판(기록 도전): 출발 신호 뒤 틱마다 물리 → 벽 → 진행.
 * 진행·랩 시각·10m 표지를 틱 단위로 재서 같은 조작이면 같은 결과가 나온다.
 * Game과 (온라인 기록판의) 검증이 같은 이 코드를 돌린다.
 */
export class SoloRun {
  readonly vehicle: Vehicle;
  readonly progress: RaceProgress;
  readonly contact: Contact = createContact();
  /** 출발 신호 뒤 돈 틱 수. */
  ticks = 0;
  /** marks[k] = 출발선에서 k × 10m를 처음 지난 시각(ms, 틱 안에서 보간). */
  readonly marks: number[] = [];
  /** 한 바퀴 기록(ms). 결승선을 지나면 정해진다. */
  lapMs: number | undefined;
  private readonly env: SoloRunEnv;
  private recoverNext = false;
  private readonly result: SoloTick = { wall: 0, recovered: false };

  constructor(vehicle: Vehicle, env: SoloRunEnv) {
    this.vehicle = vehicle;
    this.env = env;
    this.progress = new RaceProgress(env.track.length, env.startS);
    this.progress.reset(vehicle.q.s);
  }

  get finished(): boolean {
    return this.lapMs !== undefined;
  }

  get timeMs(): number {
    return this.ticks * SOLO_STEP * 1000;
  }

  /** 트랙 복귀(R): 다음 틱 시작에 한다. */
  requestRecover(): void {
    this.recoverNext = true;
  }

  tick(input: DriverInput): SoloTick {
    const v = this.vehicle;
    const env = this.env;
    const r = this.result;
    r.recovered = this.recoverNext;
    if (this.recoverNext) {
      v.recover(env.track);
      this.recoverNext = false;
    }
    v.step(SOLO_STEP, input, { track: env.track, gripScale: env.gripScale, assists: env.assists, dragScale: 1 });
    r.wall = resolveWalls(v, env.track, this.contact);
    this.ticks++;
    if (this.lapMs === undefined) {
      const before = this.progress.distance;
      this.progress.update(v.q.s, SOLO_STEP);
      this.pushMarks(before);
      if (this.progress.lapDone) this.lapMs = this.progress.lastLapMs;
    }
    return r;
  }

  private pushMarks(before: number): void {
    const after = this.progress.distance;
    const t1 = this.timeMs;
    const t0 = t1 - SOLO_STEP * 1000;
    while (after >= this.marks.length * SOLO_MARK) {
      const at = this.marks.length * SOLO_MARK;
      const f = after > before ? Math.min(1, Math.max(0, (at - before) / (after - before))) : 1;
      this.marks.push(t0 + (t1 - t0) * f);
    }
  }
}
```

**Step 4:** 같은 명령 → PASS.

**Step 5: 커밋** — `feat(sim): 혼자 달리는 한 틱 SoloRun 추가`

---

### Task 3: 기록기 `GhostRecorder`

**Files:**
- Create: `src/sim/race/ghostTypes.ts`
- Create: `src/sim/race/ghostRecorder.ts`
- Test: `src/sim/race/ghostRecorder.test.ts`

**Step 1: 실패하는 시험**

```ts
// src/sim/race/ghostRecorder.test.ts
import { describe, expect, it } from 'vitest';
import { CARS } from '../../data/cars';
import { PROVING_GROUND } from '../../data/tracks/proving';
import { buildTrack } from '../track/track';
import { calibrate } from '../vehicle/calibrate';
import { emptyInput } from '../vehicle/types';
import { Vehicle } from '../vehicle/vehicle';
import { GhostRecorder } from './ghostRecorder';
import { MOTION_EVERY } from './ghostTypes';

const track = buildTrack(PROVING_GROUND.layout);
const car = (): Vehicle => {
  const v = new Vehicle(calibrate(CARS[0]!));
  v.placeAt(track, PROVING_GROUND.startS);
  return v;
};

describe('GhostRecorder', () => {
  it('begin에서 0초 자세 하나, 그 뒤 틱 4개마다(30Hz) 하나를 남긴다', () => {
    const v = car();
    const rec = new GhostRecorder();
    rec.begin(v);
    for (let t = 0; t < MOTION_EVERY * 3; t++) rec.onTick(t, emptyInput(), false, v);
    expect(rec.motion.length).toBe(4);
    expect(rec.motion[0]).toMatchObject({ x: v.x, z: v.z });
  });

  it('조작은 바뀐 틱만 남긴다', () => {
    const v = car();
    const rec = new GhostRecorder();
    rec.begin(v);
    const input = emptyInput();
    rec.onTick(0, input, false, v);
    rec.onTick(1, input, false, v);
    input.throttle = 1;
    rec.onTick(2, input, false, v);
    rec.onTick(3, input, false, v);
    input.steer = -1;
    rec.onTick(4, input, false, v);
    const log = rec.log();
    expect(log.changes.map((c) => c.tick)).toEqual([0, 2, 4]);
    expect(log.changes[2]).toMatchObject({ throttle: 1, steer: -1, steerMode: 'keyboard' });
    expect(log.ticks).toBe(5);
  });

  it('트랙 복귀한 틱 번호를 따로 남긴다', () => {
    const v = car();
    const rec = new GhostRecorder();
    rec.begin(v);
    rec.onTick(0, emptyInput(), false, v);
    rec.onTick(1, emptyInput(), true, v);
    expect(rec.log().recovers).toEqual([1]);
  });

  it('begin은 앞 판 기록을 지운다', () => {
    const v = car();
    const rec = new GhostRecorder();
    rec.begin(v);
    rec.onTick(0, { ...emptyInput(), throttle: 1 }, true, v);
    rec.begin(v);
    expect(rec.log()).toEqual({ changes: [], recovers: [], ticks: 0 });
    expect(rec.motion.length).toBe(1);
  });
});
```

**Step 2:** `npx vitest run --project unit src/sim/race/ghostRecorder.test.ts` → FAIL.

**Step 3: 구현**

```ts
// src/sim/race/ghostTypes.ts
import type { SteerMode } from '../vehicle/types';

/** 움직임은 틱 몇 개마다 하나(4 = 30Hz). */
export const MOTION_EVERY = 4;

/** 반투명한 차 재생용 한 순간의 자세(물리 상태에서 바로 읽는다). */
export interface MotionFrame {
  x: number;
  y: number;
  z: number;
  /** 진행 방향(rad, −π~π로 접는다). */
  yaw: number;
  /** 노면 법선 x·z(y는 1 − x² − z²로 되살린다). */
  nx: number;
  nz: number;
  bodyPitch: number;
  bodyRoll: number;
  /** 앞바퀴 조향각(rad). */
  steer: number;
  /** 전방 속도(m/s). 바퀴 회전에 쓴다. */
  speed: number;
  brake: boolean;
  reverse: boolean;
}

/** 조작이 바뀐 틱 하나. 그 틱부터 다음 변화까지 같은 조작이다. */
export interface InputChange {
  tick: number;
  throttle: number;
  brake: number;
  steer: number;
  handbrake: boolean;
  nitro: boolean;
  steerMode: SteerMode;
}

/** 한 판의 조작 기록: 같은 차·트랙·조건에서 이것만으로 같은 주행이 다시 나온다(같은 엔진). */
export interface InputLog {
  changes: InputChange[];
  /** 트랙 복귀를 한 틱 번호(그 틱 시작에 했다). */
  recovers: number[];
  /** 돈 틱 수. */
  ticks: number;
}
```

```ts
// src/sim/race/ghostRecorder.ts
import type { DriverInput } from '../vehicle/types';
import type { Vehicle } from '../vehicle/vehicle';
import { MOTION_EVERY, type InputChange, type InputLog, type MotionFrame } from './ghostTypes';

const TAU = Math.PI * 2;

function wrap(a: number): number {
  return a - TAU * Math.round(a / TAU);
}

export function frameOf(v: Vehicle): MotionFrame {
  return {
    x: v.x,
    y: v.y,
    z: v.z,
    yaw: wrap(v.yaw),
    nx: v.q.nx,
    nz: v.q.nz,
    bodyPitch: v.bodyPitch,
    bodyRoll: v.bodyRoll,
    steer: v.wheels[0]!.steer,
    speed: v.speed,
    brake: v.brake > 0.05,
    reverse: v.gearbox.gear === -1,
  };
}

function same(c: InputChange, i: DriverInput): boolean {
  return c.throttle === i.throttle && c.brake === i.brake && c.steer === i.steer && c.handbrake === i.handbrake && c.nitro === i.nitro && c.steerMode === i.steerMode;
}

/**
 * 기록 도전 한 판의 기록기: 출발 신호 순간 begin, 틱마다 onTick(SoloRun.tick 뒤).
 * 조작은 바뀐 틱만, 움직임은 begin + 틱 MOTION_EVERY개마다 남긴다.
 */
export class GhostRecorder {
  readonly motion: MotionFrame[] = [];
  private changes: InputChange[] = [];
  private recovers: number[] = [];
  private ticks = 0;

  begin(v: Vehicle): void {
    this.motion.length = 0;
    this.changes = [];
    this.recovers = [];
    this.ticks = 0;
    this.motion.push(frameOf(v));
  }

  /** tick = 방금 돈 틱의 번호(0부터, SoloRun.ticks − 1). */
  onTick(tick: number, input: DriverInput, recovered: boolean, v: Vehicle): void {
    const last = this.changes[this.changes.length - 1];
    if (!last || !same(last, input)) {
      this.changes.push({ tick, throttle: input.throttle, brake: input.brake, steer: input.steer, handbrake: input.handbrake, nitro: input.nitro, steerMode: input.steerMode });
    }
    if (recovered) this.recovers.push(tick);
    this.ticks = tick + 1;
    if (this.ticks % MOTION_EVERY === 0) this.motion.push(frameOf(v));
  }

  log(): InputLog {
    return { changes: this.changes.slice(), recovers: this.recovers.slice(), ticks: this.ticks };
  }
}
```

**Step 4:** 같은 명령 → PASS.

**Step 5: 커밋** — `feat(sim): 기록 도전 기록기 추가`

---

### Task 4: 직렬화(`base64` + `ghostCodec`)

움직임은 위치 Float32 + 각도·속도 Int16(약 27바이트/프레임), 조작은 값 Float64(손실 없음 — 검증에 쓴다), 표지는 Float32. 모두 리틀 엔디언 `DataView`.

**Files:**
- Create: `src/core/base64.ts`
- Create: `src/sim/race/ghostCodec.ts`
- Test: `src/core/base64.test.ts`, `src/sim/race/ghostCodec.test.ts`

**Step 1: 실패하는 시험**

```ts
// src/core/base64.test.ts
import { describe, expect, it } from 'vitest';
import { fromBase64, toBase64 } from './base64';

describe('base64', () => {
  it('바이트 배열을 손실 없이 오간다(큰 배열 포함)', () => {
    const bytes = new Uint8Array(100_000).map((_, i) => (i * 7919) & 255);
    expect(fromBase64(toBase64(bytes))).toEqual(bytes);
  });
  it('깨진 글자는 예외', () => {
    expect(() => fromBase64('@@@')).toThrow();
  });
});
```

```ts
// src/sim/race/ghostCodec.test.ts
import { describe, expect, it } from 'vitest';
import { decodeInputs, decodeMarks, decodeMotion, encodeInputs, encodeMarks, encodeMotion } from './ghostCodec';
import type { InputLog, MotionFrame } from './ghostTypes';

const frame = (k: number): MotionFrame => ({
  x: 1234.5678 + k,
  y: 12.345,
  z: -987.654 - k,
  yaw: 3.1 - k * 0.5,
  nx: 0.05,
  nz: -0.02,
  bodyPitch: -0.012,
  bodyRoll: 0.034,
  steer: 0.21,
  speed: 83.33,
  brake: k % 2 === 0,
  reverse: false,
});

describe('ghostCodec', () => {
  it('움직임: 위치 1mm, 각도 0.0001rad, 속도 0.01m/s 안으로 되돌아온다', () => {
    const frames = [frame(0), frame(1), frame(2)];
    const back = decodeMotion(encodeMotion(frames));
    expect(back.length).toBe(3);
    back.forEach((b, i) => {
      const a = frames[i]!;
      expect(Math.abs(b.x - a.x)).toBeLessThan(1e-3);
      expect(Math.abs(b.z - a.z)).toBeLessThan(1e-3);
      expect(Math.abs(b.yaw - a.yaw)).toBeLessThan(1e-4);
      expect(Math.abs(b.nx - a.nx)).toBeLessThan(1e-4);
      expect(Math.abs(b.bodyRoll - a.bodyRoll)).toBeLessThan(1e-4);
      expect(Math.abs(b.steer - a.steer)).toBeLessThan(1e-4);
      expect(Math.abs(b.speed - a.speed)).toBeLessThan(0.01);
      expect(b.brake).toBe(a.brake);
      expect(b.reverse).toBe(a.reverse);
    });
  });

  it('조작: 값이 비트 단위로 같다', () => {
    const log: InputLog = {
      changes: [
        { tick: 0, throttle: 1, brake: 0, steer: 0, handbrake: false, nitro: false, steerMode: 'keyboard' },
        { tick: 37, throttle: 0.123456789012345, brake: 0.5, steer: -0.987654321, handbrake: true, nitro: true, steerMode: 'direct' },
      ],
      recovers: [12, 4000],
      ticks: 9876,
    };
    expect(decodeInputs(encodeInputs(log))).toEqual(log);
  });

  it('표지: 0.01ms 안으로', () => {
    const marks = [612.5, 845.25, 90123.456];
    decodeMarks(encodeMarks(marks)).forEach((m, i) => expect(Math.abs(m - marks[i]!)).toBeLessThan(0.01));
  });

  it('잘린 데이터는 예외(저장소가 손상으로 본다)', () => {
    const bytes = encodeMotion([frame(0), frame(1)]);
    expect(() => decodeMotion(bytes.subarray(0, bytes.length - 5))).toThrow();
    expect(() => decodeInputs(new Uint8Array(3))).toThrow();
  });
});
```

**Step 2:** `npx vitest run --project unit src/core/base64.test.ts src/sim/race/ghostCodec.test.ts` → FAIL.

**Step 3: 구현**

```ts
// src/core/base64.ts
/** 바이트 ↔ base64(localStorage에 문자열로 넣기 위해). 큰 배열은 조각내어 바꾼다. */
export function toBase64(bytes: Uint8Array): string {
  let s = '';
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) s += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  return btoa(s);
}

/** 깨진 글자면 예외(atob가 던진다). */
export function fromBase64(text: string): Uint8Array {
  const s = atob(text);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}
```

```ts
// src/sim/race/ghostCodec.ts
import type { SteerMode } from '../vehicle/types';
import type { InputLog, MotionFrame } from './ghostTypes';

/** 움직임 한 프레임 바이트 수: f32 ×3 + i16 ×7 + u8. */
const FRAME = 12 + 14 + 1;
const ANGLE = 10000;
const NORMAL = 32767;
const SPEED = 100;
const MODES: readonly SteerMode[] = ['keyboard', 'analog', 'direct'];

function i16(v: number): number {
  return Math.max(-32768, Math.min(32767, Math.round(v)));
}

function need(view: DataView, end: number): void {
  if (end > view.byteLength) throw new Error('기록 데이터가 잘렸다');
}

export function encodeMotion(frames: readonly MotionFrame[]): Uint8Array {
  const out = new Uint8Array(4 + frames.length * FRAME);
  const d = new DataView(out.buffer);
  d.setUint32(0, frames.length, true);
  frames.forEach((f, k) => {
    const o = 4 + k * FRAME;
    d.setFloat32(o, f.x, true);
    d.setFloat32(o + 4, f.y, true);
    d.setFloat32(o + 8, f.z, true);
    d.setInt16(o + 12, i16(f.yaw * ANGLE), true);
    d.setInt16(o + 14, i16(f.nx * NORMAL), true);
    d.setInt16(o + 16, i16(f.nz * NORMAL), true);
    d.setInt16(o + 18, i16(f.bodyPitch * ANGLE), true);
    d.setInt16(o + 20, i16(f.bodyRoll * ANGLE), true);
    d.setInt16(o + 22, i16(f.steer * ANGLE), true);
    d.setInt16(o + 24, i16(f.speed * SPEED), true);
    d.setUint8(o + 26, (f.brake ? 1 : 0) | (f.reverse ? 2 : 0));
  });
  return out;
}

export function decodeMotion(bytes: Uint8Array): MotionFrame[] {
  const d = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  need(d, 4);
  const n = d.getUint32(0, true);
  need(d, 4 + n * FRAME);
  const frames: MotionFrame[] = [];
  for (let k = 0; k < n; k++) {
    const o = 4 + k * FRAME;
    const flags = d.getUint8(o + 26);
    frames.push({
      x: d.getFloat32(o, true),
      y: d.getFloat32(o + 4, true),
      z: d.getFloat32(o + 8, true),
      yaw: d.getInt16(o + 12, true) / ANGLE,
      nx: d.getInt16(o + 14, true) / NORMAL,
      nz: d.getInt16(o + 16, true) / NORMAL,
      bodyPitch: d.getInt16(o + 18, true) / ANGLE,
      bodyRoll: d.getInt16(o + 20, true) / ANGLE,
      steer: d.getInt16(o + 22, true) / ANGLE,
      speed: d.getInt16(o + 24, true) / SPEED,
      brake: (flags & 1) !== 0,
      reverse: (flags & 2) !== 0,
    });
  }
  return frames;
}

/** 조작 한 변화: u32 틱 + f64 ×3 + u8 플래그. */
const CHANGE = 4 + 24 + 1;

export function encodeInputs(log: InputLog): Uint8Array {
  const out = new Uint8Array(8 + log.changes.length * CHANGE + 4 + log.recovers.length * 4);
  const d = new DataView(out.buffer);
  d.setUint32(0, log.ticks, true);
  d.setUint32(4, log.changes.length, true);
  let o = 8;
  for (const c of log.changes) {
    d.setUint32(o, c.tick, true);
    d.setFloat64(o + 4, c.throttle, true);
    d.setFloat64(o + 12, c.brake, true);
    d.setFloat64(o + 20, c.steer, true);
    d.setUint8(o + 28, (c.handbrake ? 1 : 0) | (c.nitro ? 2 : 0) | (MODES.indexOf(c.steerMode) << 2));
    o += CHANGE;
  }
  d.setUint32(o, log.recovers.length, true);
  o += 4;
  for (const t of log.recovers) {
    d.setUint32(o, t, true);
    o += 4;
  }
  return out;
}

export function decodeInputs(bytes: Uint8Array): InputLog {
  const d = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  need(d, 8);
  const ticks = d.getUint32(0, true);
  const n = d.getUint32(4, true);
  need(d, 8 + n * CHANGE + 4);
  const changes: InputLog['changes'] = [];
  let o = 8;
  for (let k = 0; k < n; k++) {
    const flags = d.getUint8(o + 28);
    const steerMode = MODES[flags >> 2];
    if (!steerMode) throw new Error('알 수 없는 조향 방식');
    changes.push({
      tick: d.getUint32(o, true),
      throttle: d.getFloat64(o + 4, true),
      brake: d.getFloat64(o + 12, true),
      steer: d.getFloat64(o + 20, true),
      handbrake: (flags & 1) !== 0,
      nitro: (flags & 2) !== 0,
      steerMode,
    });
    o += CHANGE;
  }
  const r = d.getUint32(o, true);
  o += 4;
  need(d, o + r * 4);
  const recovers: number[] = [];
  for (let k = 0; k < r; k++) recovers.push(d.getUint32(o + k * 4, true));
  return { changes, recovers, ticks };
}

export function encodeMarks(marks: readonly number[]): Uint8Array {
  const out = new Uint8Array(marks.length * 4);
  const d = new DataView(out.buffer);
  marks.forEach((m, k) => d.setFloat32(k * 4, m, true));
  return out;
}

export function decodeMarks(bytes: Uint8Array): number[] {
  if (bytes.byteLength % 4 !== 0) throw new Error('표지 데이터가 잘렸다');
  const d = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return Array.from({ length: bytes.byteLength / 4 }, (_, k) => d.getFloat32(k * 4, true));
}
```

**Step 4:** 같은 명령 → PASS.

**Step 5: 커밋** — `feat(sim): 기록 도전 직렬화 추가`

---

### Task 5: 재생 `GhostPlayback`과 시간 차

**Files:**
- Create: `src/sim/race/ghostPlayback.ts`
- Test: `src/sim/race/ghostPlayback.test.ts`

**Step 1: 실패하는 시험**

```ts
// src/sim/race/ghostPlayback.test.ts
import { describe, expect, it } from 'vitest';
import { SOLO_STEP } from './soloRun';
import { GhostPlayback, createGhostPose } from './ghostPlayback';
import { MOTION_EVERY, type MotionFrame } from './ghostTypes';

const PERIOD = MOTION_EVERY * SOLO_STEP * 1000;
const f = (x: number, yaw = 0, speed = 10): MotionFrame => ({ x, y: 0, z: 0, yaw, nx: 0, nz: 0, bodyPitch: 0, bodyRoll: 0, steer: 0, speed, brake: false, reverse: false });

describe('GhostPlayback', () => {
  it('프레임 사이를 선형 보간한다', () => {
    const p = new GhostPlayback([f(0), f(10)], [0], 100);
    expect(p.poseAt(PERIOD / 2, createGhostPose()).x).toBeCloseTo(5, 9);
  });

  it('방향은 가까운 쪽으로 돈다(±π 경계)', () => {
    const p = new GhostPlayback([f(0, 3.1), f(0, -3.1)], [0], 100);
    const yaw = p.poseAt(PERIOD / 2, createGhostPose()).yaw;
    expect(Math.abs(Math.abs(yaw) - Math.PI)).toBeLessThan(1e-6);
  });

  it('끝을 넘으면 마지막 자세, 0 전이면 첫 자세', () => {
    const p = new GhostPlayback([f(0), f(10), f(20)], [0], 100);
    expect(p.poseAt(1e9, createGhostPose()).x).toBe(20);
    expect(p.poseAt(-5, createGhostPose()).x).toBe(0);
  });

  it('노면 법선 y를 되살린다', () => {
    const fr = { ...f(0), nx: 0.6, nz: 0 };
    const pose = new GhostPlayback([fr, fr], [0], 100).poseAt(0, createGhostPose());
    expect(pose.ny).toBeCloseTo(0.8, 6);
  });

  it('거리 d를 처음 지난 시각: 10m 표지 사이를 보간한다', () => {
    const p = new GhostPlayback([f(0)], [600, 800, 1000], 3000);
    expect(p.timeAt(15)).toBeCloseTo(900, 9);
    expect(p.timeAt(-1)).toBeUndefined();
    expect(p.timeAt(25)).toBeUndefined();
  });

  it('시간 차 = 지금 시각 − 같은 거리를 지난 시각(음수 = 앞섬)', () => {
    const p = new GhostPlayback([f(0)], [600, 800, 1000], 3000);
    expect(p.gapMs(10, 750)).toBeCloseTo(-50, 9);
    expect(p.gapMs(10, 900)).toBeCloseTo(100, 9);
    expect(p.gapMs(-3, 100)).toBeUndefined();
  });
});
```

**Step 2:** `npx vitest run --project unit src/sim/race/ghostPlayback.test.ts` → FAIL.

**Step 3: 구현**

```ts
// src/sim/race/ghostPlayback.ts
import { SOLO_MARK, SOLO_STEP } from './soloRun';
import { MOTION_EVERY, type MotionFrame } from './ghostTypes';

const PERIOD_MS = MOTION_EVERY * SOLO_STEP * 1000;
const TAU = Math.PI * 2;

export interface GhostPose {
  x: number;
  y: number;
  z: number;
  yaw: number;
  nx: number;
  ny: number;
  nz: number;
  bodyPitch: number;
  bodyRoll: number;
  steer: number;
  speed: number;
  brake: boolean;
  reverse: boolean;
}

export function createGhostPose(): GhostPose {
  return { x: 0, y: 0, z: 0, yaw: 0, nx: 0, ny: 1, nz: 0, bodyPitch: 0, bodyRoll: 0, steer: 0, speed: 0, brake: false, reverse: false };
}

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/** 저장된 기록 하나의 재생: 출발 신호 뒤 시각 → 자세, 출발선 기준 거리 → 그 거리를 지난 시각. */
export class GhostPlayback {
  readonly lapMs: number;
  private readonly frames: readonly MotionFrame[];
  private readonly marks: ArrayLike<number>;

  constructor(frames: readonly MotionFrame[], marks: ArrayLike<number>, lapMs: number) {
    if (frames.length === 0) throw new Error('움직임 기록이 비었다');
    this.frames = frames;
    this.marks = marks;
    this.lapMs = lapMs;
  }

  poseAt(tMs: number, out: GhostPose): GhostPose {
    const last = this.frames.length - 1;
    const k = Math.max(0, Math.min(last, tMs / PERIOD_MS));
    const i = Math.min(last, Math.floor(k));
    const j = Math.min(last, i + 1);
    const t = k - i;
    const a = this.frames[i]!;
    const b = this.frames[j]!;
    out.x = lerp(a.x, b.x, t);
    out.y = lerp(a.y, b.y, t);
    out.z = lerp(a.z, b.z, t);
    let dyaw = b.yaw - a.yaw;
    dyaw -= TAU * Math.round(dyaw / TAU);
    out.yaw = a.yaw + dyaw * t;
    out.nx = lerp(a.nx, b.nx, t);
    out.nz = lerp(a.nz, b.nz, t);
    out.ny = Math.sqrt(Math.max(0, 1 - out.nx * out.nx - out.nz * out.nz));
    out.bodyPitch = lerp(a.bodyPitch, b.bodyPitch, t);
    out.bodyRoll = lerp(a.bodyRoll, b.bodyRoll, t);
    out.steer = lerp(a.steer, b.steer, t);
    out.speed = lerp(a.speed, b.speed, t);
    out.brake = t < 0.5 ? a.brake : b.brake;
    out.reverse = t < 0.5 ? a.reverse : b.reverse;
    return out;
  }

  /** 출발선 기준 거리 d(m)를 처음 지난 시각(ms). 표지 밖이면 undefined. */
  timeAt(d: number): number | undefined {
    const k = d / SOLO_MARK;
    const n = this.marks.length;
    if (!(k >= 0) || k > n - 1) return undefined;
    const i = Math.min(n - 1, Math.floor(k));
    const j = Math.min(n - 1, i + 1);
    return lerp(this.marks[i]!, this.marks[j]!, k - i);
  }

  /** 시간 차(ms) = 지금 시각 − 이 기록이 같은 거리를 지난 시각. 음수 = 앞섬. */
  gapMs(distance: number, nowMs: number): number | undefined {
    const at = this.timeAt(distance);
    return at === undefined ? undefined : nowMs - at;
  }
}
```

**Step 4:** 같은 명령 → PASS.

**Step 5: 커밋** — `feat(sim): 기록 재생과 시간 차 추가`

---

### Task 6: 조작 기록으로 다시 달리기 + 결정론 시험(slow)

1-b 검증의 바탕: 기록한 조작만으로 새 차가 같은 랩 시각·같은 끝 자세를 낸다(같은 엔진). 직렬화를 거쳐도 같아야 한다.

**Files:**
- Create: `src/sim/race/soloReplay.ts`
- Test: `src/sim/race/soloReplay.test.ts`

**Step 1: 실패하는 시험**

```ts
// src/sim/race/soloReplay.test.ts
import { describe, expect, it } from 'vitest';
import { CARS } from '../../data/cars';
import { COAST_CIRCUIT } from '../../data/tracks/coast';
import { AiDriver } from '../ai/driver';
import { buildRacingLine } from '../ai/racingLine';
import { buildTrack } from '../track/track';
import { calibrate } from '../vehicle/calibrate';
import { FULL_ASSISTS, emptyInput } from '../vehicle/types';
import { Vehicle } from '../vehicle/vehicle';
import { decodeInputs, encodeInputs } from './ghostCodec';
import { GhostRecorder } from './ghostRecorder';
import { gridSlots } from './session';
import { SoloRun } from './soloRun';
import { replayLog } from './soloReplay';

const track = buildTrack(COAST_CIRCUIT.layout);
const spec = CARS.find((c) => c.id === 'porsche-911-gt3-rs')!;
const slot = gridSlots(1, COAST_CIRCUIT.startS, track.length)[0]!;
const env = { track, startS: COAST_CIRCUIT.startS, gripScale: 0.82, assists: FULL_ASSISTS };

function freshRun(): SoloRun {
  const v = new Vehicle(calibrate(spec));
  v.placeAt(track, slot.s, slot.lateral);
  return new SoloRun(v, env);
}

describe('조작 기록으로 다시 달리기', () => {
  it('AI가 빗길 한 바퀴(중간에 트랙 복귀 한 번) → 직렬화한 조작만으로 랩 시각·끝 자세가 비트 단위로 같다', () => {
    const line = buildRacingLine(track, { margin: 1.5, lateralAccel: 10, brakeAccel: 9, topSpeed: 90 });
    const run = freshRun();
    const ai = new AiDriver(track, line, run.vehicle, { pace: 0.97, seed: 3, gripScale: env.gripScale });
    const rec = new GhostRecorder();
    rec.begin(run.vehicle);
    const input = emptyInput();
    for (let t = 0; t < 120 * 200 && !run.finished; t++) {
      if (t === 1500) run.requestRecover();
      ai.update(1 / 120, [run.vehicle], input);
      const r = run.tick(input);
      rec.onTick(t, input, r.recovered, run.vehicle);
    }
    expect(run.lapMs).toBeDefined();
    const log = decodeInputs(encodeInputs(rec.log()));
    expect(log.recovers).toEqual([1500]);

    const again = replayLog(freshRun(), log);
    expect(again.lapMs).toBe(run.lapMs);
    expect(again.ticks).toBe(run.ticks);
    expect(again.vehicle.x).toBe(run.vehicle.x);
    expect(again.vehicle.z).toBe(run.vehicle.z);
    expect(again.vehicle.yaw).toBe(run.vehicle.yaw);
  });
});
```

**Step 2:** `npx vitest run --project unit src/sim/race/soloReplay.test.ts` → FAIL.

**Step 3: 구현**

```ts
// src/sim/race/soloReplay.ts
import { emptyInput } from '../vehicle/types';
import type { InputLog } from './ghostTypes';
import type { SoloRun } from './soloRun';

/**
 * 조작 기록만으로 한 판을 다시 돈다(같은 차·트랙·조건·시작 자리의 새 SoloRun을 넘긴다).
 * 결승선을 지나거나 기록된 틱 수를 다 돌면 멈춘다. 온라인 기록판(1-b) 검증이 이것을 돌린다.
 */
export function replayLog(run: SoloRun, log: InputLog): SoloRun {
  const input = emptyInput();
  let c = 0;
  let r = 0;
  for (let t = 0; t < log.ticks && !run.finished; t++) {
    while (c < log.changes.length && log.changes[c]!.tick <= t) {
      const ch = log.changes[c]!;
      input.throttle = ch.throttle;
      input.brake = ch.brake;
      input.steer = ch.steer;
      input.handbrake = ch.handbrake;
      input.nitro = ch.nitro;
      input.steerMode = ch.steerMode;
      c++;
    }
    if (r < log.recovers.length && log.recovers[r] === t) {
      run.requestRecover();
      r++;
    }
    run.tick(input);
  }
  return run;
}
```

**Step 4:** 같은 명령 → PASS. 실패하면(값이 다름) 차이가 생긴 첫 틱을 찾아 `SoloRun`·기록기 순서를 고친다 — 시험의 허용 오차를 늘리지 않는다.

**Step 5: 커밋** — `test(sim): 조작 기록 다시 달리기 결정론 시험`

**Step 6: 물리 기준값 시험(코드 리뷰 반영)** — `src/sim/race/soloGolden.test.ts` + `src/sim/race/soloGolden.json`

- 기준 조작 기록은 **키보드처럼 0/±1만 쓰는 각본 운전자**(순수 추종 조향을 데드존·히스테리시스로 −1/0/1로, 가속은 목표 속도로 0/1, `steerMode: 'keyboard'`)가 만든다 → 바뀌는 틱이 적어 기록이 작다. 트랙(coast·city·proving)마다 출발 신호부터 30초(3600틱), `porsche-911-gt3-rs` × 마른 노면 × `FULL_ASSISTS`. 완주할 필요는 없다(벽에 닿아도 결정론적이다).
- JSON에는 트랙마다 `{ inputs: base64(encodeInputs(log)), end: { x, z, yaw, speed, nitro, marks: run.marks.length } }`를 둔다. 시험은 저장된 조작을 `replayLog`로 새 `SoloRun`에서 다시 돌려 끝 상태를 `toBe`로 비교한다 — AI를 고쳐도 깨지지 않고, 1-b 검증과 같은 길이다.
- `UPDATE_SOLO_GOLDEN=1 npx vitest run --project unit src/sim/race/soloGolden.test.ts`면 각본 운전자로 조작을 새로 만들어 다시 쓴다(핸들링 스탯 시험 방식).
- 실패 메시지: 「물리·트랙·차 데이터가 바뀌어 기록 도전 기준값이 달라졌다 → src/sim/version.ts의 SIM_VERSION을 올리고 다시 만든다: <명령>」. `version.ts` 주석에도 트랙·차 데이터 변경을 적는다.
- 커밋 — `test(sim): 기록 도전 물리 기준값 시험`

---

### Task 7: 기록 저장소 `GhostStore`

**Files:**
- Create: `src/save/ghostStore.ts`
- Test: `src/save/ghostStore.test.ts`

**Step 1: 실패하는 시험**

```ts
// src/save/ghostStore.test.ts
import { describe, expect, it } from 'vitest';
import { GHOST_KEY, GhostStore, type GhostEntry } from './ghostStore';
import type { StorageLike } from './store';

class MemStorage implements StorageLike {
  map = new Map<string, string>();
  failWrites = false;
  getItem(k: string): string | null {
    return this.map.get(k) ?? null;
  }
  setItem(k: string, v: string): void {
    if (this.failWrites) throw new Error('QuotaExceededError');
    this.map.set(k, v);
  }
  removeItem(k: string): void {
    this.map.delete(k);
  }
}

const entry = (lapMs: number, carId = 'mazda-rx7'): GhostEntry => ({
  format: 1,
  sim: 1,
  trackId: 'coast',
  surface: 'dry',
  carId,
  paint: 0xff0000,
  timeOfDay: 'day',
  weather: 'clear',
  assists: 0,
  lapMs,
  date: '2026-12-05T00:00:00.000Z',
  startS: 374,
  lateral: -3,
  motion: 'AAAA',
  inputs: 'AAAA',
  marks: '',
});

describe('GhostStore', () => {
  it('첫 기록은 새 최고이자 그 차의 최고, 저장소에 남는다', () => {
    const mem = new MemStorage();
    const store = new GhostStore(mem);
    expect(store.submit(entry(90000))).toEqual({ newBest: true, carBest: true, prevBestMs: undefined, prevCarBestMs: undefined });
    expect(new GhostStore(mem).slot('coast', 'dry')?.best?.lapMs).toBe(90000);
  });

  it('느리면 최고는 그대로, 다른 차라면 그 차의 최고만 남긴다', () => {
    const store = new GhostStore(new MemStorage());
    store.submit(entry(90000, 'mazda-rx7'));
    expect(store.submit(entry(91000, 'mazda-rx7'))).toEqual({ newBest: false, carBest: false, prevBestMs: 90000, prevCarBestMs: 90000 });
    expect(store.submit(entry(95000, 'audi-r8-v10'))).toEqual({ newBest: false, carBest: true, prevBestMs: 90000, prevCarBestMs: undefined });
    const slot = store.slot('coast', 'dry')!;
    expect(slot.best?.lapMs).toBe(90000);
    expect(slot.carBest).toEqual({ 'mazda-rx7': 90000, 'audi-r8-v10': 95000 });
  });

  it('빠르면 최고 기록(반투명한 차)을 바꾼다', () => {
    const store = new GhostStore(new MemStorage());
    store.submit(entry(90000));
    expect(store.submit(entry(89000, 'audi-r8-v10')).newBest).toBe(true);
    expect(store.slot('coast', 'dry')?.best?.carId).toBe('audi-r8-v10');
  });

  it('JSON이 깨지면 백업 키로 옮기고 빈 상태로 시작, 비운 것을 알린다', () => {
    const mem = new MemStorage();
    mem.setItem(GHOST_KEY, '{not json');
    const store = new GhostStore(mem);
    expect(store.slot('coast', 'dry')).toBeUndefined();
    expect(store.dropped).toBe(true);
    expect(mem.map.has(`${GHOST_KEY}:backup`)).toBe(true);
    // 정리된 상태를 바로 저장해 다시 열어도 또 백업하지 않는다.
    expect(new GhostStore(mem).dropped).toBe(false);
  });

  it('칸 하나가 깨지면 그 칸만 버린다', () => {
    const mem = new MemStorage();
    mem.setItem(GHOST_KEY, JSON.stringify({ version: 1, slots: { 'coast:dry': { best: entry(90000), carBest: { 'mazda-rx7': 90000 } }, 'city:wet': { best: { lapMs: 'x' }, carBest: {} } } }));
    const store = new GhostStore(mem);
    expect(store.slot('coast', 'dry')?.best?.lapMs).toBe(90000);
    expect(store.slot('city', 'wet')).toBeUndefined();
    expect(store.dropped).toBe(true);
  });

  it('쓰기에 실패하면 메모리에 두고 persistent = false', () => {
    const mem = new MemStorage();
    mem.failWrites = true;
    const store = new GhostStore(mem);
    store.submit(entry(90000));
    expect(store.persistent).toBe(false);
    expect(store.slot('coast', 'dry')?.best?.lapMs).toBe(90000);
  });

  it('저장소가 없으면 처음부터 persistent = false', () => {
    expect(new GhostStore(null).persistent).toBe(false);
  });
});
```

**Step 2:** `npx vitest run --project unit src/save/ghostStore.test.ts` → FAIL.

**Step 3: 구현**

```ts
// src/save/ghostStore.ts
import { SURFACES, slotKey, type Surface } from '../data/challenge';
import { TIMES_OF_DAY, WEATHERS, type TimeOfDay, type Weather } from '../data/conditions';
import { isAssistLevel, type AssistLevel } from '../sim/vehicle/assistLevels';
import type { StorageLike } from './store';

export const GHOST_KEY = 'apex-overdrive:ghosts';

/** 칸 하나의 최고 기록: 반투명한 차 재생(움직임)·검증(조작)·시간 차(표지)를 함께 담는다. 바이트는 base64. */
export interface GhostEntry {
  format: 1;
  /** 기록할 때의 물리 버전(`SIM_VERSION`). */
  sim: number;
  trackId: string;
  surface: Surface;
  carId: string;
  paint: number;
  timeOfDay: TimeOfDay;
  weather: Weather;
  assists: AssistLevel;
  lapMs: number;
  date: string;
  /** 출발 자리(트랙 진행거리 s·횡오프셋): 검증이 같은 자리에서 다시 돈다. */
  startS: number;
  lateral: number;
  motion: string;
  inputs: string;
  marks: string;
}

export interface ChallengeSlot {
  best?: GhostEntry;
  /** 차별 최고 시각(ms): 「이 차로는 가장 빠른 기록」용. */
  carBest: Record<string, number>;
}

export interface SubmitResult {
  newBest: boolean;
  carBest: boolean;
  prevBestMs: number | undefined;
  prevCarBestMs: number | undefined;
}

const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const str = (v: unknown): v is string => typeof v === 'string';

function isEntry(v: unknown): v is GhostEntry {
  if (!v || typeof v !== 'object') return false;
  const e = v as Record<string, unknown>;
  return (
    e.format === 1 &&
    num(e.sim) &&
    str(e.trackId) &&
    SURFACES.includes(e.surface as Surface) &&
    str(e.carId) &&
    num(e.paint) &&
    TIMES_OF_DAY.includes(e.timeOfDay as TimeOfDay) &&
    WEATHERS.includes(e.weather as Weather) &&
    isAssistLevel(e.assists) &&
    num(e.lapMs) &&
    e.lapMs > 0 &&
    str(e.date) &&
    num(e.startS) &&
    num(e.lateral) &&
    str(e.motion) &&
    str(e.inputs) &&
    str(e.marks)
  );
}

function readSlot(v: unknown): ChallengeSlot | undefined {
  if (!v || typeof v !== 'object') return undefined;
  const s = v as Record<string, unknown>;
  if (s.best !== undefined && !isEntry(s.best)) return undefined;
  const carBest: Record<string, number> = {};
  if (s.carBest && typeof s.carBest === 'object') {
    for (const [id, ms] of Object.entries(s.carBest as Record<string, unknown>)) if (num(ms) && ms > 0) carBest[id] = ms;
  }
  return { best: s.best as GhostEntry | undefined, carBest };
}

/**
 * 기록 도전 기록(localStorage 별도 키 — 메인 저장과 크기·손상을 나눈다). 칸(`트랙:노면`)마다 최고 기록 하나 + 차별 최고 시각.
 * 깨진 데이터는 백업 키로 옮기고 그 칸만 버린다(`dropped`). 쓸 수 없으면 메모리에만 둔다(`persistent = false`).
 */
export class GhostStore {
  persistent: boolean;
  /** 읽다가 깨진 기록을 버렸는지(설정 화면이 한 번 알린다). */
  dropped = false;
  private readonly storage: StorageLike | null;
  private readonly key: string;
  private slots: Record<string, ChallengeSlot> = {};

  constructor(storage: StorageLike | null, key = GHOST_KEY) {
    this.storage = storage;
    this.key = key;
    this.persistent = storage !== null;
    this.load();
  }

  slot(trackId: string, surface: Surface): ChallengeSlot | undefined {
    return this.slots[slotKey(trackId, surface)];
  }

  submit(e: GhostEntry): SubmitResult {
    const k = slotKey(e.trackId, e.surface);
    const slot = (this.slots[k] ??= { carBest: {} });
    const prevBestMs = slot.best?.lapMs;
    const prevCarBestMs = slot.carBest[e.carId];
    const newBest = prevBestMs === undefined || e.lapMs < prevBestMs;
    const carBest = prevCarBestMs === undefined || e.lapMs < prevCarBestMs;
    if (newBest) slot.best = e;
    if (carBest) slot.carBest[e.carId] = e.lapMs;
    if (newBest || carBest) this.save();
    return { newBest, carBest, prevBestMs, prevCarBestMs };
  }

  private load(): void {
    let raw: string | null = null;
    try {
      raw = this.storage?.getItem(this.key) ?? null;
    } catch {
      this.persistent = false;
      return;
    }
    if (raw === null) return;
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      this.backup(raw);
      return;
    }
    const slots = (parsed as { slots?: unknown } | null)?.slots;
    if (!slots || typeof slots !== 'object') {
      this.backup(raw);
      return;
    }
    let bad = false;
    for (const [k, v] of Object.entries(slots as Record<string, unknown>)) {
      const s = readSlot(v);
      if (s) this.slots[k] = s;
      else bad = true;
    }
    if (bad) this.backup(raw);
  }

  /** 깨진 원문을 백업 키 하나에 덮어쓰고(새로 고침마다 쌓이지 않게) 정리된 칸을 바로 저장한다. */
  private backup(raw: string): void {
    this.dropped = true;
    try {
      this.storage?.setItem(`${this.key}:backup`, raw);
    } catch {
      // 백업도 못 하면 버린다.
    }
    this.save();
  }

  private save(): void {
    if (!this.storage || !this.persistent) return;
    try {
      this.storage.setItem(this.key, JSON.stringify({ version: 1, slots: this.slots }));
    } catch {
      this.persistent = false;
    }
  }
}
```

**Step 4:** 같은 명령 → PASS. `npm run typecheck`.

**Step 5: 커밋** — `feat(save): 기록 도전 저장소 추가`

---

## B. 게임에 잇기

> 이 절의 `Game.ts` 줄 번호는 2026-12-05 `main`(d86e7d9) 기준이다. 먼저 해당 함수를 읽고 맞춘다.
> 주요 지점: `RaceSetup`(Game.ts:101) · `startRace`(633) · `onFinishLine`(774) · `showResults`(675) · `beginShow`(732) · `handleKeys`(949) · `restartRace`(1246) · `frame`(1470, 스텝 루프 1510-1548, `session.update` 1634, `hudState` 1681-1715) · `showtime.ts`(`ShowOptions` 13, `hintLayout` 107).

### Task 8: 저장 `seen.challengeIntro`, 맥 키캡, 키 동작

**Files:**
- Modify: `src/save/store.ts`(`SaveData.seen`, `defaultSave`, `sanitize`) + Test `src/save/store.test.ts`
- Create: `src/ui/kit/platform.ts` + Test `src/ui/kit/platform.test.ts`
- Modify: `src/input/keyboard.ts`(`Action`에 `retry: ['Backspace']`, `confirm: ['Enter', 'NumpadEnter']`) + Test `src/input/keyboard.test.ts`

**Step 1: 실패하는 시험**

- `store.test.ts`: 기본값 `seen.challengeIntro === false`, `{"seen":{"challengeIntro":true}}`를 읽으면 참, 문자열 같은 잘못된 값이면 거짓(옛 저장에는 칸이 없음 → 거짓).
- `platform.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { isMac, retryKeyLabel } from './platform';

describe('platform', () => {
  it('맥을 알아본다(userAgentData 우선, 없으면 platform)', () => {
    expect(isMac({ userAgentData: { platform: 'macOS' }, platform: '' })).toBe(true);
    expect(isMac({ platform: 'MacIntel' })).toBe(true);
    expect(isMac({ platform: 'Win32' })).toBe(false);
    expect(isMac({ platform: 'iPhone' })).toBe(false);
  });
  it('다시 시작 키캡: 맥은 delete, 그 밖은 Backspace', () => {
    expect(retryKeyLabel(true)).toBe('delete');
    expect(retryKeyLabel(false)).toBe('Backspace');
  });
});
```

- `keyboard.test.ts`: Backspace keydown → `wasPressed('retry')`, Enter → `wasPressed('confirm')`, 둘 다 `preventDefault` 호출(기존 시험의 가짜 이벤트 방식을 따른다).

**Step 2:** `npx vitest run --project unit src/save/store.test.ts src/ui/kit/platform.test.ts src/input/keyboard.test.ts` → FAIL.

**Step 3: 구현**

```ts
// src/ui/kit/platform.ts
export interface NavigatorLike {
  platform?: string;
  userAgentData?: { platform?: string };
}

/** 맥(macOS)인가: 키캡 글자를 맥 자판에 맞춘다(Backspace 자리 키에 'delete'라고 적혀 있다). */
export function isMac(nav: NavigatorLike = navigator as NavigatorLike): boolean {
  const p = nav.userAgentData?.platform || nav.platform || '';
  return /^mac/i.test(p);
}

/** 기록 도전 「다시 시작」 키캡. */
export function retryKeyLabel(mac = isMac()): string {
  return mac ? 'delete' : 'Backspace';
}
```

`SaveData`에 `seen: { challengeIntro: boolean }`, `defaultSave()`에 `seen: { challengeIntro: false }`, `sanitize`에서 `r.seen?.challengeIntro === true`일 때만 참. `VERSION`은 그대로(칸 추가는 기본값으로 채워진다).

**Step 4:** 같은 명령 → PASS. `npm run typecheck`.

**Step 5: 커밋** — `feat: 다시 시작 키와 맥 키캡 추가`

---

### Task 9: 결과 판 문구(순수 뷰모델)

**Files:**
- Create: `src/app/challengeOutcome.ts`
- Test: `src/app/challengeOutcome.test.ts`

결과 판·알림·효과음을 무엇으로 할지 한 곳에서 정한다. 시간은 `formatLapTime`(세 자리), 결과 판 차이는 세 자리, 아까움 문구는 두 자리.

**Step 1: 실패하는 시험**

```ts
// src/app/challengeOutcome.test.ts
import { describe, expect, it } from 'vitest';
import { outcomeView } from './challengeOutcome';

const r = (o: Partial<{ newBest: boolean; carBest: boolean; prevBestMs: number; prevCarBestMs: number }>) => ({ newBest: false, carBest: false, prevBestMs: undefined, prevCarBestMs: undefined, ...o });

describe('outcomeView', () => {
  it('첫 기록', () => {
    expect(outcomeView(r({ newBest: true, carBest: true }), 92410)).toEqual({
      kind: 'first',
      title: '첫 기록',
      rows: [{ k: '이번', v: '1:32.410' }],
      note: '다음부터 이 주행이 반투명한 차로 달립니다',
    });
  });

  it('신기록: 이전 최고와 차이(세 자리)', () => {
    expect(outcomeView(r({ newBest: true, carBest: true, prevBestMs: 92410 }), 91990)).toEqual({
      kind: 'best',
      title: 'NEW BEST',
      rows: [
        { k: '이번', v: '1:31.990' },
        { k: '이전 최고', v: '1:32.410' },
        { k: '차이', v: '−0.420', tone: 'best' },
      ],
      note: '다음부터 이 주행이 반투명한 차로 달립니다',
    });
  });

  it('이 차로는 가장 빠름(전체 최고는 못 깸)', () => {
    const v = outcomeView(r({ carBest: true, prevBestMs: 90000 }), 95000);
    expect(v.kind).toBe('carBest');
    expect(v.title).toBe('이 차로는 가장 빠른 기록');
    expect(v.rows[2]).toEqual({ k: '차이', v: '+5.000', tone: 'behind' });
  });

  it('0.2초 안으로 못 깸: 아까움', () => {
    const v = outcomeView(r({ prevBestMs: 90000, prevCarBestMs: 90000 }), 90080);
    expect(v.kind).toBe('close');
    expect(v.title).toBe('0.08초 차이 — 거의 다 왔습니다');
  });

  it('그냥 못 깸: 제목 없음', () => {
    const v = outcomeView(r({ prevBestMs: 90000, prevCarBestMs: 90000 }), 93000);
    expect(v.kind).toBe('slower');
    expect(v.title).toBeUndefined();
    expect(v.note).toBeUndefined();
  });
});
```

**Step 2:** `npx vitest run --project unit src/app/challengeOutcome.test.ts` → FAIL.

**Step 3: 구현**

```ts
// src/app/challengeOutcome.ts
import type { SubmitResult } from '../save/ghostStore';
import { formatLapTime } from '../ui/hud/format';

export type OutcomeKind = 'first' | 'best' | 'carBest' | 'close' | 'slower';

export interface OutcomeRow {
  k: string;
  v: string;
  /** 숫자 색: best = 보라(--best), behind = 노랑(--caution). */
  tone?: 'best' | 'behind';
}

export interface OutcomeView {
  kind: OutcomeKind;
  title?: string;
  rows: OutcomeRow[];
  note?: string;
}

/** 아깝게 못 깼다고 말해 주는 차이(ms). */
export const CLOSE_MS = 200;
const MINUS = '−';
const NEXT = '다음부터 이 주행이 반투명한 차로 달립니다';

function gap3(ms: number): string {
  const s = (Math.abs(ms) / 1000).toFixed(3);
  return `${ms < 0 ? MINUS : '+'}${s}`;
}

/** 기록 도전 한 판이 끝났을 때 결과 판에 쓸 것(저장 결과 + 이번 시각). */
export function outcomeView(r: SubmitResult, lapMs: number): OutcomeView {
  const rows: OutcomeRow[] = [{ k: '이번', v: formatLapTime(lapMs) }];
  if (r.prevBestMs === undefined) return { kind: 'first', title: '첫 기록', rows, note: NEXT };
  const diff = lapMs - r.prevBestMs;
  rows.push({ k: r.newBest ? '이전 최고' : '최고', v: formatLapTime(r.prevBestMs) }, { k: '차이', v: gap3(diff), tone: diff < 0 ? 'best' : 'behind' });
  if (r.newBest) return { kind: 'best', title: 'NEW BEST', rows, note: NEXT };
  if (r.carBest) return { kind: 'carBest', title: '이 차로는 가장 빠른 기록', rows };
  if (diff <= CLOSE_MS) return { kind: 'close', title: `${(diff / 1000).toFixed(2)}초 차이 — 거의 다 왔습니다`, rows };
  return { kind: 'slower', rows };
}
```

**Step 4:** PASS. **Step 5: 커밋** — `feat: 기록 도전 결과 문구 추가`

---

### Task 10: 기록 도전 한 판 묶음 `ChallengeSession`

`Game`이 부를 접착부: SoloRun·기록기·목표 재생·저장을 묶는다(three 없음 → 단위 시험 가능).

**Files:**
- Create: `src/app/challengeSession.ts`
- Test: `src/app/challengeSession.test.ts`

**공개 모양**

```ts
export interface ChallengeSetup {
  carId: string;
  paint: number;
  trackId: string;
  timeOfDay: TimeOfDay;
  weather: Weather;
  assists: AssistLevel;
}

export class ChallengeSession {
  /** 이번 판(다시 시작마다 새로). */
  run: SoloRun;
  /** 겨루는 기록(없으면 첫 판). */
  target: GhostPlayback | undefined;
  targetEntry: GhostEntry | undefined;
  /** 이 페이지에서 바로 전 시도의 시각(타워 「직전」). */
  previousMs: number | undefined;
  /** 이 페이지에서 끝낸 판 수(큰 조작 안내는 0일 때만). */
  attempts: number;
  constructor(store: GhostStore, setup: ChallengeSetup, env: SoloRunEnv, vehicle: Vehicle, start: { s: number; lateral: number });
  /** 차를 출발 자리에 세우고 새 판을 준비한다(첫 판·다시 시작 모두). */
  reset(): void;
  /** 출발 신호 뒤 한 틱: run.tick + 기록. */
  tick(input: DriverInput): SoloTick;
  /** 지금 시간 차(ms) — 목표가 없거나 출발선 전이면 undefined. */
  gapMs(): number | undefined;
  /** 결승선을 지난 직후 한 번: 기록을 저장하고 결과를 돌려준다. 신기록이면 target을 이번 주행으로 바꾼다. */
  finish(): { result: SubmitResult; view: OutcomeView; entry: GhostEntry };
}
```

- 생성자: `store.slot(trackId, surfaceOf(weather))?.best`가 있으면 `targetEntry`로 두고 `fromBase64` → `decodeMotion`·`decodeMarks`로 `GhostPlayback`을 만든다. 디코드가 던지면 목표 없음으로 둔다(손상).
- `reset()`: `vehicle.placeAt(track, start.s, start.lateral)`(부스트 게이지 빼고 새 차 상태로 되돌린다 — 211624a), `vehicle.nitro = 1`, 새 `SoloRun`, `recorder.begin(run)`(`run.ticks`가 0일 때만).
- `tick`: `const r = run.tick(input); recorder.onTick(run, input, r); return r;`(돌려준 `SoloTick`은 다음 틱이 덮어쓴다)
- `finish`: (`store.submit`은 잘못된 기록이면 예외 — 잡아서 「저장 안 됨」으로 처리하고 결과 판은 그대로 보인다) `GhostEntry`를 만든다(`format: 1`, `sim: SIM_VERSION`, setup 값, `surface: surfaceOf(weather)`, `lapMs: run.lapMs!`, `date: new Date().toISOString()`, `startS/lateral: start`, `motion: toBase64(encodeMotion(recorder.motion))`, `inputs: keepInputs ? toBase64(encodeInputs(recorder.log())) : ''`(자동 주행 판은 매 틱 조작이 바뀌어 한 바퀴 30만 자가 넘는다 → 생성자 옵션 `keepInputs = !autopilot`, 빈 문자열 = 검증 불가 기록), `marks: toBase64(encodeMarks(run.marks))`) → `store.submit` → `outcomeView`. 신기록이면 `target = new GhostPlayback(recorder.motion.slice(), run.marks.slice(), lapMs)`, `targetEntry = entry`. `previousMs = lapMs`, `attempts++`.

**Step 1: 시험**(proving 트랙, `MemStorage`는 Task 7과 같은 것을 시험 파일 안에 둔다):
1. 목표 없음 → `gapMs()` undefined, `target` undefined.
2. 가속만 주며 결승까지(최대 120×120틱) → `finish()`가 `view.kind === 'first'`, 저장소 칸에 기록이 생기고 `target`이 생긴다.
3. `reset()` 후 같은 조작으로 출발선을 지나 몇 초 → `gapMs()`가 0 근처(|gap| < 20ms).
4. 같은 저장소로 새 `ChallengeSession`을 만들면 디코드한 목표가 있다(`targetEntry.lapMs`가 같다).
5. 저장소의 `motion`이 깨진 base64면 목표 없음으로 시작(예외 없이).
6. `keepInputs: false`면 저장된 기록의 `inputs`가 빈 문자열.

가속만으로 proving을 완주하지 못하면(벽에 막힘) 시험 운전자 `purePursuitSteer`로 조향을 넣는다(`src/sim/ai/testDriver.ts` 참고).

**Step 2:** FAIL 확인 → **Step 3:** 구현 → **Step 4:** PASS → **Step 5: 커밋** — `feat: 기록 도전 한 판 묶음 추가`

---

### Task 11: 반투명한 차 `GhostCar`

**Files:**
- Create: `src/render/car/ghostCar.ts`
- Test: `src/render/car/ghostCar.test.ts`(순수 함수), `src/render/car/ghostCar.browser.test.ts`

**동작**
- `ghostFade(distanceToCamera)`: 2m 안 0 → 6m 이상 1(smoothstep). 순수 함수, 단위 시험.
- `class GhostCar { constructor(scene: Scene); show(spec: CarSpec, devModel: boolean): Promise<void>; hide(): void; update(pose: GhostPose, camera: Vector3, dt: number): void; get root(): Object3D | undefined; dispose(): void }`
- `show`: `modelFitFor(spec, devModel)` → `loadCarTemplate(spec, fit)` → `createAiCar(template, spec, 0xffffff)`(lite). 못 받으면 `buildCar(spec)`. 같은 차를 다시 보이면 모델을 재사용한다. 받는 순서는 Game이 `rivals.loads.run(...)`으로 감싼다(플레이어 차가 먼저).
- 재질 바꾸기(`applyGhostLook(root)`): 모델 안 모든 `Mesh`/`InstancedMesh`에 대해
  - 접지 그림자 판(`contactShadow`, 이름이나 `MeshBasicMaterial`+`transparent`로 찾는다 — `modelCar.ts:532-542`, `buildCar.ts`에서 이름을 확인)은 `visible = false`.
  - `castShadow = false`, `receiveShadow = false`, `userData.treatAsOpaque = true`.
  - 깊이 먼저: 같은 지오메트리로 `colorWrite: false, depthWrite: true, transparent: true` 재질의 형제 메시를 붙이고 `renderOrder = 20`. 색 메시는 아래 고스트 재질, `renderOrder = 21`(앞면만 보이는 반투명 — 차 안쪽 면이 비치지 않는다). 공용 재질(유리)은 고치지 않고 바꿔 끼운다.
  - 고스트 재질 하나를 모든 색 메시가 같이 쓴다(차 한 대당 1개, 셰이더 1개). 조명을 받지 않는 차가운 흰빛 + 테두리 빛(프레넬)이라 밤·안개에서도 보인다. 불투명도는 유니폼 `uOpacity`(셰이더 재컴파일 없음):

```ts
new ShaderMaterial({
  uniforms: { uColor: { value: new Color(0xdfe9ff) }, uRim: { value: new Color(0xffffff) }, uOpacity: { value: 0.32 } },
  vertexShader: /* glsl */ `
    #include <common>
    #include <skinning_pars_vertex>
    varying vec3 vN; varying vec3 vV;
    void main() {
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      #ifdef USE_INSTANCING
        mv = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
      #endif
      vN = normalize(normalMatrix * normal);
      vV = normalize(-mv.xyz);
      gl_Position = projectionMatrix * mv;
    }`,
  fragmentShader: /* glsl */ `
    uniform vec3 uColor; uniform vec3 uRim; uniform float uOpacity;
    varying vec3 vN; varying vec3 vV;
    void main() {
      float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.0);
      gl_FragColor = vec4(mix(uColor, uRim, f), uOpacity * (0.45 + 0.55 * f));
    }`,
  transparent: true,
  depthWrite: false,
  depthFunc: LessEqualDepth,
});
```

  (인스턴스 바퀴는 `InstancedMesh`면 `USE_INSTANCING`이 켜진다 — 셰이더 정의를 확인하고, 바퀴 법선은 인스턴스 회전을 무시해도 보기에 차이가 작다.)
- `update`: `root.position.set(pose.x, pose.y, pose.z)` + `CarView`와 같은 기준(노면 법선 `pose.nx/ny/nz`, `yaw`)으로 방향 → `model.body.rotation.set(-pose.bodyPitch, 0, pose.bodyRoll, 'YXZ')` → 바퀴: 회전각은 `spin += pose.speed * dt / 바퀴 반지름`(반지름은 `model.wheels[i]`에서), 앞바퀴 조향 `pose.steer`, 뒤 0, 서스펜션 0 → `updateWheels`. `uOpacity = 0.32 * ghostFade(카메라 거리)`, 0이면 `visible = false`.

**Step 1: 시험**
- 단위: `ghostFade(0) === 0`, `ghostFade(10) === 1`, 2~6m에서 단조 증가.
- 브라우저(`modelCar.browser.test.ts`의 차 불러오기 방식을 따른다): `show(mazda)` 뒤 (a) 그림자를 드리우는 메시 0개, (b) 고스트 재질 인스턴스 1개(모든 색 메시가 같은 재질), (c) `renderer.info.programs` 수가 `update` 100번(불투명도 바뀜) 뒤에도 늘지 않음, (d) 그리기 횟수 상한(lite 차 그리기 수 × 2 + 4 이하).

**Step 2~4:** FAIL → 구현 → `npx vitest run --project unit src/render/car/ghostCar.test.ts && npx vitest run --project browser src/render/car/ghostCar.browser.test.ts` PASS.

**Step 5: 커밋** — `feat(render): 반투명한 차 추가`

---

### Task 12: HUD — 타워 기록 도전 표시·이름표·미니맵 고리·안내 카드·결과 판

**Files:**
- Modify: `src/ui/hud/LapPanel.ts`(`setChallenge(on)`, `setNote(text?)`), `src/ui/hud/Hud.ts`(아래 메서드), `src/ui/hud/types.ts`(`MinimapMarker.kind`에 `'ghost'`), `src/ui/hud/Minimap.ts`(고리 풀), `src/ui/hud/ControlsHint.ts`(`setRetryKey(label?)`), `src/ui/hud/hud.css`
- Create: `src/ui/hud/GhostTag.ts`(+ 순수 `tagPlacement`), `src/ui/hud/ChallengeIntro.ts`, `src/ui/hud/ChallengeResult.ts`, `src/ui/hud/challenge.css`
- Test: `src/ui/hud/GhostTag.test.ts`(순수), `src/ui/hud/Challenge.browser.test.ts`

**Hud에 더할 공개 메서드**

```ts
/** 기록 도전: 순위표·순위 배지·니어미스·추월 보상을 숨기고(루트 클래스 is-solo) 타워를 기록 도전 표시로. */
setSolo(on: boolean): void;
/** 타워 차이 칸 자리 메모(첫 판 「첫 기록 — 비교할 기록 없음」). undefined면 차이 숫자를 보인다. */
setLapNote(text: string | undefined): void;
/** 반투명한 차 이름표: 화면 좌표(px)·크기. null이면 숨김. */
setGhostTag(p: { x: number; y: number; scale: number } | null): void;
showChallengeIntro(retryKey: string, onClose: () => void): void;
hideChallengeIntro(): void;
showChallengeResult(view: OutcomeView, retryKey: string): void; // hideResults()가 같이 숨긴다
setRetryKey(label: string | undefined): void; // 조작 안내 줄에 「⌫ 다시 시작」(키캡 글자 = label)
```

- `LapPanel.setChallenge(true)`: 머리 「랩」 → 「기록 도전」, 숫자·`/N` 숨김, 「최고」 → 「목표」. `false`면 되돌림. 차이 칸 색 규칙은 그대로(앞섬 초록 `--gain`, 뒤짐 노랑 `--caution`).
- `GhostTag`: 글자 「최고 기록」(Pit Wall 라벨 부품). 순수 `tagPlacement(ndc: {x,y,z}, distance, viewport: {w,h})` → `{x, y, scale} | null`: 화면 밖(|x|>1, |y|>1, z∉(−1,1))이면 null, 15m 안이면 null, 15~120m 사이 scale 1 → 0.6, 120m 넘으면 null. 시험: 각 경계.
- 미니맵: kind `'ghost'`는 속 빈 고리(`circle` + `fill: none; stroke: var(--text)`), 플레이어 아래 층.
- `ChallengeIntro`: 설계 2-2의 네 줄, 키캡 `⌫`(맥은 `delete`), 아래 `Enter 시작`. 화면 가운데 판(kit 판 부품), 큰 조작 안내와 같은 자리.
- `ChallengeResult`: 제목(있으면; `NEW BEST`는 영어 알림 낱말이라 그대로), 행(`이번`·`이전 최고`/`최고`·`차이`; `tone`에 따라 `--best`/`--caution` 숫자색), 메모, 아래 키 줄은 메뉴 결과 화면 안내 줄이 그린다(여기 없음).
- 모든 새 CSS는 `tokens.css` 변수만, 기울임 없음.

**Step 1: 시험**
- `GhostTag.test.ts`(순수 경계).
- `Challenge.browser.test.ts`(`Hud.browser.test.ts`의 만들기 방식을 따른다): `setSolo(true)` → 순위표·순위 배지 안 보임, 타워 머리 글자 「기록 도전」, 「목표」 라벨 / `setLapNote('첫 기록 — 비교할 기록 없음')` → 차이 칸에 그 글자 / `update`에 `deltaMs: -420` → `−0.42`, `is-ahead` / `showChallengeResult(outcomeView(...best...))` → 「NEW BEST」·「이전 최고」·`−0.420` 보임, `hideResults()`로 사라짐 / `showChallengeIntro('delete', fn)` → 네 줄과 `delete` 키캡.

**Step 2~4:** FAIL → 구현 → PASS(`npx vitest run --project unit src/ui/hud/GhostTag.test.ts && npx vitest run --project browser src/ui/hud/Challenge.browser.test.ts`).

**Step 5: 커밋** — `feat(HUD): 기록 도전 표시 추가`

---

### Task 13: 소리 — 신기록

**Files:** Modify `src/audio/rewardVoice.ts` + Test `src/audio/rewardVoice.test.ts`

- `record(when = 0)`: 기존 `bank` 오름 화음보다 한 단 높고 길게(예: 5음 아르페지오, 마지막 음 0.5초). 기존 `rewardVoice.test.ts`가 소리를 세는 방식을 따라 「`record()`가 음 5개를 예약한다」 시험 먼저.
- 커밋 — `feat(소리): 신기록 효과음 추가`

---

### Task 14: Game — 기록 도전 종류

**Files:**
- Modify: `src/app/Game.ts`, `src/app/showtime.ts`(+ `showtime.test.ts`), `src/sim/race/session.ts`(+ `session.test.ts`), `src/app/devKeys.ts`
- Test: 위 단위 시험 + Task 18 E2E가 전체를 본다.

**Step 1: 순수 부분 시험 먼저**
- `session.test.ts`: `finishPlayer(atMs)` — 플레이어 `finishedAtMs = atMs`, `phase === 'finished'`. `laps = Infinity`면 스스로 끝나지 않는다.
- `showtime.test.ts`: `setOptions({ intro: false, finish: false })` 뒤 결승 → 바로 `results`(슬로모션 1, 결승 카메라 null). `hintLayout({ phase: 'grid', sinceGo: 0, quiet: true })` → `'off'`(다시 시작한 판은 큰 안내 없음, `manual`이 있으면 그것을 따른다).

**Step 2:** FAIL → 구현(`RaceSession.finishPlayer`, `Showtime.setOptions`, `HintState.quiet?`) → PASS → 커밋 `feat: 세션 강제 완주·연출 옵션 바꾸기 추가`

**Step 3: Game 연결**(한 커밋으로, 아래 순서대로)

1. `RaceSetup`에 `kind?: 'race' | 'challenge'`. 필드 `private kind: 'race' | 'challenge' = 'race'`, `private challenge?: ChallengeSession`, `private ghost?: GhostCar`, `private readonly ghostPose = createGhostPose()`, `private introHold = false`, `ghosts?: GhostStore`(App이 넣는다), 콜백 `onChallengeFinished?: (view: OutcomeView) => void`.
2. `beginRace(setup)`: `kind`를 기억. 기록 도전이면 상대 0대·랩 1(세션에는 `Infinity`로 넘겨 스스로 끝나지 않게), `show.setOptions({ intro: false, finish: false })`, 시네마틱 없이 `beginShow(false)`. 레이스면 `show.setOptions(showOptionsFor(params))`로 되돌린다.
3. `startRace`: 기록 도전이면 그리드 자리(상대 0대면 0번 칸)로 `ChallengeSession`을(자동 주행이면 `keepInputs: false`) 만들거나(재사용은 설정이 같고 **차 객체(`this.vehicle`)도 같을 때만** — 차를 바꾸면 Game이 새 `Vehicle`을 만든다)(같은 설정이면 재사용) `reset()`. `this.ghosts`가 없으면 메모리 저장소(`new GhostStore(null)`). 상대가 있으면 `ghost.show(opponentEntry의 차)`(받는 순서 `rivals.loads.run`), 없으면 `ghost.hide()`. 세션 `countdownSeconds`: 기록 도전 다시 시작이면 2, 아니면 4(무작위 대기는 그대로). 목표가 처음 생긴 판이고 `save.seen.challengeIntro`가 거짓이면 `introHold = true` + `hud.showChallengeIntro(retryKeyLabel(), close)`.
4. 안내 카드는 Enter를 직접 듣지 않는다: `keyboard.wasPressed('confirm')`과 카드 클릭(`showChallengeIntro`의 `onClose`)이 같은 닫기 함수를 부른다. 일시정지·다시 시작할 때는 `hud.hideChallengeIntro()`. 프레임: `introHold` 동안 `session.update`를 부르지 않는다(신호등이 켜지지 않는다). `keyboard.wasPressed('confirm')`이면 닫고 `seen.challengeIntro = true` 저장(App이 넘긴 저장 콜백 `onIntroSeen`).
5. 스텝 루프: 기록 도전이면 `v.step`·벽 대신 `const r = this.challenge.tick(this.input)`(자동 주행은 그 앞에서 `autoDriver.update`). 벽 효과는 `this.challenge.run.contact`와 `r.wall`로 기존 `pick`·흔들림 코드를 그대로 탄다. 상대 차 관련 코드는 상대가 0대라 그대로 둬도 된다. **`SoloTick`은 다음 틱이 덮어쓰므로** 루프 안에서 `recovered ||= r.recovered`, `banked += r.banked`, `r.driftEvent`는 그 자리에서 HUD로 넘긴다 → 루프 뒤 `recovered`면 카메라 `snap`.
   **원칙: 기록 도전에서 차 상태는 `SoloRun.tick`만 바꾼다.** 그래서 기록 도전에서는 프레임 단위 `this.drift.update`·`v.nitro += banked/5000`(Game.ts:1640-1641)을 건너뛰고(드리프트 점수·부스트 충전은 SoloRun이 틱마다 한다 — HUD 계기·차임·소리는 `r.banked`·`r.driftEvent`·`run.drift`로), 스킬 체인 보상 부스트(`chainNitro`, 1829)와 `addSkill`은 끈다(체인 HUD도 숨김 — 니어미스·추월이 없는 혼자 주행).
6. `handleKeys`: 기록 도전에서 R은 `challenge.run.requestRecover()`(바로 `vehicle.recover` 하지 않는다 — 조작 기록과 맞추기 위해). `retry`가 눌렸고 `mode === 'race' && !paused && session.phase !== 'finished'`이면 `retryChallenge()`. 개발 키(차·보조·시간대·날씨)는 기록 도전에서 무시(`devKeysActive`에 kind를 넘긴다 — 기록이 그 판 조건과 어긋나지 않게).
7. `retryChallenge()`: 0.2초 암전(기존 `dipOut` 부품을 0.2초로) → `startRace()` → `beginShow(false)`. `restartRace()`도 기록 도전이면 이것을 부른다(메뉴의 다시 시작·결과 판 ⌫가 같은 길).
8. 결승(미룬 콜백은 `const finished = challenge.run`을 잡아 두고 `if (challenge.run !== finished) return` — 그 사이 ⌫ `reset()`이 이미 저장했다. 저장은 결승 프레임에서 하지 않는다 — 저장소 전체 직렬화·`setItem`(칸당 약 130KB)이 사파리에서 멈칫할 수 있어 `setTimeout(…, 0)`이나 다음 프레임으로 미룬다. 결과 판 문구는 `store.slot`의 이전 값으로 먼저 계산해도 된다): 스텝 루프 뒤 `challenge.run.finished`인데 아직 처리 안 했으면 `session.finishPlayer(run.lapMs)` → (Showtime이 finish → 바로 results 이벤트) → `showResults` 대신 `const { view } = challenge.finish()` → `hud.showChallengeResult(view)`, `view.kind === 'best'`면 `rewardVoice.record()`(위쪽 알림 `notify('NEW BEST')`는 띄우지 않는다 — 결과 판 제목과 겹침. 기록 도전 결승에서는 `hud.setCinema(true)`도 부르지 않는다 — 타워·속도계는 남기고 결과 판을 띄운다. 대신 **미니맵·속도계·주행 조작 안내는 걷는다**(`showChallengeResult`가 루트 클래스 `is-result`로 미니맵·계기를 숨김 — 1366×657·1280×650에서 결과 판이 계기를 최대 35px 덮었다)(메뉴 결과 화면의 안내 줄 「⌫ 다시 시작 · M 트랙·차 바꾸기」가 왼쪽 아래 미니맵 자리에 놓여 겹친다 — `Hud`에 기록 도전 결승 상태(예: `setSoloFinished(on)`, 루트 클래스) + `hint.setLayout('off')`, 다시 시작하면 되돌림, 브라우저 시험)), `onChallengeFinished(view)`(반투명한 차는 다음 판 준비 때 바뀐다). 결승 뒤 감속 주행(`cooldown`)은 레이스와 같다.
9. HUD 상태(1681-1715 근처): 기록 도전이면 `hud.setSolo(true)`, `st.lapTimeMs = run.lapMs ?? run.timeMs`(카운트다운 중 0), `st.deltaMs = challenge.gapMs()`, `st.bestLapMs = challenge.opponent?.lapMs`, `st.lastLapMs = challenge.previousMs`, `st.position = undefined`. `hud.setLapNote(challenge.opponent ? undefined : '첫 기록 — 비교할 기록 없음')`. 조작 안내 `this.hint.setRetryKey(retryKeyLabel())`(`ControlsHint`, Hud 아님). 큰 조작 안내는 **그 페이지의 첫 기록 도전 판에만**(Game 필드 `challengeHintShown` — 트랙·차를 바꿔 세션을 새로 만들어도 다시 뜨지 않는다), 그 뒤 판은 `hintLayout`에 `quiet: true`.
10. 반투명한 차(**`challenge.opponent`를 읽는다** — `target`은 다음 판 상대라 신기록 직후 바뀐다. `ghost.show`는 판을 준비할 때(`startRace`)만 부른다): 목표가 있으면 매 프레임 `opponent.poseAt(run.timeMs + alpha × 틱, ghostPose)`(카운트다운 중에는 0초 자세) → `ghost.update(pose, camera.position, real)`. 이름표: `ghost.root` 위 1.6m를 `project(camera)` → `tagPlacement(ndc, 카메라~차 거리, HUD의 CSS px 크기)` → `hud.setGhostTag`(화면 크기는 캔버스 버퍼가 아니라 HUD CSS px — 해상도 자동 조절·DPR 때문에 다르다. 창 크기가 바뀔 때만 저장해 두고 프레임 안에서 `clientWidth`를 읽지 않는다). 미니맵 표식에 `{ kind: 'ghost', x, z, yaw }`. `blurBodies`에 `ghost.root`를 넣는다(`bodyBox`가 `treatAsOpaque` 메시도 모으게 고쳤다 — 스크린샷으로 확인). `ghost.update(pose, camera.position, real, opponent.fadeAt(t))`, 조건이 바뀌면 `ghost.apply(conditions)`, 처음 보이기 전 멈칫하지 않게 `ghost.root`를 합성기 버퍼를 묶은 채 `compileAsync`(기존 `warm`처럼), 반사 프로브 목록(`probeCars`)에는 넣지 않는다. `ghost.show`는 받기·모습 바꾸기에 실패하면 거부한다 → Game에서 `catch`(반투명한 차 없이 계속 달린다).
10-1. 메뉴에서 누른 Enter·⌫가 첫 주행 프레임으로 넘어오지 않게 `leaveMenu()`와 `setPaused(false)`에서 `keyboard.clearPresses()`. 이것은 `KeyboardInput`의 keydown 리스너가 Menu 것보다 먼저 등록돼 있어야 한다(App.ts — 키 기록 → 메뉴 처리 → `leaveMenu` → 지움 순서). 그 순서를 주석으로 남기고, 가능하면 브라우저 시험으로 「메뉴 Enter로 출발한 첫 프레임에 `wasPressed('confirm')`이 거짓」을 지킨다.
11. 레이스로 돌아가면(`kind === 'race'`) `hud.setSolo(false)`, `ghost.hide()`, `hud.setGhostTag(null)`, `this.hint.setRetryKey(undefined)`.
12. `raceSnapshot()`: 기록 도전이면 `{ kind: 'challenge', targetMs: opponent?.lapMs, gapMs }`를 더 싣는다(일시정지 한 줄용, `RaceInfo` 확장).

**Step 4:** `npm run typecheck && npm test && npm run test:browser` 통과. dev 서버에서 `/?mode=challenge&autopilot=1&timescale=4&tod=day&weather=clear` 두 판을 직접 확인(Task 16의 URL 파라미터가 먼저 필요하면 Task 16을 먼저 한다).

**Step 5: 커밋** — `feat: 게임에 기록 도전 종류 추가`

---

## C. 메뉴·주소

### Task 15: 메뉴 — 메인 항목·기록 도전 설정·일시정지·결과·기록 화면

**Files:**
- Modify: `src/ui/menu/types.ts`(`MenuScreen`에 `'challenge'`, `MenuHandlers`에 `startChallenge()`·`raceKind()`·`ghosts`, `RaceInfo` 확장, `MenuContext`에 `startChallenge()`·`toChallengeSetup()`), `src/ui/menu/Menu.ts`(`SCREENS`, `PARENT.challenge = 'main'`, ctx 구현), `src/app/App.ts`(`GhostStore` 만들기 — `browserStorage()`, 저장 못 하면 `persistent` 반영; `beginChallenge()`; `onChallengeFinished` → `menu.show('results')`; `onIntroSeen` → `save.update(d => d.seen.challengeIntro = true)`)
- Modify: `src/ui/menu/screens/main.ts`(두 번째 항목), `setup.ts`(`createSetup(tracks, variant: 'race' | 'challenge')`), `pause.ts`/`pauseModel.ts`, `results.ts`, `records.ts`/`recordsModel.ts`, 해당 CSS
- Create: `src/ui/menu/screens/challengeModel.ts` + Test `challengeModel.test.ts`
- Test: 각 화면의 기존 `*.browser.test.ts`에 사례 추가

**Step 1: 순수 뷰모델 시험 먼저**(`challengeModel.test.ts`)

`challengeTarget(slot, sel, cars)` → `{ goal: string; notes: string[] }`:
- 칸이 없으면 `{ goal: '아직 기록 없음 — 이번 주행이 첫 기록이 됩니다', notes: [] }`
- 있으면 `goal: '목표 1:32.410'`, notes 순서: 차가 다르면 `'포르쉐 911 GT3 RS로 세운 기록'`(브랜드 한글 이름은 `cars.ts`의 표시 이름을 따른다), 보조가 다르면 `'주행 보조 끔으로 세운 기록'`(단계 이름은 설정 화면 표 `assistLevels`의 이름을 쓴다), `sim !== SIM_VERSION`이면 `'업데이트 전 기록'`.
- `surfaceLine(weather)`: `'마른 노면 기록'` 등, 안개면 `['마른 노면 기록', '안개는 맑은 날과 같은 기록으로 겨룹니다']`.
- `challengeCells(store, trackId)`(기록 화면): 노면 세 칸 `{ k: '마른 노면', v: '1:32.410' | '--:--.---', car?: '포르쉐 911 GT3 RS' }`.

**Step 2:** FAIL → 구현 → PASS → 커밋 `feat(메뉴): 기록 도전 뷰모델 추가`

**Step 3: 화면**(각각 브라우저 시험 사례를 먼저 쓰고 고친다)

- **main**: 두 번째 항목 `{ label: '기록 도전', hint: '내 최고 기록과 한 바퀴 대결', onSelect: () => ctx.go('challenge') }`. 목록이 다섯이 되면 `pause.css`의 자리 맞춤(「메인 항목 넷」)을 다시 계산한다 — 일시정지 목록도 기록 도전에서는 넷이므로 두 경우 모두 스크린샷으로 본다.
- **challenge 설정**(`createSetup(tracks, 'challenge')`): 제목 「기록 도전」. 랩·상대 줄 없음. 날씨 효과 줄 대신 `surfaceLine` + 시간대 줄 옆 「시간대는 기록에 영향 없음」. 목표 줄(`challengeTarget`) + 한 줄 「멈춘 채 출발하는 한 바퀴라 레이스 최고 랩과 따로 셉니다」. `!ghosts.persistent`면 경고 「이 브라우저에서는 기록을 저장할 수 없어 창을 닫으면 사라집니다」, `ghosts.dropped`면 한 번 「저장된 기록을 읽지 못해 비웠습니다」(보인 뒤 `dropped = false`). 출발 버튼 → `ctx.startChallenge()`(품질 안내 경로는 `startRace`와 같게). 차 바꾸기 → 차고(돌아오면 이 화면 — 이력).
- **pause**: 기록 도전이면 목록 「계속하기 · 다시 시작 · 트랙·차 바꾸기 · 메뉴로」, 확인 단계 없음. Backspace(반복 무시) → `ctx.restart()`, 뒤로(계속하기)는 Esc만. 안내 줄 `⌫ 다시 시작`(키캡 `retryKeyLabel()`). 한 줄: 「목표 1:32.410 · 지금 −0.42」(목표 없으면 「첫 기록」).
- **results**: 기록 도전이면 안내 줄 `[⌫] 다시 시작 · [M] 트랙·차 바꾸기`, Backspace → `ctx.restart()`, M → `ctx.toChallengeSetup()`(= `on.backToMenu(); show('challenge')`). Enter·Esc·R은 아무 일도 안 한다.
- **records**: 트랙 칸마다 「기록 도전」 줄(`challengeCells`). 그 줄에서 Enter → `d.last.trackId` 정하고 `go('challenge')`.

**Step 4:** `npm test && npm run test:browser` PASS.

**Step 5: 커밋** — 화면별로 나눠 커밋(`feat(메뉴): 기록 도전 설정 화면 추가` 등).

---

### Task 16: 주소 `mode=challenge`

**Files:** Modify `src/app/launchParams.ts`(+ test), `src/app/App.ts`(`skipsMenu` 목록에 `mode`), `CLAUDE.md` URL 표

- `LaunchParams.mode: 'race' | 'challenge'`(기본 race, 모르는 값은 race). `skipsMenu`면 `mode === 'challenge'`일 때 `beginChallenge()`.
- 시험: `parseLaunchParams('?mode=challenge').mode === 'challenge'`, `'?mode=x'` → race, `skipsMenu`가 `mode`만 있어도 참.
- 커밋 — `feat: 주소로 기록 도전 바로 시작`

---

## D. 마무리

### Task 17: E2E

**Files:** Create `e2e/challenge.spec.ts`

`/?mode=challenge&autopilot=1&timescale=8&quality=low&perfcheck=0&tod=day&weather=clear`(새 컨텍스트 = 빈 저장소):
1. 첫 판: 타워에 「기록 도전」·「첫 기록」 → 결과 판 「첫 기록」, 안내 줄 「다시 시작」·「트랙·차 바꾸기」.
2. Backspace → 안내 카드(「반투명한 차 = 내 최고 기록의 주행」) → Enter → 카운트다운 → 출발 뒤 차이 칸이 숫자(`/[−+±]\d\.\d\d/`), 이름표 「최고 기록」이 보이거나 화면 밖이라 숨음(둘 중 하나 — 자동 주행이 같은 길이라 겹쳐 15m 안일 수 있다. 이름표는 단위 시험이 본다).
3. 주행 중 Backspace → 신호등부터 다시(카운트다운 짧음: 3초 안에 출발).
4. 결과 판에서 M → 기록 도전 설정 화면, 목표 줄 「목표 」로 시작.
5. `localStorage['apex-overdrive:ghosts']`에 `coast:dry` 칸.
6. **Game 단계의 「차 상태는 SoloRun.tick만 바꾼다」 지키기**: 시험 전용 스위치(예: 주소 `keepinputs=1`, 개발·시험 빌드에서만 — 배포 빌드에서는 무시)로 자동 주행 판도 조작 기록을 남기게 한다(지금은 `keepInputs: !autopilot`). `?mode=challenge&autopilot=1&timescale=8&keepinputs=1` 한 바퀴를 돌린 뒤(browser-slow 또는 E2E) 저장된 칸의 `inputs`를 `decodeInputs`로 풀어 같은 차·트랙·조건·시작 자리(`startS`·`lateral`)의 새 `SoloRun`으로 `replayLog`하고, 그 `lapMs`가 저장된 `lapMs`와 같은지 본다. Game 루프가 기록 도전에서 차를 직접 건드리면(부스트 보상·복귀·프레임 단위 드리프트 등) 여기서 어긋난다.

`@smoke` 태그는 1번만(WebKit에서도). 커밋 — `test(e2e): 기록 도전 흐름 시험`

### Task 18: 화면 확인(사용자에게 먼저)과 UX QA

1. dev 서버(`npx vite --config vite.agent.config.ts`)에서 스크린샷: 메인 목록 다섯 칸, 기록 도전 설정(기록 없음·있음·다른 차), 안내 카드, 주행 중(반투명한 차: 낮·노을·밤·안개 / 이름표 / 타워 앞섬·뒤짐), 결과 판(첫 기록·NEW BEST·아까움), 일시정지, 기록 화면. `scripts/perf/shots.mjs` 방식이나 Playwright로 찍는다.
2. **사용자에게 스크린샷을 먼저 보이고**(반투명한 차의 색·불투명도는 사용자 확인 후 확정) 고칠 점을 받는다.
3. UX QA 에이전트(설계 문서·스크린샷·UI 규칙 문서를 주고 처음 하는 사람 관점 지적)를 한 번 돌려 반영.

### Task 19: 문서·전체 시험·합치기 준비

- `docs/STATUS.md`: 마일스톤 M8 「타임 트라이얼(고스트)」 → 기록 도전 완료, 사용자 결정 표에 온라인 로드맵(무료·광고 없음·브랜드 유지·1-a/1-b/2/3)과 「기록 도전」 이름·키 결정.
- `CLAUDE.md`: URL 표 `mode`, 조작키(기록 도전 ⌫ 다시 시작 — 맥 `delete`, 결과 판 M), 구조(`soloRun`·`ghost*`·`challengeSession`·`ghostStore`·`ghostCar`), 함정(기록 도전 R은 다음 틱에 복귀 — 조작 기록과 맞춤, 물리 바꾸면 `SIM_VERSION`).
- 설계 문서 맨 위 「현재 상태」 갱신.
- `npm run typecheck && npm test && npm run test:browser && npm run test:slow && npm run test:e2e` 모두 통과(출력 확인). `verification-before-completion`.
- 커밋 — `docs: 기록 도전 상태 기록`. 메인 체크아웃 합치기·배포는 사용자 승인 후.
