import { Color, Group, Object3D, PerspectiveCamera, Scene, SpotLight, Timer, Vector3, type Mesh, type WebGLRenderer } from 'three';
import { AudioEngine, EngineVoice, RoadVoice } from '../audio/AudioEngine';
import { PassBySounds, wallJoints, type PassByListener, type WhooshShape } from '../audio/passBy';
import { DriftVoice } from '../audio/driftVoice';
import { launchCue } from '../audio/launchCue';
import { clamp, damp, smoothstep } from '../core/math';
import { CARS } from '../data/cars';
import { resolveConditions, type Conditions, type TimeOfDay, type Weather } from '../data/conditions';
import { trackById, TRACKS } from '../data/tracks';
import type { TrackDef } from '../data/tracks/types';
import { KeyboardInput } from '../input/keyboard';
import { DEFAULT_STEERING } from '../input/steeringFilter';
import { ChaseCamera, DEFAULT_CHASE } from '../render/camera/chase';
import { finishPose, introPose, newPose, type CamPose, type CarPose, type StartLine } from '../render/camera/cinematic';
import { buildCar, type CarModel } from '../render/car/buildCar';
import { lodPolicy } from '../render/car/carLod';
import { modelFitFor, upgradeCarView } from '../render/car/carModels';
import { CarView, type Pose } from '../render/car/carView';
import { RenderPipeline } from '../render/core/pipeline';
import { qualitySettings, type QualitySettings } from '../render/core/quality';
import { Environment } from '../render/env/environment';
import { ReflectionProbe, probeSettings, type ProbeCar } from '../render/env/reflectionProbe';
import { LampLights } from '../render/track/lampLights';
import { Precipitation } from '../render/weather/precipitation';
import { AirStreaks } from '../render/fx/airStreaks';
import { CarFx } from '../render/fx/carFx';
import { buildTrackScene, type TrackScene } from '../render/track/trackScene';
import { buildGantryLights, panelOnScreen, type GantryLights } from '../render/track/scenery/gantryLights';
import { gantryFrame } from '../render/track/scenery/venueLayout';
import { AiDriver } from '../sim/ai/driver';
import { purePursuitSteer } from '../sim/ai/purePursuit';
import { buildRacingLine, type RacingLine } from '../sim/ai/racingLine';
import { createContact, resolveCarPair, resolveWalls } from '../sim/collision/collision';
import { DriftScore } from '../sim/race/drift';
import { RaceSession, gridSlots } from '../sim/race/session';
import { slipstreamFactor } from '../sim/race/slipstream';
import { SURFACES } from '../sim/track/surfaces';
import { buildTrack, type Track } from '../sim/track/track';
import { calibrate } from '../sim/vehicle/calibrate';
import { FULL_ASSISTS, NO_ASSISTS, emptyInput, type Assists, type CarSpec } from '../sim/vehicle/types';
import { Vehicle } from '../sim/vehicle/vehicle';
import { CinemaOverlay } from '../ui/hud/Cinema';
import { ControlsHint } from '../ui/hud/ControlsHint';
import { formatLapTime } from '../ui/hud/format';
import { Hud, type HudState, type MinimapMarker, type ResultRow, type SectorColor, type StandingRow } from '../ui/hud/Hud';
import { DebugOverlay } from './DebugOverlay';
import { FixedStepper } from './fixedStep';
import type { LaunchParams } from './launchParams';
import { Rivals, rivalSpecs } from './Rivals';
import { Showtime, cooldownPedals, hintVisible, showOptionsFor, type ShowEvent } from './showtime';
import { comfortFromQuery, SPEED_FEEL, SpeedFeel } from './speedFeel';
import { openTuningPanel } from './TuningPanel';

const STEP = 1 / 120;

/** 완주 요약(저장·결과 화면용). */
export interface RaceSummary {
  position: number;
  totalCars: number;
  bestLapMs?: number;
  distanceM: number;
  carId: string;
  timeOfDay: TimeOfDay;
  weather: Weather;
  trackId: string;
}

/** 메뉴에서 고른 레이스 설정. */
export interface RaceSetup {
  carId: string;
  paint?: number;
  timeOfDay: TimeOfDay;
  weather: Weather;
  laps: number;
  opponents: number;
}
/** AI 상대 수와 플레이어 출발 칸(0부터, 5번째). */
const RIVAL_COUNT = 7;
const PLAYER_GRID = 4;

const ASSIST_LEVELS: { label: string; assists: Assists }[] = [
  { label: '주행 보조: 전체', assists: FULL_ASSISTS },
  { label: '주행 보조: 드리프트만', assists: { ...NO_ASSISTS, abs: true, drift: true } },
  { label: '주행 보조: 없음', assists: NO_ASSISTS },
];

const TIME_KEYS: Record<string, TimeOfDay> = { Digit1: 'day', Digit2: 'sunset', Digit3: 'night' };
const WEATHER_KEYS: Record<string, Weather> = { Digit4: 'clear', Digit5: 'rain', Digit6: 'fog', Digit7: 'snow' };
const TIME_LABEL: Record<TimeOfDay, string> = { day: '낮', sunset: '노을', night: '밤' };
const WEATHER_LABEL: Record<Weather, string> = { clear: '맑음', rain: '비', fog: '안개', snow: '눈' };

type CameraMode = 'chase' | 'far' | 'hood';

/**
 * 결승 뒤 플레이어 차를 세우는 자동 운전: 왼쪽(피트 벽 쪽, m)으로 비켜 서며 멈춘다(페달은 showtime.ts cooldownPedals).
 * 결승 회전 카메라가 이쪽에서만 돌아 뒤따라오는 차들이 카메라를 가리지 않는다.
 */
const COOLDOWN_LATERAL = 4.5;

/** 출발 신호(GO)·결승 통과 순간 화면 번쩍임 색(따뜻한 흰색 배수). */
const FLASH_TINT = [1, 0.96, 0.88] as const;

/** 출발선 가운데 노면 점과 진행 방향(시네마틱 드론 경로 기준). */
function startLineOf(track: Track, startS: number): StartLine {
  const n = track.count;
  const i = ((Math.round(startS / track.spacing) % n) + n) % n;
  const h = Math.hypot(track.tx[i]!, track.tz[i]!) || 1;
  return { x: track.px[i]!, y: track.py[i]!, z: track.pz[i]!, fx: track.tx[i]! / h, fz: track.tz[i]! / h };
}

