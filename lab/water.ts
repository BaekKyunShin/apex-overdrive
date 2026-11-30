import { PerspectiveCamera, Scene, Timer, Vector3 } from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import '../src/ui/styles/fonts';
import { CARS } from '../src/data/cars';
import { resolveConditions, TIMES_OF_DAY, WEATHERS, type Conditions, type TimeOfDay, type Weather } from '../src/data/conditions';
import { CITY_OVERPASS } from '../src/data/tracks/city';
import { trackById, TRACKS } from '../src/data/tracks';
import { buildCar } from '../src/render/car/buildCar';
import { GLOBAL_UNIFORMS } from '../src/render/core/materialPatch';
import { RenderPipeline } from '../src/render/core/pipeline';
import { QUALITY_LEVELS, qualitySettings } from '../src/render/core/quality';
import { Environment, sunDirection } from '../src/render/env/environment';
import { LampLights } from '../src/render/track/lampLights';
import { planCity } from '../src/render/track/scenery/cityPlan';
import { buildTrackScene } from '../src/render/track/trackScene';
import { Precipitation } from '../src/render/weather/precipitation';
import { buildTrack } from '../src/sim/track/track';

/**
 * 바다 확인 페이지. URL: ?track=city&tod=day&weather=clear&quality=high&view=driver&t=<고정 시간(초)>&car=1&clean=1
 * 고정 시점 6개(운전자 눈높이·추적 카메라·안벽 근접·바다 전체·노을 역광·밤 해안), 시간대·날씨 버튼, 시간 정지/재생, 품질 전환.
 * 스크린샷 스크립트는 window.__water로 조작한다(setView·setConditions·setTime·pause).
 */
const params = new URLSearchParams(location.search);
if (params.has('clean')) document.body.classList.add('clean');
const canvas = document.querySelector<HTMLCanvasElement>('#c')!;
const info = document.querySelector<HTMLDivElement>('#info')!;
const panel = document.querySelector<HTMLDivElement>('#panel')!;
const scene = new Scene();
const camera = new PerspectiveCamera(Number(params.get('fov') ?? 60), 1, 0.2, 9000);
const quality = qualitySettings(params.get('quality') ?? 'high');
const pipeline = new RenderPipeline(canvas, scene, camera, quality, { preserveDrawingBuffer: true });
const env = new Environment(scene, pipeline.renderer, quality);
const def = trackById(params.get('track') ?? 'city') ?? TRACKS[0]!;
const track = buildTrack(def.layout);
const seed = Number(params.get('seed') ?? 7);
const ts = buildTrackScene(track, def, quality, seed);
scene.add(ts.group);
const lamps = new LampLights(scene, ts.lamps, 4);
const precip = new Precipitation(scene, quality.maxParticles * 3);

let tod = (params.get('tod') as TimeOfDay) ?? 'day';
let weather = (params.get('weather') as Weather) ?? 'clear';
let c: Conditions = resolveConditions(tod, weather);
function applyConditions(): void {
  c = resolveConditions(tod, weather);
  ts.applyConditions(c);
  env.apply(c, pipeline, { bakeProps: ts.bakeProps });
  precip.apply(c);
  car?.setLights({ headlights: c.headlights ? 1 : 0, brake: 0, reverse: 0, drl: 1 });
  refreshPanel();
}

// ── 항구 구간 찾기: 해안선에 가장 가깝고 해안선과 나란한 트랙 샘플 ──
const plan = def.theme === 'city' ? planCity(track, def, CITY_OVERPASS, seed, quality.sceneryDensity) : undefined;
const edge = plan?.seaEdge ?? [];
const shoreZ = (x: number): number => {
  if (edge.length === 0) return -1e9;
  if (x <= edge[0]![0]) return edge[0]![1];
  for (let k = 1; k < edge.length; k++) {
    const [x1, z1] = edge[k]!;
    if (x <= x1) {
      const [x0, z0] = edge[k - 1]!;
      return z0 + ((z1 - z0) * (x - x0)) / (x1 - x0);
    }
  }
  return edge[edge.length - 1]![1];
};
let harbor = Math.round(def.startS / track.spacing) % track.count;
{
  let best = Infinity;
  for (let i = 0; i < track.count; i++) {
    if (Math.abs(track.tx[i]!) < 0.92) continue;
    const d = track.pz[i]! - shoreZ(track.px[i]!);
    if (d < best) {
      best = d;
      harbor = i;
    }
  }
}
if (params.has('s')) harbor = Math.round(Number(params.get('s')) / track.spacing) % track.count;
const hi = harbor;
const P = new Vector3(track.px[hi]!, track.py[hi]!, track.pz[hi]!);
const fwd = new Vector3(track.tx[hi]!, 0, track.tz[hi]!).normalize();
const left = new Vector3(track.lx[hi]!, 0, track.lz[hi]!).normalize();
/** 바다 쪽 옆 방향(바다는 z가 작은 쪽). */
const seaSide = left.z < 0 ? left.clone() : left.clone().negate();
const turn = (v: Vector3, toward: Vector3, deg: number): Vector3 => {
  const a = (deg * Math.PI) / 180;
  return v.clone().multiplyScalar(Math.cos(a)).addScaledVector(toward, Math.sin(a)).normalize();
};
const hw = track.halfWidth[hi]!;
const shoreAtP = shoreZ(P.x);
const SEA_LEVEL = -1.2;
/** 해안선 위 점(트랙 샘플과 같은 x). */
const quayPoint = new Vector3(P.x, Math.max(0.2, P.y), shoreAtP);

