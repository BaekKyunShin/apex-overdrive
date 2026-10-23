import './hud.css';
import { Banner } from './Banner';
import { h } from './dom';
import { LapPanel } from './LapPanel';
import { Minimap } from './Minimap';
import { PositionBadge } from './PositionBadge';
import { SpeedCluster } from './SpeedCluster';
import type { HudState, MinimapMarker, MinimapTrack, NotifyKind } from './types';

export type { HudState, MinimapMarker, MinimapTrack, NotifyKind } from './types';

/** 레이스 HUD. 부모(위치 지정된 요소)를 가득 채우고 마우스 입력은 통과시킨다. */
export class Hud {
  private readonly root: HTMLDivElement;
  private readonly lap: LapPanel;
  private readonly position: PositionBadge;
  private readonly minimap: Minimap;
  private readonly cluster: SpeedCluster;
  private readonly banner: Banner;

  constructor(parent: HTMLElement) {
    this.root = h('div', 'hud', parent);
    this.lap = new LapPanel(this.root);
    this.position = new PositionBadge(this.root);
    this.minimap = new Minimap(this.root);
    this.cluster = new SpeedCluster(this.root);
    this.banner = new Banner(this.root);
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
    this.root.remove();
  }
}