/** 주행 장면: 트랙 하나(도심 서킷 기본), 차 한 대, 추적 카메라, 시간대·날씨. */
export class Game {
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(60, 1, 0.2, 9000);
  private readonly quality: QualitySettings;
  private readonly pipeline: RenderPipeline;
  private readonly renderer: WebGLRenderer;
  private readonly env: Environment;
  /** 플레이어 차를 따라다니는 실시간 반사(품질 낮음에서는 꺼져 구운 반사맵을 쓴다). */
  private readonly probe: ReflectionProbe;
  private probeCars: ProbeCar[] = [];
  private readonly chaseConfig = DEFAULT_CHASE;
  private readonly chase = new ChaseCamera(this.chaseConfig);
  private readonly far = new ChaseCamera({ ...DEFAULT_CHASE, distance: 9.5, height: 3.2, lookHeight: 1.2 });
  private closeTuning?: () => void;
  private readonly def: TrackDef;
  private readonly track: Track;
  private readonly trackScene: TrackScene;
  private readonly lampLights: LampLights;
  private readonly precipitation: Precipitation;
  private readonly fx: CarFx;
  /** 고속에서 카메라 곁을 스치는 공기·먼지 줄무늬. */
  private readonly air: AirStreaks;
  private vehicle!: Vehicle;
  private carView!: CarView;
  private carIndex: number;
  private readonly keyboard = new KeyboardInput(window);
  private readonly stepper: FixedStepper;
  private readonly input = emptyInput();
  private readonly prev: Pose = { x: 0, y: 0, z: 0, yaw: 0 };
  private readonly hud: Hud;
  private readonly line: RacingLine;
  private readonly rivals: Rivals;
  private session!: RaceSession;
  private readonly drift = new DriftScore();
  private driftVoice?: DriftVoice;
  private readonly pairContact = createContact();
  private readonly allVehicles: Vehicle[] = [];
  private wrongWayShown = false;
  private standingsTimer = 0;
  private readonly sectorColors: SectorColor[] = [null, null, null];
  /** 레이스 연출 단계: 출발 전 시네마틱 → 카운트다운 → 경주 → 결승 슬로모션 → 결과표. */
  private readonly show: Showtime;
  /** 레터박스·타이틀 카드·결승 자막·색종이. */
  private readonly cinema: CinemaOverlay;
  /** 아래 가운데 키캡 조작 안내(첫 레이스·H). */
  private readonly hint: ControlsHint;
  /** 출발 게이트의 3D 신호등(도심 서킷만). */
  private gantryLights?: GantryLights;
  private readonly startLine: StartLine;
  private readonly camPose: CamPose = newPose();
  private readonly chasePose: CamPose = newPose();
  private readonly showCar: CarPose = { x: 0, y: 0, z: 0, yaw: 0 };
  private readonly ndc = new Vector3();
  /** 시네마틱을 시작한 시각(그보다 먼저 눌린 키 = 출발 버튼은 건너뛰기로 치지 않는다). */
  private introStamp = 0;
  /** 카운트다운까지 간 레이스 수(첫 레이스에만 조작 안내). */
  private racesStarted = 0;
  private hintFirst = true;
  private hintManual: boolean | null = null;
  /** 결승 뒤: 플레이어 대신 차를 천천히 세운다. */
  private cooldown = false;
  private finishFlash = 0;
  private shownPhase = '';
  private readonly raceSeed: number;
  private laps: number;
  private rivalCount: number;
  /** menu: 메뉴 뒤 배경(차 주위를 도는 카메라, 레이스 정지), race: 주행. */
  private mode: 'menu' | 'race' = 'race';
  private paused = false;
  private orbit = 0;
  private paint?: number;
  /** 플레이어가 완주했을 때(결과표가 뜬 뒤) 한 번 부른다. */
  onRaceFinished?: (r: RaceSummary) => void;
  private readonly timeScale: number;
  private readonly autopilot: boolean;
  private readonly devModel: boolean;
  private autoDriver?: AiDriver;
  private readonly hudState: HudState = {
    speedKmh: 0, gear: 1, rpm: 0, idleRpm: 800, redlineRpm: 7000, electric: false, limiter: false, nitro: 1, nitroActive: false,
    gLong: 0, gLat: 0, drifting: false, driftAngleDeg: 0, lap: 1, totalLaps: 3, lapTimeMs: 0,
  };
  private readonly markers: MinimapMarker[] = [];
  private readonly debug: DebugOverlay;
  private readonly timer = new Timer();
  private readonly contact = createContact();
  private readonly headRig = new Group();
  private readonly headLights: SpotLight[] = [];
  private readonly focus = new Vector3();
  private time: TimeOfDay;
  private weather: Weather;
  private conditions!: Conditions;
  private audio?: AudioEngine;
  private engineVoice?: EngineVoice;
  private roadVoice?: RoadVoice;
  private assistLevel = 0;
  private cameraMode: CameraMode = 'chase';
  private shake = 0;
  /** 속도감 세기(표는 speedFeel.ts, ?comfort=0~1로 번짐·흔들림만 줄일 수 있음). */
  private readonly feel = new SpeedFeel(SPEED_FEEL, comfortFromQuery(location.search));
  /** 모션 블러가 따로 계산할 차들(0번 = 플레이어). */
  private readonly blurBodies: Object3D[] = [];
  /** 가로등·벽 이음매·상대 차를 스칠 때 휙 소리(듣는 위치 = 카메라). */
  private readonly passBy: PassBySounds;
  private readonly listener: PassByListener = { x: 0, z: 0, fx: 0, fz: 1 };
  private readonly rivalXs: number[] = [];
  private readonly rivalZs: number[] = [];
  private readonly playWhoosh = (s: WhooshShape): void => this.audio?.whoosh(s);

