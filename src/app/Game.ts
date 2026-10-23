import {
  ACESFilmicToneMapping,
  Color,
  DirectionalLight,
  Fog,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  PCFShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  Scene,
  SRGBColorSpace,
  Timer,
  Vector3,
  WebGLRenderer,
} from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { AudioEngine, EngineVoice, RoadVoice } from '../audio/AudioEngine';
import { damp } from '../core/math';
import { CARS } from '../data/cars';
import { trackById, TRACKS } from '../data/tracks';
import type { TrackDef } from '../data/tracks/types';
import { KeyboardInput } from '../input/keyboard';
import { ChaseCamera, DEFAULT_CHASE } from '../render/camera/chase';
import { CarView, type Pose } from '../render/car/carView';
import { buildPlaceholderCar } from '../render/car/placeholderCar';
import { buildCurbGeometry, buildEmbankmentGeometry, buildRoadGeometry, buildRunoffGeometry, buildWallGeometry } from '../render/track/roadMesh';
import { makeAsphaltTexture } from '../render/track/textures';
import { createContact, resolveWalls } from '../sim/collision/collision';
import { SURFACES } from '../sim/track/surfaces';
import { buildTrack, type Track } from '../sim/track/track';
import { calibrate } from '../sim/vehicle/calibrate';
import { FULL_ASSISTS, NO_ASSISTS, emptyInput, type Assists, type CarSpec } from '../sim/vehicle/types';
import { Vehicle } from '../sim/vehicle/vehicle';
import { MiniHud } from '../ui/hud/miniHud';
import { DebugOverlay } from './DebugOverlay';
import { FixedStepper } from './fixedStep';
import { openTuningPanel } from './TuningPanel';
import { DEFAULT_STEERING } from '../input/steeringFilter';
import type { LaunchParams } from './launchParams';

const STEP = 1 / 120;

const PAINT: Record<string, string> = {
  'mazda-rx7': '#b5121b',
  'ford-mustang-gt500': '#1d3f8f',
  'bmw-m4-csl': '#d9dbde',
  'porsche-taycan-turbo-gt': '#7b828c',
  'nissan-gtr-nismo': '#f1f1f1',
  'audi-r8-v10': '#2f6b3a',
  'porsche-911-gt3-rs': '#e6e2da',
  'mercedes-amg-gt-black-series': '#ff7a12',
  'ferrari-812-competizione': '#c40a10',
  'mclaren-720s': '#ff6d0a',
  'lamborghini-aventador-svj': '#7ccf2c',
  'bugatti-chiron-super-sport': '#0c2c66',
};

const ASSIST_LEVELS: { label: string; assists: Assists }[] = [
  { label: '주행 보조: 전체', assists: FULL_ASSISTS },
  { label: '주행 보조: 드리프트만', assists: { ...NO_ASSISTS, abs: true, drift: true } },
  { label: '주행 보조: 없음', assists: NO_ASSISTS },
];

type CameraMode = 'chase' | 'far' | 'hood';

/** M1 시험 주행 장면: 트랙 하나, 차 한 대, 추적 카메라. */
export class Game {
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(60, 1, 0.1, 12000);
  private readonly chaseConfig = DEFAULT_CHASE;
  private readonly chase = new ChaseCamera(this.chaseConfig);
  private closeTuning?: () => void;
  private readonly far = new ChaseCamera({ ...DEFAULT_CHASE, distance: 9.5, height: 3.2, lookHeight: 1.2 });
  private readonly def: TrackDef;
  private readonly track: Track;
  private vehicle!: Vehicle;
  private carView!: CarView;
  private carIndex: number;
  private readonly keyboard = new KeyboardInput(window);
  private readonly stepper = new FixedStepper(STEP, 8);
  private readonly input = emptyInput();
  private readonly prev: Pose = { x: 0, y: 0, z: 0, yaw: 0 };
  private readonly sun = new DirectionalLight(0xfff1dd, 3.2);
  private readonly sunDir = new Vector3();
  private readonly hud: MiniHud;
  private readonly debug: DebugOverlay;
  private readonly timer = new Timer();
  private readonly contact = createContact();
  private readonly toast: HTMLDivElement;
  private audio?: AudioEngine;
  private engineVoice?: EngineVoice;
  private roadVoice?: RoadVoice;
  private assistLevel = 0;
  private cameraMode: CameraMode = 'chase';
  private shake = 0;
  private toastTimer = 0;

  constructor(canvas: HTMLCanvasElement, uiRoot: HTMLElement, params: LaunchParams) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.6;
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;

    this.def = (params.track && trackById(params.track)) || TRACKS[0]!;
    this.track = buildTrack(this.def.layout);
    const found = CARS.findIndex((c) => c.id === params.car);
    this.carIndex = found >= 0 ? found : CARS.findIndex((c) => c.id === 'porsche-911-gt3-rs');

    this.hud = new MiniHud(uiRoot);
    this.debug = new DebugOverlay(uiRoot, params.debug);
    this.toast = document.createElement('div');
    this.toast.style.cssText =
      'position:absolute;left:50%;top:22%;transform:translateX(-50%);font-family:var(--font-display);font-size:26px;' +
      'font-weight:700;font-style:italic;letter-spacing:.06em;color:#fff;text-shadow:0 2px 16px rgba(0,0,0,.7);' +
      'opacity:0;transition:opacity .25s;pointer-events:none;text-align:center';
    uiRoot.appendChild(this.toast);
    this.addHelp(uiRoot);

