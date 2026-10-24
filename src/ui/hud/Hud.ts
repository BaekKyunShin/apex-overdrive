import './hud.css';
import { Banner } from './Banner';
import { h } from './dom';
import { DriftMeter } from './DriftMeter';
import { LapPanel } from './LapPanel';
import { Minimap } from './Minimap';
import { PositionBadge } from './PositionBadge';
import { Results, type ResultInfo, type ResultRow } from './Results';
import { StartLights } from './StartLights';
import { Standings, type SectorColor, type StandingRow } from './Standings';
import { SpeedCluster } from './SpeedCluster';
import type { DriftHudEvent, HudState, MinimapMarker, MinimapTrack, NotifyKind } from './types';

export type { DriftHudEvent, DriftHudState, HudState, MinimapMarker, MinimapTrack, NotifyKind } from './types';
export type { ResultInfo, ResultRow } from './Results';
export type { SectorColor, StandingRow } from './Standings';

/** 레이스 HUD. 부모(위치 지정된 요소)를 가득 채우고 마우스 입력은 통과시킨다. */
export class Hud {
  private readonly root: HTMLDivElement;
  private readonly lap: LapPanel;
  private readonly position: PositionBadge;
  private readonly minimap: Minimap;
  private readonly cluster: SpeedCluster;
  private readonly banner: Banner;
  private readonly driftMeter: DriftMeter;
  private readonly lights: StartLights;
  private readonly results: Results;
  private readonly standings: Standings;

  constructor(parent: HTMLElement) {
    this.root = h('div', 'hud', parent);
    this.lap = new LapPanel(this.root);
    this.position = new PositionBadge(this.root);
    this.minimap = new Minimap(this.root);
    this.cluster = new SpeedCluster(this.root);
    this.banner = new Banner(this.root);
    this.driftMeter = new DriftMeter(this.root, { target: () => this.cluster.nitroRect(), arrive: () => this.cluster.pulseNitro() });
    this.lights = new StartLights(this.root);
    this.results = new Results(this.root);
    this.standings = new Standings(this.root);
  }

  /** 순위표와 이번 랩 섹터 색. */
  setStandings(rows: readonly StandingRow[], sectors: readonly SectorColor[]): void {
    this.standings.update(rows, sectors);
  }

  /** 출발 신호등: 켜진 등 수, 카운트다운 중인지, 3D 갠트리 신호등이 화면에 잘 보이는지(그러면 HUD 쪽은 숨김). */
  setStart(lightsOn: number, counting: boolean, dt: number, gantryInView = false): void {
    this.lights.update(lightsOn, counting, dt, gantryInView);
  }

  /** 새 레이스: 남은 GO 글자 등을 지운다. */
  resetStart(): void {
    this.lights.reset();
  }

  showResults(rows: readonly ResultRow[], title: string, info?: ResultInfo): void {
    this.results.show(rows, title, info);
  }

  /** 연출 중(결승 슬로모션·결과표): 주행 HUD를 걷고 결과표만 남긴다. */
  setCinema(on: boolean): void {
    this.root.classList.toggle('is-cinema', on);
  }

  hideResults(): void {
    this.results.hide();
  }

  /** 트랙 중심선을 미니맵에 한 번 그린다. startIndex = 출발선 점 번호. */
  setTrack(track: MinimapTrack, startIndex: number): void {
    this.minimap.setTrack(track, startIndex);
  }

  /** 매 프레임 호출. 바뀐 값만 DOM에 쓴다. */
  update(state: HudState, markers: readonly MinimapMarker[], dt: number): void {
    this.lap.update(state);
    this.position.update(state);
    this.cluster.update(state, dt);
    this.minimap.update(markers);
    this.driftMeter.update(state.drift, state.driftAngleDeg, dt);
  }

  /** 드리프트가 끝난 순간: 확정이면 +점수가 니트로 게이지로 날아가고, 실패면 빨간 DRIFT FAILED. */
  driftEvent(e: DriftHudEvent): void {
    this.driftMeter.event(e);
  }

  /** 가운데 알림 띠(약 1.8초 뒤 사라짐). record = 금색, warning = 깜박이는 빨강. */
  notify(text: string, kind: NotifyKind = 'info'): void {
    this.banner.show(text, kind);
  }

  setVisible(v: boolean): void {
    this.root.classList.toggle('is-hidden', !v);
  }

  dispose(): void {
    this.banner.dispose();
    this.driftMeter.dispose();
    this.root.remove();
  }
}
