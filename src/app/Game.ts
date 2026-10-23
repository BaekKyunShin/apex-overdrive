import { Group, Object3D, PerspectiveCamera, Scene, SpotLight, Timer, Vector3, type WebGLRenderer } from 'three';
import { AudioEngine, EngineVoice, RoadVoice } from '../audio/AudioEngine';
import { damp, smoothstep } from '../core/math';
import { CARS } from '../data/cars';
import { resolveConditions, type Conditions, type TimeOfDay, type Weather } from '../data/conditions';
import { trackById, TRACKS } from '../data/tracks';
import type { TrackDef } from '../data/tracks/types';
import { KeyboardInput } from '../input/keyboard';
import { DEFAULT_STEERING } from '../input/steeringFilter';
import { ChaseCamera, DEFAULT_CHASE } from '../render/camera/chase';
import { buildCar } from '../render/car/buildCar';
import { CarView, type Pose } from '../render/car/carView';
import { RenderPipeline } from '../render/core/pipeline';
import { qualitySettings, type QualitySettings } from '../render/core/quality';
import { Environment } from '../render/env/environment';
import { LampLights } from '../render/track/lampLights';
import { Precipitation } from '../render/weather/precipitation';
import { CarFx } from '../render/fx/carFx';
import { buildTrackScene, type TrackScene } from '../render/track/trackScene';
import { createContact, resolveWalls } from '../sim/collision/collision';
import { SURFACES } from '../sim/track/surfaces';
import { buildTrack, type Track } from '../sim/track/track';
import { calibrate } from '../sim/vehicle/calibrate';
import { FULL_ASSISTS, NO_ASSISTS, emptyInput, type Assists, type CarSpec } from '../sim/vehicle/types';
import { Vehicle } from '../sim/vehicle/vehicle';
import { MiniHud } from '../ui/hud/miniHud';
import { DebugOverlay } from './DebugOverlay';
import { FixedStepper } from './fixedStep';
import type { LaunchParams } from './launchParams';
import { openTuningPanel } from './TuningPanel';

const STEP = 1 / 120;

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

/** 주행 장면: 트랙 하나(도심 서킷 기본), 차 한 대, 추적 카메라, 시간대·날씨. */
export class Game {
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(60, 1, 0.2, 9000);
  private readonly quality: QualitySettings;
  private readonly pipeline: RenderPipeline;
  private readonly renderer: WebGLRenderer;
  private readonly env: Environment;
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
  private vehicle!: Vehicle;
  private carView!: CarView;
  private carIndex: number;
  private readonly keyboard = new KeyboardInput(window);
  private readonly stepper = new FixedStepper(STEP, 8);
  private readonly input = emptyInput();
  private readonly prev: Pose = { x: 0, y: 0, z: 0, yaw: 0 };
  private readonly hud: MiniHud;
  private readonly debug: DebugOverlay;
  private readonly timer = new Timer();
  private readonly contact = createContact();
  private readonly toast: HTMLDivElement;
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
  private toastTimer = 0;

  constructor(canvas: HTMLCanvasElement, uiRoot: HTMLElement, params: LaunchParams) {
    this.quality = qualitySettings(new URLSearchParams(location.search).get('quality') ?? undefined);
    this.pipeline = new RenderPipeline(canvas, this.scene, this.camera, this.quality);
    this.renderer = this.pipeline.renderer;
    this.env = new Environment(this.scene, this.renderer, this.quality);

    this.def = (params.track && trackById(params.track)) || TRACKS[0]!;
    this.track = buildTrack(this.def.layout);
    this.trackScene = buildTrackScene(this.track, this.def, this.quality, params.seed ?? 7);
    this.scene.add(this.trackScene.group);
    this.lampLights = new LampLights(this.scene, this.trackScene.lamps, this.quality.level === 'high' ? 4 : this.quality.level === 'medium' ? 3 : 2);
    this.precipitation = new Precipitation(this.scene, this.quality.maxParticles * 3);
    this.fx = new CarFx(this.scene, this.quality.maxParticles);
    const found = CARS.findIndex((c) => c.id === params.car);
    this.carIndex = found >= 0 ? found : CARS.findIndex((c) => c.id === 'porsche-911-gt3-rs');
    this.time = params.timeOfDay ?? 'day';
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

    this.hud = new MiniHud(uiRoot);
    this.debug = new DebugOverlay(uiRoot, params.debug);
    this.toast = document.createElement('div');
    this.toast.style.cssText =
      'position:absolute;left:50%;top:22%;transform:translateX(-50%);font-family:var(--font-display);font-size:26px;' +
      'font-weight:700;font-style:italic;letter-spacing:.06em;color:#fff;text-shadow:0 2px 16px rgba(0,0,0,.7);' +
      'opacity:0;transition:opacity .25s;pointer-events:none;text-align:center';
    uiRoot.appendChild(this.toast);
    this.addHelp(uiRoot);

    this.applyConditions(false);
    this.spawnCar(CARS[this.carIndex]!);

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
    const model = buildCar(spec);
    this.scene.add(model.root);
    this.carView = new CarView(model);
    this.savePrev();
    this.chase.snap(this.cameraTarget());
    this.far.snap(this.cameraTarget());
    this.flash(`${spec.brand} ${spec.model}`);
  }