    this.buildEnvironment();
    this.buildTrackMeshes();
    this.spawnCar(CARS[this.carIndex]!);

    this.timer.connect(document);
    window.addEventListener('resize', () => this.resize());
    this.resize();
  }

  private buildEnvironment(): void {
    const sky = new Sky();
    sky.scale.setScalar(10000);
    const u = sky.material.uniforms;
    u['turbidity']!.value = 5;
    u['rayleigh']!.value = 1.1;
    u['mieCoefficient']!.value = 0.004;
    u['mieDirectionalG']!.value = 0.86;
    const elevation = 38 * (Math.PI / 180);
    const azimuth = 145 * (Math.PI / 180);
    this.sunDir.set(Math.cos(elevation) * Math.sin(azimuth), Math.sin(elevation), Math.cos(elevation) * Math.cos(azimuth));
    u['sunPosition']!.value.copy(this.sunDir);
    this.scene.add(sky);

    const pmrem = new PMREMGenerator(this.renderer);
    const envScene = new Scene();
    const envSky = new Sky();
    envSky.scale.setScalar(1000);
    for (const key of ['turbidity', 'rayleigh', 'mieCoefficient', 'mieDirectionalG']) envSky.material.uniforms[key]!.value = u[key]!.value;
    envSky.material.uniforms['sunPosition']!.value.copy(this.sunDir);
    envScene.add(envSky);
    this.scene.environment = pmrem.fromScene(envScene, 0, 1, 2000).texture;
    this.scene.environmentIntensity = 0.35;
    pmrem.dispose();

    this.scene.fog = new Fog(new Color(0xb9c9da), 400, 3200);
    this.scene.add(new HemisphereLight(0xbfd8ff, 0x3b3a2e, 0.5));
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const cam = this.sun.shadow.camera;
    cam.left = -70;
    cam.right = 70;
    cam.top = 70;
    cam.bottom = -70;
    cam.near = 1;
    cam.far = 400;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.03;
    this.sun.shadow.radius = 3;
    this.scene.add(this.sun, this.sun.target);
  }

  private buildTrackMeshes(): void {
    const t = this.track;
    let minY = Infinity;
    for (let i = 0; i < t.count; i++) minY = Math.min(minY, t.py[i]!);
    const groundY = minY - 0.6;

    const road = new Mesh(buildRoadGeometry(t), new MeshStandardMaterial({ map: makeAsphaltTexture(), roughness: 0.82, metalness: 0 }));
    road.receiveShadow = true;
    const runoff = new Mesh(buildRunoffGeometry(t), new MeshStandardMaterial({ vertexColors: true, roughness: 1 }));
    runoff.receiveShadow = true;
    const curbs = new Mesh(buildCurbGeometry(t), new MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }));
    curbs.receiveShadow = true;
    const walls = new Mesh(buildWallGeometry(t), new MeshStandardMaterial({ color: 0x9aa1a9, roughness: 0.75 }));
    walls.castShadow = true;
    walls.receiveShadow = true;
    const bank = new Mesh(buildEmbankmentGeometry(t, groundY), new MeshStandardMaterial({ vertexColors: true, roughness: 1 }));
    bank.receiveShadow = true;
    const ground = new Mesh(new PlaneGeometry(9000, 9000), new MeshStandardMaterial({ color: 0x2c4720, roughness: 1 }));
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = groundY;
    ground.receiveShadow = true;
    this.scene.add(road, runoff, curbs, walls, bank, ground);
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
      for (const m of this.carView.model.materials) m.dispose();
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
    const model = buildPlaceholderCar(spec, PAINT[spec.id] ?? '#cccccc');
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
      'C 카메라 · [ ] 차량 변경 · T 주행 보조 전환';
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
    this.renderer.setSize(w, h, false);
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
    const env = { track: this.track, gripScale: 1, assists: ASSIST_LEVELS[this.assistLevel]!.assists };
    const { steps, alpha } = this.stepper.advance(dt);
    for (let i = 0; i < steps; i++) {
      this.savePrev();
      v.step(STEP, this.input, env);
      const j = resolveWalls(v, this.track, this.contact);
      if (j > 0) {
        this.shake = Math.max(this.shake, Math.min(1.3, j / (v.params.mass * 5)));
        this.audio?.impact(j / (v.params.mass * 7));
      }
      if (v.landingImpact > 1) this.shake = Math.max(this.shake, Math.min(1, v.landingImpact / 5));
      this.input.shiftUp = false;
      this.input.shiftDown = false;
    }
    this.keyboard.endFrame();
    this.carView.update(v, this.prev, alpha);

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

    const p = this.carView.model.root.position;
    this.sun.position.set(p.x + this.sunDir.x * 200, p.y + this.sunDir.y * 200, p.z + this.sunDir.z * 200);
    this.sun.target.position.copy(p);

    this.renderer.render(this.scene, this.camera);
    this.hud.update(v);
    this.debug.setExtra(`s ${v.q.s.toFixed(0)}m  lat ${v.q.lateral.toFixed(1)}  slip ${(v.bodySlipAngle * 57.3).toFixed(0)}°`);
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
  }
}
