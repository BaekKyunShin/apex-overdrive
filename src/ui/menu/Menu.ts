import './menu.css';
import { CARS } from '../../data/cars';
import { TRACKS } from '../../data/tracks';
import type { TimeOfDay, Weather } from '../../data/conditions';
import { statBars } from '../../sim/vehicle/calibrate';
import type { CarSpec } from '../../sim/vehicle/types';
import type { SaveStore } from '../../save/store';
import { PAUSE_HINTS, keycaps } from '../hud/ControlsHint';
import { formatLapTime } from '../hud/format';

/** 차 색(첫 칸 = 모델 원래 색). */
export const PAINTS: { name: string; color?: number }[] = [
  { name: '기본 색' },
  { name: 'Guards Red', color: 0xb5121b },
  { name: 'Shark Blue', color: 0x2366c4 },
  { name: 'Racing Yellow', color: 0xf2c000 },
  { name: 'Python Green', color: 0x4f9a43 },
  { name: 'Lava Orange', color: 0xe2531c },
  { name: 'Carrara White', color: 0xeeeeea },
  { name: 'GT Silver', color: 0x9ea3a8 },
  { name: 'Jet Black', color: 0x0d0e10 },
];

const TIME_LABEL: Record<TimeOfDay, string> = { day: '낮', sunset: '노을', night: '밤' };
const WEATHER_LABEL: Record<Weather, string> = { clear: '맑음', rain: '비', fog: '안개', snow: '눈' };
const CLASS_LABEL: Record<string, string> = { B: 'B 클래스', A: 'A 클래스', S: 'S 클래스' };

export interface MenuHandlers {
  /** 차고에서 차·색을 고를 때(배경의 차를 바꿔 보여 준다). */
  preview(carId: string, paint?: number): void;
  /** 출발. */
  start(): void;
  /** 다시 하기(결과·일시정지). */
  restart(): void;
  /** 메뉴로 돌아왔을 때(게임을 메뉴 배경 상태로). */
  backToMenu(): void;
  /** 일시정지 해제. */
  resume(): void;
  /** Esc로 멈출 수 있는 상태인지(레이스 중). */
  canPause(): boolean;
  pause(): void;
  /** 화면이 바뀔 때: 배경 카메라 구도를 그 화면에 맞춘다. */
  stage(screen: MenuScreen): void;
  /** 레이스 설정에서 시간대·날씨를 고를 때: 배경 장면에 바로 적용한다. */
  previewConditions(timeOfDay: TimeOfDay, weather: Weather): void;
}

export type MenuScreen = 'title' | 'main' | 'garage' | 'setup' | 'records' | 'settings' | 'pause' | 'results';
type Screen = MenuScreen;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, parent?: HTMLElement, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  e.className = cls;
  if (text !== undefined) e.textContent = text;
  parent?.appendChild(e);
  return e;
}

function button(parent: HTMLElement, label: string, onClick: () => void, cls = ''): HTMLButtonElement {
  const b = el('button', `mn-btn ${cls}`.trim(), parent, label);
  b.type = 'button';
  b.addEventListener('click', onClick);
  return b;
}

/**
 * 메뉴(타이틀 → 메인 → 차고 → 레이스 설정 → 출발), 기록·설정, 일시정지, 결과 뒤 버튼.
 * 3D 장면은 뒤에서 계속 그려지고(차 주위를 도는 카메라), 메뉴는 그 위에 겹친 DOM이다.
 */
export class Menu {
  private readonly root: HTMLDivElement;
  private readonly save: SaveStore;
  private readonly on: MenuHandlers;
  private screen: Screen = 'title';
  private carIndex: number;
  private paintIndex = 0;

  constructor(parent: HTMLElement, save: SaveStore, handlers: MenuHandlers) {
    this.root = el('div', 'mn', parent);
    // 필요할 때 show()로 띄운다. 주소로 바로 레이스를 열면 끝까지 숨어 있어야 장면을 덮지 않는다.
    this.root.hidden = true;
    this.save = save;
    this.on = handlers;
    this.carIndex = Math.max(0, CARS.findIndex((c) => c.id === save.data.last.carId));
    const paint = save.data.last.paint;
    this.paintIndex = Math.max(0, PAINTS.findIndex((p) => p.color === paint));
    window.addEventListener('keydown', (e) => this.onKey(e));
  }

