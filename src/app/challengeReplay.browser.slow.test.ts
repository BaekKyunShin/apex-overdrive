import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { fromBase64 } from '../core/base64';
import { CARS } from '../data/cars';
import { resolveConditions } from '../data/conditions';
import { trackById } from '../data/tracks';
import { GHOST_KEY } from '../save/ghostStore';
import { decodeInputs, decodeMarks } from '../sim/race/ghostCodec';
import { SoloRun } from '../sim/race/soloRun';
import { replayLog } from '../sim/race/soloReplay';
import { buildTrack } from '../sim/track/track';
import { assistsFor } from '../sim/vehicle/assistLevels';
import { calibrate } from '../sim/vehicle/calibrate';
import { Vehicle } from '../sim/vehicle/vehicle';
import { App } from './App';
import { parseLaunchParams } from './launchParams';

const SAVE_KEY = 'apex-overdrive:save';
const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

/**
 * 「기록 도전 중 차 상태는 SoloRun.tick만 바꾼다」(soloRun.ts)를 실제 Game 루프로 지킨다.
 * 주소로 기록 도전을 연 앱(자동 주행·8배속)이 한 바퀴를 돌면 저장소에 남은 조작 기록을 풀어, 기록에 적힌 것만으로
 * (차·트랙·날씨·시작 자리·보조) 새 SoloRun을 다시 달린다. Game이 기록 도전에서 차를 직접 건드리면(부스트 보상·복귀·
 * 프레임 단위 드리프트 등) 랩 시각이 어긋난다. 자동 주행은 스스로 복귀하지 않으므로 주행 중 R(트랙 복귀)을 한 번 누른다 —
 * Game이 복귀를 SoloRun에 맡기지 않고 직접 하면 조작 기록에 복귀가 남지 않거나 다시 달린 랩이 어긋난다.
 *
 * 자동 주행 판은 원래 조작을 남기지 않는다: 시험 스위치 keepinputs=1(개발·시험 빌드에서만 — 배포 빌드는 무시,
 * keepsChallengeInputs)로 남긴다. 그래서 배포 빌드를 띄우는 E2E가 아니라 여기(게임 전체를 짓는 browser-slow)에서 본다.
 */
describe('기록 도전 — 저장된 조작 기록만으로 같은 랩 시각이 다시 나온다', () => {
  beforeAll(async () => {
    await page.viewport(320, 180);
    localStorage.removeItem(GHOST_KEY);
    localStorage.removeItem(SAVE_KEY);
  });

  afterAll(() => {
    localStorage.removeItem(GHOST_KEY);
    localStorage.removeItem(SAVE_KEY);
  });

  it('자동 주행 한 바퀴(Game 루프, 주행 중 R 한 번) → 조작 기록으로 새 SoloRun을 돌리면 랩 시각·틱 수·10m 표지가 같다', { timeout: 300_000 }, async () => {
    const canvas = document.createElement('canvas');
    const ui = document.createElement('div');
    document.body.append(canvas, ui);
    // 차는 직접 만든 모델로(개발 모델 경로는 워크트리에 없어 바로 실패한다 — 물리는 같다).
    const search = '?mode=challenge&autopilot=1&timescale=8&keepinputs=1&quality=low&devmodel=1&perfcheck=0&tod=day&weather=clear';
    const app = new App(canvas, ui, parseLaunchParams(search), search);
    expect(app.menu.visible).toBe(false);
    expect(app.game.raceKind).toBe('challenge');

    // 그리기 고리(start)를 돌리지 않고 프레임을 직접 넘긴다: 한 프레임 0.1초 × 8배속 = 0.8초(틱 96개).
    // 결승 결과 내기는 다음 작업(setTimeout 0)이라 프레임마다 한 번 양보한다.
    const g = app.game as unknown as { frame(time: number): void };
    const best = () => app.ghosts.slot('coast', 'dry')?.best;
    const key = (type: 'keydown' | 'keyup'): boolean => window.dispatchEvent(new KeyboardEvent(type, { code: 'KeyR', key: 'r' }));
    let recoverPressed = false;
    let time = performance.now();
    for (let k = 0; k < 600 && !best(); k++) {
      // 출발하고 한참 달린 뒤(프레임 30 ≈ 출발 뒤 약 20초) 주행 프레임에서 R(트랙 복귀)을 한 번: 그 프레임이 눌림을 읽는다.
      const press = !recoverPressed && k > 30 && document.documentElement.dataset.phase === 'race';
      if (press) key('keydown');
      time += 100;
      g.frame(time);
      if (press) {
        key('keyup');
        recoverPressed = true;
      }
      await wait(0);
    }
    expect(recoverPressed, '주행 중에 R을 눌렀다').toBe(true);
    const e = best();
    expect(e, '한 바퀴를 다 돌고 기록을 냈다').toBeDefined();
    if (!e) return;
    expect(e.inputs, '시험 스위치로 자동 주행 판도 조작을 남겼다').not.toBe('');
    expect(e.lapMs).toBeGreaterThan(30_000);

    // 기록에 적힌 것만으로 다시 달린다(온라인 기록판 1-b의 검증과 같은 재료).
    const log = decodeInputs(fromBase64(e.inputs));
    // R은 SoloRun이 다음 틱 시작에 한 복귀로 조작 기록에 남는다(Game이 차를 직접 옮기면 여기 없다).
    expect(log.recovers, '트랙 복귀가 조작 기록에 한 번').toHaveLength(1);
    const def = trackById(e.trackId)!;
    const track = buildTrack(def.layout);
    const vehicle = new Vehicle(calibrate(CARS.find((c) => c.id === e.carId)!));
    vehicle.placeAt(track, e.startS, e.lateral);
    const run = replayLog(
      new SoloRun(vehicle, { track, startS: def.startS, gripScale: resolveConditions(e.timeOfDay, e.weather).grip, assists: assistsFor(e.assists) }),
      log,
    );
    expect(run.lapMs).toBe(e.lapMs);
    expect(run.ticks).toBe(log.ticks);
    // 10m 표지(저장은 Float32)도 같다 — 랩 시각만 우연히 맞는 일이 없게.
    expect(decodeMarks(fromBase64(e.marks))).toEqual(run.marks.map((m) => Math.fround(m)));
  });
});