  constructor(canvas: HTMLCanvasElement, uiRoot: HTMLElement, params: LaunchParams) {
    this.quality = qualitySettings(new URLSearchParams(location.search).get('quality') ?? undefined);
    this.pipeline = new RenderPipeline(canvas, this.scene, this.camera, this.quality);
    this.renderer = this.pipeline.renderer;
    this.env = new Environment(this.scene, this.renderer, this.quality);

    this.def = (params.track && trackById(params.track)) || TRACKS[0]!;
    this.track = buildTrack(this.def.layout);
    this.line = buildRacingLine(this.track, { margin: 1.5, lateralAccel: 10, brakeAccel: 9, topSpeed: 90 });
    this.raceSeed = params.seed ?? 7;
    this.laps = params.laps ?? this.def.laps;
    this.rivalCount = params.opponents ?? RIVAL_COUNT;
    this.timeScale = params.timeScale;
    // 배속이면 한 프레임에 더 많은 물리 스텝을 허용한다.
    this.stepper = new FixedStepper(STEP, 8 * this.timeScale);
    this.autopilot = params.autopilot;
    this.devModel = params.devModel;
    this.trackScene = buildTrackScene(this.track, this.def, this.quality, params.seed ?? 7);
    this.scene.add(this.trackScene.group);
    const lamps = this.trackScene.lamps;
    this.passBy = new PassBySounds({ xs: lamps.map((l) => l.x), zs: lamps.map((l) => l.z) }, wallJoints(this.track));
    this.lampLights = new LampLights(this.scene, this.trackScene.lamps, this.quality.level === 'high' ? 4 : this.quality.level === 'medium' ? 3 : 2);
    this.precipitation = new Precipitation(this.scene, this.quality.maxParticles * 3);
    this.fx = new CarFx(this.scene, this.quality.maxParticles);
    this.air = new AirStreaks(this.scene, Math.round(this.quality.maxParticles / 6));
    const found = CARS.findIndex((c) => c.id === params.car);
    this.carIndex = found >= 0 ? found : CARS.findIndex((c) => c.id === 'porsche-911-gt3-rs');
    this.time = params.timeOfDay ?? 'sunset';
    this.weather = params.weather ?? 'clear';

    // 헤드라이트 두 개(광원 수 고정: 낮에는 세기 0).
    this.scene.add(this.headRig);
    for (const side of [0.62, -0.62]) {
      const l = new SpotLight(0xf2f6ff, 0, 140, 0.42, 0.5, 1.6);
      l.position.set(side, 0.72, 2.0);
      const target = new Object3D();
      target.position.set(side * 1.6, 0, 30);
      this.headRig.add(l, target);
      l.target = target;
      this.headLights.push(l);
    }

    // 반사 프로브: 하늘 + 트랙 띠(차 앞뒤 구간만) + 크거나 빛나는 장식(건물·가로등·나무·구조물).
    this.probe = new ReflectionProbe(this.renderer, this.scene, probeSettings(this.quality.level));
    this.probe.addStatic(this.env.sky.mesh);
    const trackKids = this.trackScene.group.children;
    this.probe.addStrips(trackKids.filter((c): c is Mesh => (c as Mesh).isMesh === true), this.track);
    for (const c of trackKids) if (!(c as Mesh).isMesh) this.probe.addScenery(c);

    this.hud = new Hud(uiRoot);
    this.hud.setTrack({ xs: this.track.px, zs: this.track.pz }, Math.round(this.def.startS / this.track.spacing) % this.track.count);
    this.hudState.totalLaps = this.laps;
    this.rivals = new Rivals(this.scene, this.track, this.line, lodPolicy(this.quality.level), (m) => this.prewarm(m));
    this.debug = new DebugOverlay(uiRoot, params.debug);
    this.hint = new ControlsHint(uiRoot);
    this.cinema = new CinemaOverlay(uiRoot);
    this.show = new Showtime(showOptionsFor(params));
    this.startLine = startLineOf(this.track, this.def.startS);
    if (this.def.theme === 'city') {
      this.gantryLights = buildGantryLights(gantryFrame(this.track, this.def.startS));
      this.scene.add(this.gantryLights.group);
    }
    this.listenShowKeys();
    // 개발용: 콘솔·시험 스크립트에서 반사 프로브·AI 차 거리 단계를 들여다본다.
    if (import.meta.env.DEV) Object.assign(window, { __apexProbe: this.probe, __apexRivals: this.rivals });

    this.applyConditions(false);
    this.spawnCar(CARS[this.carIndex]!);
    this.startRace();
    this.beginShow(true);

    this.timer.connect(document);
    window.addEventListener('resize', () => this.resize());
    this.resize();
  }

  /** 시간대·날씨 적용: 조명·하늘·안개·후처리·반사맵·장식 불빛·그립. */
  private applyConditions(announce: boolean): void {
    this.conditions = resolveConditions(this.time, this.weather);
    this.trackScene.applyConditions(this.conditions);
    this.env.apply(this.conditions, this.pipeline, { bakeProps: this.trackScene.bakeProps });
    this.precipitation.apply(this.conditions);
    this.fx.apply(this.conditions);
    this.air.apply(this.conditions);
    this.probe.invalidate();
    if (announce) this.flash(`${TIME_LABEL[this.time]} · ${WEATHER_LABEL[this.weather]}`);
  }

  private spawnCar(spec: CarSpec): void {
    let s = this.def.startS;
    let lateral = 0;
    let speed = 0;
    let yawRate = 0;
    if (this.vehicle) {
      s = this.vehicle.q.s;
      lateral = this.vehicle.q.lateral;
      speed = this.vehicle.speed;
      yawRate = this.vehicle.yawRate;
      this.scene.remove(this.carView.model.root);
      this.carView.model.dispose();
    }
    this.vehicle = new Vehicle(calibrate(spec));
    this.vehicle.placeAt(this.track, s, lateral);
    if (speed > 1) {
      this.vehicle.setSpeed(speed);
      this.vehicle.yawRate = yawRate;
    }
    if (this.audio) {
      this.engineVoice?.dispose();
      this.engineVoice = new EngineVoice(this.audio, spec);
    }
    const model = buildCar(spec, this.paint);
    this.scene.add(model.root);
    this.carView = new CarView(model);
    void upgradeCarView(this.carView, this.scene, spec, modelFitFor(spec, this.devModel), this.paint);
    this.savePrev();
    this.chase.snap(this.cameraTarget());
    this.far.snap(this.cameraTarget());
    this.flash(`${spec.brand} ${spec.model}`);
  }