  get visible(): boolean {
    return !this.root.hidden;
  }

  get car(): CarSpec {
    return CARS[this.carIndex]!;
  }

  get paint(): number | undefined {
    return PAINTS[this.paintIndex]!.color;
  }

  show(screen: Screen): void {
    this.screen = screen;
    this.root.hidden = false;
    this.root.replaceChildren();
    this.root.dataset.screen = screen;
    this.on.stage(screen);
    switch (screen) {
      case 'title':
        return this.renderTitle();
      case 'main':
        return this.renderMain();
      case 'garage':
        return this.renderGarage();
      case 'setup':
        return this.renderSetup();
      case 'records':
        return this.renderRecords();
      case 'settings':
        return this.renderSettings();
      case 'pause':
        return this.renderPause();
      case 'results':
        return this.renderResultActions();
    }
  }

  hide(): void {
    this.root.hidden = true;
    this.root.replaceChildren();
  }

  private onKey(e: KeyboardEvent): void {
    if (e.code === 'Escape') {
      if (!this.visible) {
        if (this.on.canPause()) {
          this.on.pause();
          this.show('pause');
        }
        return;
      }
      if (this.screen === 'pause') {
        this.hide();
        this.on.resume();
      } else if (this.screen === 'garage' || this.screen === 'setup' || this.screen === 'records' || this.screen === 'settings') this.show('main');
      return;
    }
    if (!this.visible) return;
    if (this.screen === 'title' && (e.code === 'Enter' || e.code === 'Space')) {
      this.show('main');
      return;
    }
    if (this.screen === 'garage' && (e.code === 'ArrowRight' || e.code === 'ArrowLeft')) {
      this.pickCar(this.carIndex + (e.code === 'ArrowRight' ? 1 : -1));
      return;
    }
    if (this.screen === 'garage' && e.code === 'Enter') this.show('setup');
    else if (this.screen === 'setup' && e.code === 'Enter') this.startRace();
    else if (this.screen === 'main' && e.code === 'Enter') this.show('setup');
    else if (this.screen === 'results' && e.code === 'KeyR') this.restart();
    else if (this.screen === 'results' && e.code === 'KeyM') this.toMenu();
  }

  private renderTitle(): void {
    const box = el('div', 'mn-title', this.root);
    el('div', 'mn-title__logo', box, 'APEX');
    el('div', 'mn-title__logo mn-title__logo--b', box, 'OVERDRIVE');
    el('div', 'mn-title__hint', box, 'Enter 또는 클릭으로 시작');
    this.root.addEventListener('click', () => this.screen === 'title' && this.show('main'), { once: true });
  }

  private renderMain(): void {
    const col = el('div', 'mn-col', this.root);
    el('div', 'mn-head', col, 'APEX OVERDRIVE');
    const car = this.car;
    el('div', 'mn-sub', col, `${car.brand} ${car.model} · ${TRACKS.find((t) => t.id === this.save.data.last.trackId)?.name.ko ?? ''}`);
    button(col, '레이스 시작', () => this.show('setup'), 'is-primary');
    button(col, '차고', () => this.show('garage'));
    button(col, '기록', () => this.show('records'));
    button(col, '설정', () => this.show('settings'));
    el('div', 'mn-foot', this.root, 'Enter 레이스 시작 · Esc 뒤로');
  }

  private pickCar(i: number): void {
    this.carIndex = (i + CARS.length) % CARS.length;
    this.save.update((d) => (d.last.carId = this.car.id));
    this.on.preview(this.car.id, this.paint);
    this.show('garage');
  }