interface View {
  label: string;
  pos: Vector3;
  target: Vector3;
  tod?: TimeOfDay;
  /** 세로 시야각(도). 없으면 기본(URL fov 또는 60). */
  fov?: number;
}
function views(): Record<string, View> {
  const eyeDriver = P.clone().addScaledVector(seaSide, hw * 0.45).setY(P.y + 1.2);
  const chasePos = P.clone().addScaledVector(fwd, -5.6).addScaledVector(seaSide, hw * 0.3).setY(P.y + 1.7 + 0.6);
  const dChase = turn(fwd, seaSide, 18);
  const sun = sunDirection(resolveConditions('sunset', weather).sunElevationDeg, resolveConditions('sunset', weather).sunAzimuthDeg);
  const sunFlat = new Vector3(sun.x, 0, sun.z).normalize();
  const nightPos = quayPoint.clone().addScaledVector(seaSide, -2).setY(quayPoint.y + 2.2);
  const dNight = turn(fwd.clone().negate(), seaSide, 28);
  // 안벽 위(해안선에서 1m 안쪽) 서서 보는 눈높이 1.6m.
  const quayEye = quayPoint.clone().addScaledVector(seaSide, -1).setY(quayPoint.y + 1.6);
  const dQuay = turn(fwd, seaSide, 38);
  return {
    driver: { label: '운전자 1.2m', pos: eyeDriver, target: eyeDriver.clone().addScaledVector(turn(fwd, seaSide, 45), 60).setY(P.y + 0.2) },
    chase: { label: '추적 카메라', pos: chasePos, target: chasePos.clone().addScaledVector(dChase, 40).setY(P.y + 0.4) },
    // 배에서 보듯 물 위 1.4m, 안벽에서 7m 떨어져 비스듬히: 벽면·젖은 선·이끼 띠·물거품.
    quay: {
      label: '안벽 근접',
      pos: quayPoint.clone().addScaledVector(seaSide, 7).addScaledVector(fwd, -4).setY(SEA_LEVEL + 1.4),
      target: quayPoint.clone().addScaledVector(fwd, 10).addScaledVector(seaSide, 0.5).setY(SEA_LEVEL + 0.4),
    },
    promenade: { label: '산책로', pos: quayEye, target: quayEye.clone().addScaledVector(dQuay, 18).setY(-1.6) },
    overview: {
      label: '바다 전체',
      pos: P.clone().addScaledVector(seaSide, -40).setY(P.y + 42),
      target: P.clone().addScaledVector(seaSide, 420).setY(-1.2),
    },
    sunset: {
      label: '노을 역광',
      pos: quayEye.clone(),
      target: quayEye.clone().addScaledVector(sunFlat, 200).setY(-3),
      tod: 'sunset',
    },
    night: { label: '밤 해안', pos: nightPos, target: nightPos.clone().addScaledVector(dNight, 80).setY(-2), tod: 'night' },
    // 만 건너편 먼 스카이라인(2.6~3.4km)을 산책로에서 조금 당겨 본다(시야 28°).
    skyline: { label: '건너편 스카이라인', pos: quayEye.clone(), target: quayEye.clone().addScaledVector(seaSide, 1000).setY(60), fov: 28 },
  };
}
let view = params.get('view') ?? 'driver';
const controls = new OrbitControls(camera, canvas);
function setView(name: string): void {
  const v = views()[name];
  if (!v) return;
  view = name;
  camera.fov = v.fov ?? Number(params.get('fov') ?? 60);
  camera.updateProjectionMatrix();
  camera.position.copy(v.pos);
  controls.target.copy(v.target);
  controls.update();
  if (v.tod && v.tod !== tod) {
    tod = v.tod;
    applyConditions();
  }
  refreshPanel();
}