  /** 그리드에 줄 세우고 신호등부터 다시 시작한다. */
  private startRace(): void {
    const total = 1 + this.rivalCount;
    const slots = gridSlots(total, this.def.startS, this.track.length);
    const mine = Math.min(PLAYER_GRID, total - 1);
    const v = this.vehicle;
    v.placeAt(this.track, slots[mine]!.s, slots[mine]!.lateral);
    v.nitro = 1;
    this.rivals.spawn(rivalSpecs(CARS[this.carIndex]!, this.rivalCount, this.raceSeed), slots.filter((_, i) => i !== mine), this.raceSeed, this.conditions.grip, this.devModel);
    this.allVehicles.length = 0;
    this.allVehicles.push(v, ...this.rivals.list.map((r) => r.vehicle));
    this.probeCars = this.rivals.list.map((r) => ({
      get matrixWorld() {
        return r.view.model.root.matrixWorld;
      },
      length: r.spec.dims.length,
      width: r.spec.dims.width,
      color: new Color(r.paint),
    }));
    this.session = new RaceSession(
      this.track.length,
      this.def.startS,
      this.laps,
      [{ id: 'player', isPlayer: true, s: () => this.vehicle.q.s }, ...this.rivals.list.map((r) => ({ id: r.id, isPlayer: false, s: () => r.vehicle.q.s }))],
      { countdownSeconds: 4, holdSeconds: 0.3 + Math.random() * 0.7 },
    );
    this.markers.length = 0;
    this.markers.push({ x: 0, z: 0, yaw: 0, kind: 'player' });
    if (this.autopilot) this.autoDriver = new AiDriver(this.track, this.line, v, { pace: 0.97, seed: 99, gripScale: this.conditions.grip });
    for (let i = 0; i < this.rivalCount; i++) this.markers.push({ x: 0, z: 0, yaw: 0, kind: 'rival' });
    this.drift.total = 0;
    this.sectorColors.fill(null);
    this.wrongWayShown = false;
    this.savePrev();
    this.rivals.savePrev();
    this.chase.snap(this.cameraTarget());
    this.far.snap(this.cameraTarget());
  }

  /** 완주 결과표: 아직 못 들어온 AI는 남은 거리를 평균 속도로 나눠 도착 시각을 어림한다. */
  private showResults(): void {
    const session = this.session;
    const t = session.timeMs;
    const lapLen = this.track.length * this.laps;
    const rows: ResultRow[] = session.standings().map((r) => {
      const e = session.entrants.find((x) => x.id === r.id)!;
      const spec = r.id === 'player' ? CARS[this.carIndex]! : this.rivals.list.find((x) => x.id === r.id)!.spec;
      let timeMs = e.finishedAtMs;
      if (timeMs === undefined && e.progress.distance > 0) timeMs = t + ((lapLen - e.progress.distance) / Math.max(1, e.progress.distance / (t / 1000))) * 1000;
      return { position: r.position, name: `${spec.brand} ${spec.model}`, timeMs, bestLapMs: e.progress.bestLapMs, isPlayer: e.isPlayer };
    });
    rows.sort((a, b) => (a.timeMs ?? Infinity) - (b.timeMs ?? Infinity));
    rows.forEach((r, i) => (r.position = i + 1));
    const me = rows.find((r) => r.isPlayer)!;
    this.cinema.hideFinish();
    // 결과표만 남기고 주행 HUD는 걷는다(연출을 끈 시험 모드에서도 같은 화면).
    this.hud.setCinema(true);
    this.hud.showResults(rows, 'RACE RESULT', {
      position: me.position,
      total: rows.length,
      subtitle: `${this.def.name.ko} · ${this.laps}랩 · ${TIME_LABEL[this.time]} · ${WEATHER_LABEL[this.weather]}`,
    });
    const player = session.entrants[0]!;
    this.onRaceFinished?.({
      position: me.position,
      totalCars: rows.length,
      bestLapMs: player.progress.bestLapMs,
      distanceM: Math.max(0, player.progress.distance),
      carId: CARS[this.carIndex]!.id,
      timeOfDay: this.time,
      weather: this.weather,
      trackId: this.def.id,
    });
  }

  /** 시네마틱 건너뛰기(아무 키·클릭)와 조작 안내 켜고 끄기(H). */
  private listenShowKeys(): void {
    const skip = (e: Event): void => {
      if (this.mode !== 'race' || this.paused || this.show.phase !== 'intro') return;
      const k = e as KeyboardEvent;
      // 출발 버튼을 누른 그 입력, 꾹 누른 키의 반복, 일시정지 키는 건너뛰기로 치지 않는다.
      if (e.timeStamp <= this.introStamp || k.repeat || k.code === 'Escape') return;
      this.show.skip();
    };
    window.addEventListener('keydown', skip);
    window.addEventListener('pointerdown', skip);
    window.addEventListener('keydown', (e) => {
      if (e.code !== 'KeyH' || e.repeat || this.mode !== 'race' || this.show.phase === 'intro') return;
      this.hintManual = !this.hint.visible;
    });
  }

  /** 새 레이스 연출 시작. withIntro = false(다시 하기)면 시네마틱 없이 검은 화면에서 열리며 바로 카운트다운. */
  private beginShow(withIntro: boolean): void {
    const phase = this.show.begin(withIntro);
    this.introStamp = performance.now();
    this.hintFirst = this.racesStarted === 0;
    this.hintManual = null;
    this.cooldown = false;
    this.finishFlash = 0;
    this.cinema.clear();
    this.cinema.setTitle({
      name: this.def.name.en,
      nameKo: this.def.name.ko,
      lengthKm: this.track.length / 1000,
      laps: this.laps,
      cars: 1 + this.rivalCount,
      timeOfDay: this.time,
      weather: this.weather,
    });
    this.hud.setCinema(false);
    this.hud.hideResults();
    this.hud.resetStart();
    this.hud.setVisible(phase !== 'intro');
    this.gantryLights?.set(0);
  }

  private onShowEvent(e: ShowEvent): void {
    switch (e) {
      case 'introEnd':
        this.hud.setVisible(true);
        break;
      case 'go':
        this.racesStarted++;
        // 엔진 굉음 강조(소리 접점: 소리는 첫 입력 뒤에 켜진다).
        if (this.audio) launchCue(this.audio);
        break;
      case 'finish':
        this.onFinishLine();
        break;
      case 'results':
        this.showResults();
        break;
    }
  }

  /** 결승선 통과: 차를 천천히 세우고, 연출을 켰으면 주행 HUD를 걷고 순위 자막(상위 3위는 축하)을 띄운다. */
  private onFinishLine(): void {
    this.cooldown = true;
    if (this.show.camera !== 'finish') return;
    this.finishFlash = 0.16;
    this.hud.setCinema(true);
    const me = this.session.entrants[0]!;
    const pos = this.session.positionOf('player');
    const best = me.progress.bestLapMs;
    this.cinema.showFinish(pos, this.session.entrants.length, formatLapTime(me.finishedAtMs), best === undefined ? undefined : formatLapTime(best));
    if (pos <= 3) this.cinema.celebrate(pos);
  }

  /** 결승 뒤 자동 운전: 피트 벽 쪽으로 비켜 서며 부드럽게 세운다(플레이어 입력 대신). */
  private coolDownInput(): void {
    const v = this.vehicle;
    const i = this.input;
    const sp = Math.abs(v.speed);
    const pedals = cooldownPedals(sp);
    i.steerMode = 'direct';
    i.steer = purePursuitSteer(v, this.track, clamp(8 + sp * 0.45, 10, 36), COOLDOWN_LATERAL);
    i.throttle = pedals.throttle;
    i.brake = pedals.brake;
    i.handbrake = pedals.handbrake;
    i.nitro = false;
  }