  private renderGarage(): void {
    const left = el('div', 'mn-col mn-col--wide', this.root);
    el('div', 'mn-head', left, '차고');
    const list = el('div', 'mn-cars', left);
    for (const cls of ['B', 'A', 'S']) {
      el('div', 'mn-cars__class', list, CLASS_LABEL[cls]);
      CARS.forEach((c, i) => {
        if (c.carClass !== cls) return;
        const b = button(list, `${c.brand} ${c.model}`, () => this.pickCar(i), i === this.carIndex ? 'is-selected' : '');
        b.classList.add('mn-car');
      });
    }
    const right = el('div', 'mn-card', this.root);
    const car = this.car;
    el('div', 'mn-card__brand', right, car.brand);
    el('div', 'mn-card__model', right, car.model);
    el('div', 'mn-card__meta', right, `${CLASS_LABEL[car.carClass]} · ${car.layout} · ${car.drivetrain} · ${car.engine.label} · ${car.engine.powerHp}마력 · ${car.massKg}kg`);
    const bars = statBars(car);
    const rows: [string, number, string][] = [
      ['최고속도', bars.topSpeed, `${car.targets.topSpeedKmh} km/h`],
      ['가속', bars.acceleration, `0→100 ${car.targets.zeroTo100.toFixed(1)}초`],
      ['핸들링', bars.handling, `${car.targets.lateralG.toFixed(2)} g`],
      ['제동', bars.braking, `100→0 ${car.targets.brake100m} m`],
    ];
    for (const [label, v, val] of rows) {
      const row = el('div', 'mn-stat', right);
      el('span', 'mn-stat__k', row, label);
      const bar = el('span', 'mn-stat__bar', row);
      el('span', 'mn-stat__fill', bar).style.width = `${Math.round(v * 100)}%`;
      el('span', 'mn-stat__v', row, val);
    }
    el('div', 'mn-card__k', right, '색상');
    const sw = el('div', 'mn-swatches', right);
    PAINTS.forEach((p, i) => {
      const b = button(sw, '', () => {
        this.paintIndex = i;
        this.save.update((d) => (d.last.paint = p.color));
        this.on.preview(this.car.id, p.color);
        this.show('garage');
      }, i === this.paintIndex ? 'is-selected' : '');
      b.classList.add('mn-swatch');
      b.title = p.name;
      b.style.background = p.color === undefined ? 'linear-gradient(135deg,#888 0%,#888 45%,#e33 55%,#e33 100%)' : `#${p.color.toString(16).padStart(6, '0')}`;
    });
    const go = el('div', 'mn-row', right);
    button(go, '이 차로 출발 설정', () => this.show('setup'), 'is-primary');
    button(go, '뒤로', () => this.show('main'));
    el('div', 'mn-foot', this.root, '← → 차 바꾸기 · Enter 선택 · Esc 뒤로');
  }

  private renderSetup(): void {
    const col = el('div', 'mn-col mn-col--wide', this.root);
    el('div', 'mn-head', col, '레이스 설정');
    const last = this.save.data.last;
    const choice = <T extends string | number>(label: string, values: readonly T[], current: T, name: (v: T) => string, set: (v: T) => void) => {
      const row = el('div', 'mn-choice', col);
      el('span', 'mn-choice__k', row, label);
      const opts = el('div', 'mn-choice__opts', row);
      for (const v of values) {
        button(opts, name(v), () => {
          set(v);
          this.show('setup');
        }, v === current ? 'is-selected' : '');
      }
    };
    choice('트랙', TRACKS.filter((t) => t.id === 'city').map((t) => t.id), last.trackId, (id) => TRACKS.find((t) => t.id === id)?.name.ko ?? id, (v) => this.save.update((d) => (d.last.trackId = v)));
    choice('시간대', ['day', 'sunset', 'night'] as const, last.timeOfDay, (v) => TIME_LABEL[v], (v) => this.save.update((d) => (d.last.timeOfDay = v)));
    choice('날씨', ['clear', 'rain', 'fog', 'snow'] as const, last.weather, (v) => WEATHER_LABEL[v], (v) => this.save.update((d) => (d.last.weather = v)));
    choice('랩 수', [1, 2, 3, 5] as const, last.laps as 1, (v) => `${v}랩`, (v) => this.save.update((d) => (d.last.laps = v)));
    choice('상대 차', [0, 3, 5, 7] as const, last.opponents as 0, (v) => (v === 0 ? '없음(연습)' : `${v}대`), (v) => this.save.update((d) => (d.last.opponents = v)));
    const rec = this.save.data.records[last.trackId];
    el('div', 'mn-sub', col, rec ? `최고 랩 ${formatLapTime(rec.bestLapMs)} · ${CARS.find((c) => c.id === rec.carId)?.model ?? rec.carId}` : '아직 기록 없음');
    const row = el('div', 'mn-row', col);
    button(row, '출발', () => this.startRace(), 'is-primary');
    button(row, '차 바꾸기', () => this.show('garage'));
    button(row, '뒤로', () => this.show('main'));
    el('div', 'mn-foot', this.root, 'Enter 출발 · Esc 뒤로');
  }

