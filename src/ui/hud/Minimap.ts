import { AttrSlot, HiddenSlot, h, n1, svg } from './dom';
import {
  fitMap,
  mapPoint,
  mapRotationDeg,
  markerRotationDeg,
  projectToMap,
  simplifyLoop,
  startLine,
  type MapFit,
  type Point2,
} from './mapProjection';
import type { MinimapMarker, MinimapTrack } from './types';

/** 트랙이 들어갈 반지름(viewBox 반지름 100에서 선 두께·표식 여유를 뺀 값). */
const FIT_R = 84;
const MAX_POINTS = 300;
const START_HALF = 7;

interface MarkerEl {
  transform: AttrSlot;
  hidden: HiddenSlot;
}

/** 왼쪽 아래 미니맵. 트랙 전체를 원 안에 맞추고 플레이어 진행 방향이 위가 되도록 돌린다. */
export class Minimap {
  private readonly rot: AttrSlot;
  private readonly outline: SVGPathElement;
  private readonly road: SVGPathElement;
  private readonly startBase: SVGPathElement;
  private readonly start: SVGPathElement;
  private readonly rivalLayer: SVGGElement;
  private readonly ghostLayer: SVGGElement;
  private readonly playerLayer: SVGGElement;
  private readonly rivals: MarkerEl[] = [];
  private readonly ghosts: MarkerEl[] = [];
  private readonly players: MarkerEl[] = [];
  private readonly p: Point2 = { x: 0, y: 0 };
  private fit: MapFit | null = null;
  private yaw = 0;

  constructor(parent: HTMLElement) {
    const root = h('div', 'hud-map hud-panel hud-frost', parent);
    const s = svg('svg', { class: 'hud-map__svg', viewBox: '-100 -100 200 200' }, root);
    svg('path', { class: 'hud-map__notch', d: 'M0 -99L-4.5 -91.5H4.5Z' }, s);
    const rot = svg('g', { class: 'hud-map__rot', transform: 'rotate(0)' }, s);
    this.rot = new AttrSlot(rot, 'transform');
    this.outline = svg('path', { class: 'hud-map__outline', d: '' }, rot);
    this.road = svg('path', { class: 'hud-map__track', d: '' }, rot);
    this.startBase = svg('path', { class: 'hud-map__start-base', d: '' }, rot);
    this.start = svg('path', { class: 'hud-map__start', d: '' }, rot);
    this.rivalLayer = svg('g', { class: 'hud-map__rivals' }, s);
    // 반투명한 차 고리는 플레이어 화살 아래 층(나란히 달리면 화살이 고리 안에 든다).
    this.ghostLayer = svg('g', { class: 'hud-map__ghosts' }, s);
    this.playerLayer = svg('g', { class: 'hud-map__players' }, s);
  }

  /** 중심선을 단순화해 한 번만 그린다(회전은 그룹 transform으로). */
  setTrack(track: MinimapTrack, startIndex: number): void {
    const simple = simplifyLoop(track.xs, track.zs, MAX_POINTS);
    const fit = fitMap(simple.xs, simple.zs, FIT_R);
    this.fit = fit;
    const p = this.p;
    let d = '';
    for (let i = 0; i < simple.xs.length; i++) {
      mapPoint(simple.xs[i]!, simple.zs[i]!, fit, p);
      d += `${i === 0 ? 'M' : 'L'}${n1(p.x)} ${n1(p.y)}`;
    }
    d += 'Z';
    this.outline.setAttribute('d', d);
    this.road.setAttribute('d', d);
    // 지도 좌표는 x·z를 모두 뒤집으므로 진행 방향은 (-tx, -tz), 그 수직은 (tz, -tx).
    const sl = startLine(track.xs, track.zs, startIndex);
    mapPoint(sl.x, sl.z, fit, p);
    const ox = sl.tz * START_HALF;
    const oy = -sl.tx * START_HALF;
    const line = `M${n1(p.x - ox)} ${n1(p.y - oy)}L${n1(p.x + ox)} ${n1(p.y + oy)}`;
    this.startBase.setAttribute('d', line);
    this.start.setAttribute('d', line);
  }

  update(markers: readonly MinimapMarker[]): void {
    const fit = this.fit;
    if (!fit) return;
    for (const m of markers) {
      if (m.kind === 'player') {
        this.yaw = m.yaw;
        break;
      }
    }
    this.rot.set(`rotate(${n1(mapRotationDeg(this.yaw))})`);
    let rivals = 0;
    let ghosts = 0;
    let players = 0;
    for (const m of markers) {
      const el =
        m.kind === 'player'
          ? this.marker(this.players, players++, 'player')
          : m.kind === 'ghost'
            ? this.marker(this.ghosts, ghosts++, 'ghost')
            : this.marker(this.rivals, rivals++, 'rival');
      projectToMap(m.x, m.z, fit, this.yaw, this.p);
      el.transform.set(`translate(${n1(this.p.x)} ${n1(this.p.y)}) rotate(${n1(markerRotationDeg(m.yaw, this.yaw))})`);
      el.hidden.set(false);
    }
    for (let i = rivals; i < this.rivals.length; i++) this.rivals[i]!.hidden.set(true);
    for (let i = ghosts; i < this.ghosts.length; i++) this.ghosts[i]!.hidden.set(true);
    for (let i = players; i < this.players.length; i++) this.players[i]!.hidden.set(true);
  }

  /** 표식은 처음 필요할 때 만들어 풀에 두고 재사용한다. */
  private marker(pool: MarkerEl[], i: number, kind: MinimapMarker['kind']): MarkerEl {
    const existing = pool[i];
    if (existing) return existing;
    const layer = kind === 'player' ? this.playerLayer : kind === 'ghost' ? this.ghostLayer : this.rivalLayer;
    const g = svg('g', { class: `hud-map__marker is-${kind}` }, layer);
    if (kind === 'player') svg('path', { d: 'M0 -11L8 8L0 3.8L-8 8Z' }, g);
    else if (kind === 'ghost') {
      // 고리: 먹색 판(테 + 지도 바탕색으로 채운 속 — 흰 트랙 선이 고리 속으로 비치지 않게) 위에 흰 고리.
      svg('circle', { class: 'hud-map__ghost-edge', r: 6 }, g);
      svg('circle', { class: 'hud-map__ghost-ring', r: 6 }, g);
    } else svg('circle', { r: 4.4 }, g);
    const el = { transform: new AttrSlot(g, 'transform'), hidden: new HiddenSlot(g) };
    pool.push(el);
    return el;
  }
}