  /** 시네마틱·결승 회전 카메라가 평소 카메라를 덮어쓴다. 평소에는 GO 순간 카메라 밀림만 더한다. */
  private applyShowCamera(push: number): void {
    const cam = this.camera;
    const mode = this.show.camera;
    if (mode === null) {
      if (push > 0) {
        cam.translateZ(push * (this.cameraMode === 'hood' ? 0.25 : 1));
        cam.updateMatrixWorld();
      }
      return;
    }
    const root = this.carView.model.root;
    const car = this.showCar;
    car.x = root.position.x;
    car.y = root.position.y;
    car.z = root.position.z;
    car.yaw = this.vehicle.yaw;
    let p: CamPose;
    if (mode === 'intro') {
      // 끝 자세 = 방금 적용한 평소 카메라(끝나는 순간 튀지 않는다).
      const c = this.chasePose;
      const e = cam.matrixWorld.elements;
      c.position.x = cam.position.x;
      c.position.y = cam.position.y;
      c.position.z = cam.position.z;
      c.look.x = cam.position.x - e[8]! * 10;
      c.look.y = cam.position.y - e[9]! * 10;
      c.look.z = cam.position.z - e[10]! * 10;
      c.fov = cam.fov;
      c.roll = this.cameraMode === 'hood' ? 0 : (this.cameraMode === 'far' ? this.far : this.chase).roll;
      p = introPose(this.show.t, this.startLine, car, c, this.camPose);
    } else {
      p = finishPose(this.show.finishT, car, this.camPose);
    }
    cam.position.set(p.position.x, p.position.y, p.position.z);
    cam.lookAt(p.look.x, p.look.y, p.look.z);
    if (p.roll !== 0) cam.rotateZ(p.roll);
    cam.fov = p.fov;
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
  }

  /** 3D 출발 신호등이 화면 안에 충분히 크게 보이는지(그러면 HUD 신호등은 숨긴다). */
  private gantryInView(): boolean {
    const g = this.gantryLights;
    if (!g) return false;
    const cam = this.camera;
    const dx = cam.position.x - g.center.x;
    const dz = cam.position.z - g.center.z;
    // 판은 그리드 쪽(진행 반대 방향)을 본다: 출발선을 지나면 뒷면.
    if (dx * this.startLine.fx + dz * this.startLine.fz > -1) return false;
    const dist = cam.position.distanceTo(g.center);
    const px = (g.width / dist) * (window.innerHeight / (2 * Math.tan((cam.fov * Math.PI) / 360)));
    return panelOnScreen(this.ndc.copy(g.center).project(cam), px);
  }

  /** 레터박스·타이틀·검은 화면·조작 안내를 연출 단계에 맞춘다. */
  private updateShowScreen(): void {
    const s = this.show;
    this.cinema.update({ letterbox: s.letterbox, title: s.title, fade: s.fade, skippable: s.phase === 'intro' });
    this.hint.setVisible(hintVisible({ first: this.hintFirst, phase: s.phase, sinceGo: s.phase === 'race' ? s.t : 0, manual: this.hintManual }));
    if (s.phase !== this.shownPhase) {
      this.shownPhase = s.phase;
      document.documentElement.dataset.phase = s.phase;
    }
  }

  private flash(text: string): void {
    this.hud?.notify(text, 'info');
  }