  private addHelp(uiRoot: HTMLElement): void {
    const help = document.createElement('div');
    help.style.cssText =
      'position:absolute;left:24px;bottom:22px;font-size:12px;line-height:1.7;color:rgba(255,255,255,.75);' +
      'background:rgba(5,7,11,.45);padding:10px 14px;border-left:3px solid var(--accent);pointer-events:none;backdrop-filter:blur(6px)';
    help.innerHTML =
      'W/↑ 가속 · S/↓ 브레이크·후진 · A D/← → 조향<br>' +
      'Space 핸드브레이크 · Shift 니트로 · R 트랙 복귀<br>' +
      'C 카메라 · [ ] 차량 변경 · T 주행 보조 전환<br>' +
      '1 낮 · 2 노을 · 3 밤 &nbsp;|&nbsp; 4 맑음 · 5 비 · 6 안개 · 7 눈';
    uiRoot.appendChild(help);
  }

  private flash(text: string): void {
    this.toast.textContent = text;
    this.toast.style.opacity = '1';
    this.toastTimer = 1.8;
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
      nitro: v.nitroActive,
      shake: this.shake,
    };
  }

  private handleKeys(): void {
    const kb = this.keyboard;
    if (kb.wasPressed('reset')) {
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
    window.addEventListener('keydown', (e) => this.onConditionKey(e.code));
    const unlock = (): void => this.enableAudio();
    window.addEventListener('keydown', unlock);
    window.addEventListener('pointerdown', unlock);
    this.renderer.setAnimationLoop((time) => this.frame(time));
    document.documentElement.dataset.ready = '1';
  }

  private frame(time: number): void {
    this.timer.update(time);
    const dt = Math.min(this.timer.getDelta(), 0.1);
    this.keyboard.readDriver(this.input);
    this.handleKeys();

    const v = this.vehicle;
    const env = { track: this.track, gripScale: this.conditions.grip, assists: ASSIST_LEVELS[this.assistLevel]!.assists };
    const { steps, alpha } = this.stepper.advance(dt);
    let hit: { impulse: number; slide: number; x: number; z: number; nx: number; nz: number } | null = null;
    for (let i = 0; i < steps; i++) {
      this.savePrev();
      v.step(STEP, this.input, env);
      const j = resolveWalls(v, this.track, this.contact);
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
    const target = this.cameraTarget();
    target.shake = this.shake + rumble * Math.min(1, Math.abs(v.speed) / 25) * 0.6;
    this.chase.update(dt, target);
    this.far.update(dt, target);
    this.applyCamera(target);

    const root = this.carView.model.root;
    this.focus.copy(root.position);
    this.env.update(dt, this.focus, this.camera);
    this.lampLights.update(root.position.x, root.position.z, this.conditions.streetLights);
    this.precipitation.update(dt, this.camera, root.position.y, root.position.x, root.position.z);
    this.headRig.position.copy(root.position);
    this.headRig.quaternion.copy(root.quaternion);
    for (const l of this.headLights) l.intensity = this.conditions.headlights ? 320 : 0;

    // 속도감: 방사형 블러·색수차·속도선(니트로 때 더 강하게).
    const speed = Math.abs(v.speed);
    const nitro = v.nitroActive ? 1 : 0;
    const fx = this.pipeline.speed;
    if (fx) {
      fx.strength = smoothstep(28, 90, speed) * 0.5 + nitro * 0.35;
      fx.aberration = smoothstep(40, 95, speed) * 0.45 + nitro * 0.45;
      fx.lines = smoothstep(55, 100, speed) * 0.45 + nitro * 0.6;
    }
    this.pipeline.finish.setFlash(this.env.flash * 0.35, this.env.flash * 0.38, this.env.flash * 0.45);

    this.pipeline.render(dt);
    this.hud.update(v);
    this.debug.setExtra(`s ${v.q.s.toFixed(0)}m  lat ${v.q.lateral.toFixed(1)}  slip ${(v.bodySlipAngle * 57.3).toFixed(0)}°  ${this.time}/${this.weather}`);
    this.debug.update(dt, this.renderer);
    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) this.toast.style.opacity = '0';
    }
  }

  private applyCamera(target: ReturnType<Game['cameraTarget']>): void {
    const cam = this.camera;
    if (this.cameraMode === 'hood') {
      const s = Math.sin(target.yaw);
      const c = Math.cos(target.yaw);
      cam.position.set(target.x + s * 0.6, target.y + 1.15, target.z + c * 0.6);
      cam.lookAt(target.x + s * 30, target.y + 0.9, target.z + c * 30);
      cam.fov = 70 + Math.min(12, Math.abs(target.speed) * 0.12);
    } else {
      const ch = this.cameraMode === 'far' ? this.far : this.chase;
      cam.position.set(ch.position.x, ch.position.y, ch.position.z);
      cam.lookAt(ch.look.x, ch.look.y, ch.look.z);
      cam.rotateZ(ch.roll);
      cam.translateX(ch.shakeOffset.x);
      cam.translateY(ch.shakeOffset.y);
      cam.fov = ch.fov;
    }
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
  }
}
