import { SaveStore, browserStorage, type SaveData } from '../save/store';
import { Menu } from '../ui/menu/Menu';
import { Game } from './Game';
import type { LaunchParams } from './launchParams';
import { watchPage } from './pageGuard';
import { linkSettings } from './settingsLink';

/** URL에 레이스 옵션이 있으면(시험·개발) 메뉴를 건너뛰고 바로 달린다. */
export function skipsMenu(params: LaunchParams, search: string): boolean {
  if (params.autostart || params.autopilot) return true;
  const q = new URLSearchParams(search);
  return ['car', 'paint', 'tod', 'weather', 'laps', 'ai', 'track', 'timescale', 'devmodel'].some((k) => q.has(k));
}

/**
 * 이번 실행의 장면 설정: 메뉴로 시작하면 마지막으로 고른 차·차 색·트랙·시간대·날씨로 배경을 띄우고(바로 달리면 주소 그대로),
 * 그래픽 품질은 주소(quality)가 없으면 설정 메뉴에서 저장한 값.
 */
export function launchFor(params: LaunchParams, direct: boolean, save: SaveData): LaunchParams {
  const last = save.last;
  const base: LaunchParams = direct
    ? params
    : { ...params, car: last.carId, paint: last.paint, track: last.trackId, timeOfDay: last.timeOfDay, weather: last.weather, laps: last.laps, opponents: last.opponents };
  return { ...base, quality: params.quality ?? save.settings.quality };
}

/**
 * 앱: 저장소 → 게임(3D) → 메뉴. 메뉴에서 고른 설정으로 레이스를 시작하고, 완주하면 기록을 저장한다.
 */
export class App {
  readonly game: Game;
  readonly menu: Menu;
  readonly save: SaveStore;

  constructor(canvas: HTMLCanvasElement, uiRoot: HTMLElement, params: LaunchParams, search: string) {
    this.save = new SaveStore(browserStorage());
    const direct = skipsMenu(params, search);
    this.game = new Game(canvas, uiRoot, launchFor(params, direct, this.save.data));
    // 설정의 소리 크기·주행 보조: 지금 값을 적용하고, 설정 화면에서 바꾸면 그 즉시 따라간다.
    linkSettings(this.save, this.game);
    this.menu = new Menu(uiRoot, this.save, {
      preview: (carId, paint) => this.game.previewCar(carId, paint),
      start: () => {
        const l = this.save.data.last;
        this.game.beginRace({ carId: l.carId, paint: l.paint, trackId: l.trackId, timeOfDay: l.timeOfDay, weather: l.weather, laps: l.laps, opponents: l.opponents });
      },
      restart: () => this.game.restartRace(),
      backToMenu: () => this.game.showMenu(),
      resume: () => this.game.setPaused(false),
      canPause: () => this.game.racing,
      pause: () => this.game.setPaused(true),
      stage: (screen) => this.game.setMenuStage(screen),
      previewConditions: (timeOfDay, weather) => this.game.previewConditions(timeOfDay, weather),
      previewTrack: (id) => this.game.previewTrack(id),
      raceInfo: () => this.game.raceSnapshot(),
    });
    this.game.onRaceFinished = (r) => {
      if (r.bestLapMs !== undefined) this.save.recordLap(r.trackId, r.bestLapMs, { carId: r.carId, timeOfDay: r.timeOfDay, weather: r.weather });
      this.save.recordRace({ position: r.position, distanceM: r.distanceM });
      this.menu.show('results');
    };
    if (!direct) {
      // 첫 화면: 차·하늘이 자리 잡을 때까지 장면을 가렸다가 서서히 밝힌다(바뀌는 장면을 보이지 않는다).
      this.game.revealFirst();
      this.game.showMenu();
      this.menu.show('title');
    }
    // 탭을 떠나거나 창이 포커스를 잃으면 자동 일시정지, 달리는 중에 페이지를 떠나려 하면 확인(자동 주행·배속 시험은 제외).
    const automated = params.autopilot || params.timeScale > 1;
    watchPage(document, window, {
      state: () => ({ racing: this.game.racing, underway: this.game.underway, menuOpen: this.menu.visible, automated }),
      pause: () => {
        this.game.setPaused(true);
        this.menu.show('pause');
      },
    });
  }

  start(): void {
    this.game.start();
  }
}