  private resize(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.pipeline.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  private savePrev(): void {
    const v = this.vehicle;
    this.prev.x = v.x;
    this.prev.y = v.y;
    this.prev.z = v.z;
    this.prev.yaw = v.yaw;
  }

  private cameraTarget() {
    const v = this.vehicle;
    return {
      x: this.carView.model.root.position.x,
      y: this.carView.model.root.position.y,
      z: this.carView.model.root.position.z,
      yaw: v.yaw,
      vx: v.vx,
      vz: v.vz,
      speed: v.speed,
      accelLat: v.accelLat,
      accelLong: v.accelLong,
      nitro: v.nitroActive,
      shake: this.shake,
      fovKick: 0,
    };
  }

  private handleKeys(): void {
    const kb = this.keyboard;
    // 트랙 복귀는 경주 중에만(결과표의 R 다시 하기는 메뉴가 받는다. 출발 전·결승 연출 중에는 무시).
    if (kb.wasPressed('reset') && this.show.phase === 'race') {
      const v = this.vehicle;
      v.placeAt(this.track, v.q.s, 0);
      v.nitro = 1;
      this.savePrev();
      this.chase.snap(this.cameraTarget());
      this.far.snap(this.cameraTarget());
    }
    if (kb.wasPressed('camera')) {
      this.cameraMode = this.cameraMode === 'chase' ? 'far' : this.cameraMode === 'far' ? 'hood' : 'chase';
    }
    const delta = (kb.wasPressed('devCarNext') ? 1 : 0) - (kb.wasPressed('devCarPrev') ? 1 : 0);
    if (delta !== 0) {
      this.carIndex = (this.carIndex + delta + CARS.length) % CARS.length;
      this.spawnCar(CARS[this.carIndex]!);
    }
    if (kb.wasPressed('devAssist')) {
      this.assistLevel = (this.assistLevel + 1) % ASSIST_LEVELS.length;
      this.flash(ASSIST_LEVELS[this.assistLevel]!.label);
    }
  }

  private onConditionKey(code: string): void {
    const t = TIME_KEYS[code];
    const w = WEATHER_KEYS[code];
    if (!t && !w) return;
    if (t) this.time = t;
    if (w) this.weather = w;
    this.applyConditions(true);
  }

  /** 브라우저 정책상 소리는 첫 키 입력·클릭 뒤에만 켤 수 있다. */
  private enableAudio(): void {
    if (this.audio) {
      this.audio.resume();
      return;
    }
    this.audio = new AudioEngine();
    this.roadVoice = new RoadVoice(this.audio);
    this.engineVoice = new EngineVoice(this.audio, CARS[this.carIndex]!);
  }

  /** 메뉴 화면 뒤 배경으로: 레이스를 멈추고 HUD를 숨기고 카메라가 차 주위를 돈다. */
  showMenu(): void {
    this.mode = 'menu';
    this.paused = false;
    this.hud.setVisible(false);
    this.hud.hideResults();
    this.hud.setCinema(false);
    this.cinema.clear();
    this.hint.setVisible(false);
  }

  /** 차고 미리보기: 고른 차·색으로 바꿔 보여 준다(메뉴 상태 유지). */
  previewCar(carId: string, paint?: number): void {
    const i = CARS.findIndex((c) => c.id === carId);
    if (i < 0) return;
    if (i === this.carIndex && paint === this.paint) return;
    this.carIndex = i;
    this.paint = paint;
    this.spawnCar(CARS[i]!);
    this.startRace();
  }

  /** 메뉴에서 고른 설정을 적용하고 신호등부터 레이스를 시작한다. */
  beginRace(setup: RaceSetup): void {
    this.laps = setup.laps;
    this.rivalCount = setup.opponents;
    this.hudState.totalLaps = setup.laps;
    if (setup.timeOfDay !== this.time || setup.weather !== this.weather) {
      this.time = setup.timeOfDay;
      this.weather = setup.weather;
      this.applyConditions(false);
    }
    const i = CARS.findIndex((c) => c.id === setup.carId);
    if (i >= 0 && (i !== this.carIndex || setup.paint !== this.paint)) {
      this.carIndex = i;
      this.paint = setup.paint;
      this.spawnCar(CARS[i]!);
    }
    this.mode = 'race';
    this.paused = false;
    this.startRace();
    // 메뉴에서 출발: 출발 전 시네마틱부터.
    this.beginShow(true);
  }

  /** 같은 설정으로 다시 시작(결과 화면·일시정지에서): 시네마틱 없이 바로 카운트다운. */
  restartRace(): void {
    this.mode = 'race';
    this.paused = false;
    this.startRace();
    this.beginShow(false);
  }

  get inMenu(): boolean {
    return this.mode === 'menu';
  }

  /** 레이스 중이고 아직 끝나지 않았는지(일시정지 가능). */
  get racing(): boolean {
    return this.mode === 'race' && this.session.phase !== 'finished';
  }

  setPaused(p: boolean): void {
    this.paused = p;
    if (p) this.audio?.suspend();
    else this.audio?.resume();
    // 일시정지 화면이 조작 안내 전체를 보여 주므로 HUD 쪽 한 줄은 숨긴다(다시 달리면 원래 규칙대로).
    if (p) this.hint.setVisible(false);
  }

  /** 메뉴 배경: 물리는 멈추고 차 주위를 천천히 도는 카메라로 그린다. */
  private menuFrame(dt: number): void {
    this.orbit += dt * 0.18;
    const root = this.carView.model.root;
    const cam = this.camera;
    const r = 6.2;
    cam.position.set(root.position.x + Math.sin(this.orbit) * r, root.position.y + 1.35, root.position.z + Math.cos(this.orbit) * r);
    cam.lookAt(root.position.x, root.position.y + 0.55, root.position.z);
    cam.fov = 42;
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
    this.carView.headlights = this.conditions.headlights ? 1 : 0;
    this.carView.update(this.vehicle, this.prev, 1);
    this.rivals.updateViews(1, this.conditions.headlights ? 1 : 0, cam.position);
    this.env.update(dt, root.position, cam);
    this.lampLights.update(root.position.x, root.position.z, this.conditions.streetLights);
    this.precipitation.update(dt, cam, root.position.y, root.position.x, root.position.z);
    const fx = this.pipeline.speed;
    if (fx) fx.strength = fx.aberration = fx.lines = 0;
    this.applyCarEnvironment();
    this.pipeline.render(dt);
    this.updateProbe();
  }

  /** 새로 온 차 모델의 셰이더(가려 둔 가까운 버전 포함)를 미리 컴파일한다: 처음 보일 때 멈칫하지 않게. */
  private prewarm(model: CarModel): void {
    model.setEnvironment(this.probe.ready ? this.probe.texture : null, this.scene.environmentIntensity);
    void this.renderer.compileAsync(model.root, this.camera, this.scene).catch(() => undefined);
  }

  /** 차 재질에 반사맵을 준다: 프로브가 준비되면 프로브, 아니면(품질 낮음 포함) 장면 기본 반사맵. */
  private applyCarEnvironment(): void {
    const map = this.probe.ready ? this.probe.texture : null;
    const k = this.scene.environmentIntensity;
    this.carView.model.setEnvironment(map, k);
    for (const r of this.rivals.list) r.view.model.setEnvironment(map, k);
  }

  /** 본 렌더 뒤: 반사 프로브 면 갱신(다음 프레임 차 반사에 쓰인다). 그리기 수는 이번 프레임 통계에 잡힌다. */
  private updateProbe(): void {
    this.probe.update(this.carView.model.root.position, {
      s: this.vehicle.q.s,
      sunDir: this.env.sunDir,
      cars: this.probeCars,
      carLights: this.conditions.headlights ? 1 : 0,
    });
  }

  start(): void {
    if (import.meta.env.DEV) {
      window.addEventListener('keydown', (e) => {
        if (e.code !== 'F4') return;
        e.preventDefault();
        if (this.closeTuning) {
          this.closeTuning();
          this.closeTuning = undefined;
        } else {
          void openTuningPanel({ params: () => this.vehicle.params, steering: DEFAULT_STEERING, chase: this.chaseConfig }).then((close) => (this.closeTuning = close));
        }
      });
    }
    window.addEventListener('keydown', (e) => {
      if (this.mode === 'race') this.onConditionKey(e.code);
    });
    const unlock = (): void => this.enableAudio();
    window.addEventListener('keydown', unlock);
    window.addEventListener('pointerdown', unlock);
    this.renderer.setAnimationLoop((time) => this.frame(time));
    document.documentElement.dataset.ready = '1';
  }

  private frame(time: number): void {
    this.timer.update(time);
    const real = Math.min(this.timer.getDelta(), 0.1) * this.timeScale;
    if (this.mode === 'menu') {
      this.keyboard.endFrame();
      this.menuFrame(real);
      return;
    }
    if (this.paused) {
      // 멈춘 화면 그대로(물리·시간 정지)
      this.keyboard.endFrame();
      this.pipeline.render(0);
      return;
    }
    // 결승 슬로모션: 물리·세션·효과는 느리게(dt), 연출 카메라·화면·HUD는 실제 시간(real)으로.
    const dt = real * this.show.simScale;
    this.keyboard.readDriver(this.input);
    this.handleKeys();

    const v = this.vehicle;
    const env = { track: this.track, gripScale: this.conditions.grip, assists: ASSIST_LEVELS[this.assistLevel]!.assists };
    const { steps, alpha } = this.stepper.advance(dt);
    let hit: { impulse: number; slide: number; x: number; z: number; nx: number; nz: number } | null = null;
    const racing = this.session.canDrive;
    const all = this.allVehicles;
    let wallHit = false;
    for (let i = 0; i < steps; i++) {
      this.savePrev();
      this.rivals.savePrev();
      if (racing) {
        // 슬립스트림: 앞차 뒤에 붙으면 공기저항이 줄고 니트로가 조금씩 찬다.
        const slip = slipstreamFactor(v, all);
        if (this.cooldown) this.coolDownInput();
        else if (this.autoDriver) this.autoDriver.update(STEP, all, this.input);
        v.step(STEP, this.input, { ...env, dragScale: 1 - 0.3 * slip });
        v.nitro = Math.min(1, v.nitro + slip * STEP * 0.04);
        this.rivals.step(STEP, all, this.conditions.grip, (rv) => 1 - 0.3 * slipstreamFactor(rv, all));
      }
      // 차끼리 충돌(플레이어가 낀 충돌만 화면 흔들림·소리)
      for (let a = 0; a < all.length; a++)
        for (let b = a + 1; b < all.length; b++) {
          const imp = resolveCarPair(all[a]!, all[b]!, this.pairContact);
          if (a === 0 && imp > 0) {
            this.shake = Math.max(this.shake, Math.min(1.1, imp / (v.params.mass * 4)));
            this.audio?.impact(imp / (v.params.mass * 6));
          }
        }
      const j = resolveWalls(v, this.track, this.contact);
      if (j > 0) wallHit = true;
      if (this.contact.impulse > 0 && (!hit || this.contact.impulse > hit.impulse)) hit = { ...this.contact };
      if (j > 0) {
        this.shake = Math.max(this.shake, Math.min(1.3, j / (v.params.mass * 5)));
        this.audio?.impact(j / (v.params.mass * 7));
      }
      if (v.landingImpact > 1) this.shake = Math.max(this.shake, Math.min(1, v.landingImpact / 5));
      this.input.shiftUp = false;
      this.input.shiftDown = false;
    }
    this.keyboard.endFrame();
    this.carView.headlights = this.conditions.headlights ? 1 : 0;
    this.carView.update(v, this.prev, alpha);
    this.rivals.updateViews(alpha, this.conditions.headlights ? 1 : 0, this.camera.position);
    this.fx.update(dt, v, this.carView.model, hit, v.q.height);

    let rumble = 0;
    let skid = 0;
    for (const w of v.wheels) {
      rumble = Math.max(rumble, SURFACES[w.surface].rumble);
      skid = Math.max(skid, w.skid);
    }
    this.engineVoice?.update(v.rpm, v.throttle, v.limiter, v.gearbox.shifting, dt);
    this.roadVoice?.update(v.airborne ? 0 : skid, v.airborne ? 0 : rumble, v.speed);
    this.shake = damp(this.shake, 0, 3.5, dt);
    const feel = this.feel.update(dt, v.speed, v.nitroActive);
    const target = this.cameraTarget();
    // 고속 바람 떨림(시속 150km부터) + 노면 진동 + 니트로 켜는 순간 반동
    target.shake = this.shake + rumble * Math.min(1, Math.abs(v.speed) / 25) * 0.6 + smoothstep(40, 80, Math.abs(v.speed)) * 0.22 + feel.shake;
    target.fovKick = feel.fov;
    // GO 펀치: 화각 킥·흔들림(카메라 밀림은 applyShowCamera에서).
    const punch = this.show.punch();
    target.fovKick += punch.fov;
    target.shake += punch.shake;
    this.chase.update(dt, target);
    this.far.update(dt, target);
    this.applyCamera(target);
    this.applyShowCamera(punch.push);
    // 연출 카메라(시네마틱·결승 회전)에서는 추적 카메라용 속도 효과를 끈다.
    const calm = this.show.camera === null ? 1 : 0;
    this.updatePassBy(dt);
    this.air.update(dt, this.camera, feel.air * calm);
    if (feel.boostStarted) this.audio?.boost();

    const root = this.carView.model.root;
    this.focus.copy(root.position);
    this.env.update(dt, this.focus, this.camera);
    this.lampLights.update(root.position.x, root.position.z, this.conditions.streetLights);
    this.precipitation.update(dt, this.camera, root.position.y, root.position.x, root.position.z);
    this.headRig.position.copy(root.position);
    this.headRig.quaternion.copy(root.quaternion);
    for (const l of this.headLights) l.intensity = this.conditions.headlights ? 320 : 0;

    // 속도감: 방사형 블러·색수차·속도선·카메라 모션 블러·속도 비네트(세기 표는 speedFeel.ts).
    const fx = this.pipeline.speed;
    if (fx) {
      fx.strength = feel.radial * calm;
      fx.aberration = feel.aberration * calm;
      fx.lines = feel.lines * calm;
    }
    const blur = this.pipeline.motionBlur;
    if (blur) {
      blur.strength = feel.motionBlur * calm;
      this.blurBodies.length = 0;
      this.blurBodies.push(root);
      for (const r of this.rivals.list) this.blurBodies.push(r.view.model.root);
      blur.setBodies(this.blurBodies);
    }
    this.pipeline.finish.speedVignette = feel.vignette * calm;
    this.pipeline.finish.speedDesaturate = feel.desaturate * calm;
    // 번개 + GO·결승 통과 순간의 짧은 번쩍임.
    const flash = punch.flash + this.finishFlash;
    this.finishFlash = Math.max(0, this.finishFlash - real * 0.6);
    this.pipeline.finish.setFlash(this.env.flash * 0.35 + flash * FLASH_TINT[0], this.env.flash * 0.38 + flash * FLASH_TINT[1], this.env.flash * 0.45 + flash * FLASH_TINT[2]);

    this.applyCarEnvironment();
    this.pipeline.render(real);
    this.updateProbe();
    const session = this.session;
    // 시네마틱 동안은 신호등 카운트다운을 시작하지 않는다.
    if (this.show.clockRunning) session.update(dt);
    const pp = session.entrants[0]!.progress;
    if (pp.lapDone && session.phase === 'racing') this.hud.notify(pp.lapsDone === this.laps - 1 ? 'FINAL LAP' : `LAP ${pp.lapsDone}  ${formatLapTime(pp.lastLapMs)}`, 'info');
    if (pp.newBest && pp.lapsDone > 1) this.hud.notify('NEW BEST LAP', 'record');
    if (pp.wrongWay && !this.wrongWayShown) this.hud.notify('WRONG WAY', 'warning');
    this.wrongWayShown = pp.wrongWay;
    const banked = this.drift.update(dt, v.bodySlipAngle, Math.abs(v.speed), wallHit);
    if (banked > 0) v.nitro = Math.min(1, v.nitro + banked / 5000);
    // 드리프트 계기: 확정되면 +점수가 니트로 게이지로 날아가고, 벽에 부딪혀 잃으면 DRIFT FAILED.
    if (this.drift.lastEvent) this.hud.driftEvent(this.drift.lastEvent);
    // 드리프트 소리: 각이 클수록 높아지는 타이어 비명, 확정되면 차임(소리는 첫 입력 뒤에 켜진다).
    if (this.audio && !this.driftVoice) this.driftVoice = new DriftVoice(this.audio);
    this.driftVoice?.update(v.bodySlipAngle, v.speed, !v.airborne);
    if (banked > 0) this.driftVoice?.chime(banked);
    // 연출 단계(시네마틱 끝·GO·결승·결과표)와 출발 신호등(3D 갠트리 + 작은 HUD 알약).
    for (const ev of this.show.update(real, session.phase)) this.onShowEvent(ev);
    const counting = session.phase === 'countdown' && this.show.phase === 'grid';
    this.hud.setStart(session.lightsOn, counting, real, counting && this.gantryInView());
    this.gantryLights?.set(counting ? session.lightsOn : 0);
    this.updateShowScreen();
    // 섹터 색: 보라 = 전체 최고, 초록 = 내 최고, 노랑 = 느림. 새 랩 첫 섹터에서 나머지는 지운다.
    if (pp.sectorDone >= 0) {
      const k = pp.sectorDone;
      const t = pp.lastSectorMs;
      const overall = session.bestSectorMs(k);
      const mine = pp.bestSectorsMs[k];
      if (k === 0) this.sectorColors.fill(null);
      this.sectorColors[k] = overall !== undefined && t <= overall + 0.5 ? 'purple' : mine !== undefined && t <= mine + 0.5 ? 'green' : 'yellow';
    }
    this.standingsTimer -= dt;
    if (this.standingsTimer <= 0) {
      this.standingsTimer = 0.25;
      const rows: StandingRow[] = session.standings().map((r) => {
        const spec = r.id === 'player' ? CARS[this.carIndex]! : this.rivals.list.find((x) => x.id === r.id)?.spec;
        return { position: r.position, name: spec ? spec.model : r.id, gapMs: session.gapToLeaderMs(r.id), isPlayer: r.id === 'player' };
      });
      this.hud.setStandings(rows, this.sectorColors);
    }
    const e = v.params.engine;
    const st = this.hudState;
    st.speedKmh = Math.abs(v.speed) * 3.6;
    st.gear = v.gearbox.gear;
    st.rpm = v.rpm;
    st.idleRpm = e.idleRpm;
    st.redlineRpm = e.redlineRpm;
    st.electric = e.electric;
    st.limiter = v.limiter;
    st.nitro = v.nitro;
    st.nitroActive = v.nitroActive;
    st.gLong = v.accelLong / 9.81;
    st.gLat = v.accelLat / 9.81;
    st.drifting = v.drifting;
    st.driftAngleDeg = Math.abs(v.bodySlipAngle) * 57.3;
    st.drift = this.drift;
    st.lap = Math.min(pp.lapsDone + 1, this.laps);
    st.lapTimeMs = session.phase === 'countdown' ? 0 : pp.lapTimeMs;
    st.bestLapMs = pp.bestLapMs;
    st.lastLapMs = pp.lastLapMs;
    st.position = session.positionOf('player');
    st.totalCars = all.length;
    const mk = this.markers[0]!;
    mk.x = root.position.x;
    mk.z = root.position.z;
    mk.yaw = v.yaw;
    this.rivals.list.forEach((r, i) => {
      const m = this.markers[i + 1];
      if (!m) return;
      m.x = r.vehicle.x;
      m.z = r.vehicle.z;
      m.yaw = r.vehicle.yaw;
    });
    this.hud.update(st, this.markers, real);
    this.debug.setExtra(`s ${v.q.s.toFixed(0)}m  lat ${v.q.lateral.toFixed(1)}  slip ${(v.bodySlipAngle * 57.3).toFixed(0)}°  ${this.time}/${this.weather}`);
    this.debug.update(dt, this.renderer);
    const info = this.renderer.info.render;
    const g = window as unknown as { __apex?: { calls: number; triangles: number; frames: number } };
    g.__apex ??= { calls: 0, triangles: 0, frames: 0 };
    g.__apex.calls = info.calls;
    g.__apex.triangles = info.triangles;
    g.__apex.frames++;
  }

  /** 카메라 위치·수평 전방을 듣는 위치로 삼아 스치는 물체를 찾는다. */
  private updatePassBy(dt: number): void {
    const e = this.camera.matrixWorld.elements;
    const l = this.listener;
    const fx = -e[8]!;
    const fz = -e[10]!;
    const n = Math.hypot(fx, fz) || 1;
    l.x = e[12]!;
    l.z = e[14]!;
    l.fx = fx / n;
    l.fz = fz / n;
    this.rivalXs.length = 0;
    this.rivalZs.length = 0;
    for (const r of this.rivals.list) {
      this.rivalXs.push(r.view.model.root.position.x);
      this.rivalZs.push(r.view.model.root.position.z);
    }
    this.passBy.update(dt, l, { xs: this.rivalXs, zs: this.rivalZs }, this.playWhoosh);
  }

  private applyCamera(target: ReturnType<Game['cameraTarget']>): void {
    const cam = this.camera;
    if (this.cameraMode === 'hood') {
      const s = Math.sin(target.yaw);
      const c = Math.cos(target.yaw);
      cam.position.set(target.x + s * 0.6, target.y + 1.15, target.z + c * 0.6);
      cam.lookAt(target.x + s * 30, target.y + 0.9, target.z + c * 30);
      cam.fov = 70 + Math.min(12, Math.abs(target.speed) * 0.12) + target.fovKick;
    } else {
      const ch = this.cameraMode === 'far' ? this.far : this.chase;
      cam.position.set(ch.position.x, ch.position.y, ch.position.z);
      cam.lookAt(ch.look.x, ch.look.y, ch.look.z);
      cam.rotateZ(ch.roll);
      cam.translateX(ch.shakeOffset.x);
      cam.translateY(ch.shakeOffset.y);
      cam.fov = ch.fov + target.fovKick;
    }
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
  }
}