  private renderRecords(): void {
    const col = el('div', 'mn-col mn-col--wide', this.root);
    el('div', 'mn-head', col, '기록');
    const d = this.save.data;
    for (const t of TRACKS) {
      const r = d.records[t.id];
      const row = el('div', 'mn-record', col);
      el('span', 'mn-record__k', row, t.name.ko);
      el('span', 'mn-record__v hud-num', row, r ? formatLapTime(r.bestLapMs) : '--:--.---');
      el('span', 'mn-record__m', row, r ? `${CARS.find((c) => c.id === r.carId)?.model ?? r.carId} · ${TIME_LABEL[r.timeOfDay]}·${WEATHER_LABEL[r.weather]}` : '');
    }
    el('div', 'mn-sub', col, `레이스 ${d.stats.races}회 · 우승 ${d.stats.wins}회 · 주행 ${d.stats.distanceKm.toFixed(1)} km`);
    if (!this.save.persistent) el('div', 'mn-warn', col, '이 브라우저에서는 기록을 저장할 수 없어 창을 닫으면 사라집니다.');
    button(col, '뒤로', () => this.show('main'));
  }

  private renderSettings(): void {
    const col = el('div', 'mn-col mn-col--wide', this.root);
    el('div', 'mn-head', col, '설정');
    const s = this.save.data.settings;
    const row = (label: string, values: { v: string | number; name: string }[], current: string | number, set: (v: never) => void, note?: string) => {
      const r = el('div', 'mn-choice', col);
      el('span', 'mn-choice__k', r, label);
      const opts = el('div', 'mn-choice__opts', r);
      for (const o of values)
        button(opts, o.name, () => {
          set(o.v as never);
          this.show('settings');
        }, o.v === current ? 'is-selected' : '');
      if (note) el('span', 'mn-choice__note', r, note);
    };
    row('그래픽 품질', [{ v: 'low', name: '낮음' }, { v: 'medium', name: '중간' }, { v: 'high', name: '높음' }], s.quality, (v: 'low') => this.save.update((d) => (d.settings.quality = v)), '높음·중간은 해상도 자동 조절로 60fps 유지 · 다음 실행부터 적용');
    row('주행 보조', [{ v: 0, name: '전체' }, { v: 1, name: '드리프트만' }, { v: 2, name: '끔' }], s.assists, (v: 0) => this.save.update((d) => (d.settings.assists = v)));
    row('소리 크기', [{ v: 0, name: '끔' }, { v: 0.4, name: '작게' }, { v: 0.8, name: '보통' }, { v: 1, name: '크게' }], s.volume, (v: 0.8) => this.save.update((d) => (d.settings.volume = v)));
    button(col, '뒤로', () => this.show('main'));
  }

  private renderPause(): void {
    const col = el('div', 'mn-col mn-col--center', this.root);
    el('div', 'mn-head', col, '일시정지');
    button(col, '계속하기', () => {
      this.hide();
      this.on.resume();
    }, 'is-primary');
    button(col, '다시 시작', () => this.restart());
    button(col, '메뉴로', () => this.toMenu());
    // 조작 안내 전체(주행 중에는 첫 레이스에만 잠깐 보여 준다).
    const keys = el('div', 'mn-keys', this.root);
    el('div', 'mn-keys__k', keys, 'CONTROLS');
    keycaps(keys, PAUSE_HINTS);
  }

  private renderResultActions(): void {
    const bar = el('div', 'mn-results', this.root);
    button(bar, '다시 하기 (R)', () => this.restart(), 'is-primary');
    button(bar, '메뉴로 (M)', () => this.toMenu());
  }

  private startRace(): void {
    this.hide();
    this.on.start();
  }

  private restart(): void {
    this.hide();
    this.on.restart();
  }

  private toMenu(): void {
    this.on.backToMenu();
    this.show('main');
  }
}