// 차(반사 확인용): &car=1
let car: ReturnType<typeof buildCar> | undefined;
if (params.has('car')) {
  car = buildCar(CARS.find((x) => x.id === 'porsche-911-gt3-rs')!);
  const at = P.clone().addScaledVector(seaSide, hw * 0.45).addScaledVector(fwd, 9);
  car.root.position.copy(at);
  car.root.rotation.y = Math.atan2(fwd.x, fwd.z);
  scene.add(car.root);
}

// ── 시간 ──
let paused = params.has('t');
if (params.has('t')) GLOBAL_UNIFORMS.uTime.value = Number(params.get('t'));

// ── 버튼 ──
function button(row: HTMLDivElement, label: string, on: () => boolean, click: () => void): void {
  const b = document.createElement('button');
  b.textContent = label;
  b.addEventListener('click', click);
  (b as HTMLButtonElement & { isOn?: () => boolean }).isOn = on;
  row.appendChild(b);
}
function row(): HTMLDivElement {
  const r = document.createElement('div');
  panel.appendChild(r);
  return r;
}
const rTod = row();
const TOD_LABEL: Record<TimeOfDay, string> = { day: '낮', sunset: '노을', night: '밤' };
const WEATHER_LABEL: Record<Weather, string> = { clear: '맑음', rain: '비', fog: '안개', snow: '눈' };
for (const t of TIMES_OF_DAY) button(rTod, TOD_LABEL[t], () => tod === t, () => ((tod = t), applyConditions()));
const rWeather = row();
for (const w of WEATHERS) button(rWeather, WEATHER_LABEL[w], () => weather === w, () => ((weather = w), applyConditions()));
const rView = row();
for (const [k, v] of Object.entries(views())) button(rView, v.label, () => view === k, () => setView(k));
const rMisc = row();
button(rMisc, '정지', () => paused, () => ((paused = !paused), refreshPanel()));
for (const q of QUALITY_LEVELS) {
  button(rMisc, q, () => quality.level === q, () => {
    params.set('quality', q);
    params.set('view', view);
    params.set('tod', tod);
    params.set('weather', weather);
    location.search = params.toString();
  });
}
function refreshPanel(): void {
  panel.querySelectorAll('button').forEach((b) => {
    const on = (b as HTMLButtonElement & { isOn?: () => boolean }).isOn?.() ?? false;
    b.classList.toggle('on', on);
  });
}

applyConditions();
setView(view);

function resize(): void {
  pipeline.setSize(window.innerWidth, window.innerHeight);
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();
const timer = new Timer();
timer.connect(document);
const frameMs: number[] = [];
let last = performance.now();
pipeline.renderer.setAnimationLoop((t) => {
  timer.update(t);
  const now = performance.now();
  frameMs.push(now - last);
  last = now;
  if (frameMs.length > 240) frameMs.shift();
  const dt = Math.min(timer.getDelta(), 0.1);
  const step = paused ? 0 : dt;
  controls.update();
  env.update(step, controls.target, camera);
  lamps.update(controls.target.x, controls.target.z, c.streetLights);
  precip.update(step, camera, P.y, controls.target.x, controls.target.z);
  pipeline.render(step);
  const r = pipeline.renderer.info.render;
  const avg = frameMs.reduce((s, v) => s + v, 0) / Math.max(1, frameMs.length);
  info.textContent = `${def.name.en}  ${tod}/${weather}  ${quality.level}  view ${view}  t ${GLOBAL_UNIFORMS.uTime.value.toFixed(2)}${paused ? ' (정지)' : ''}\ndraw ${r.calls}  tris ${(r.triangles / 1000).toFixed(0)}k  ${avg.toFixed(1)}ms  s ${(hi * track.spacing).toFixed(0)}`;
});
document.documentElement.dataset.ready = '1';
(window as unknown as { __water: unknown }).__water = {
  scene,
  camera,
  controls,
  pipeline,
  setView,
  setConditions(t: TimeOfDay, w: Weather) {
    tod = t;
    weather = w;
    applyConditions();
  },
  setTime(s: number) {
    GLOBAL_UNIFORMS.uTime.value = s;
  },
  pause(p: boolean) {
    paused = p;
    refreshPanel();
  },
  frameTimes: () => frameMs.slice(),
  plan,
  track,
  harbor: { i: hi, P, fwd, seaSide, shoreAtP },
};
