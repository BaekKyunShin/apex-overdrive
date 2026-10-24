import { PerspectiveCamera, Scene, Timer, Vector3 } from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import '../src/ui/styles/fonts';
import { resolveConditions, type TimeOfDay, type Weather } from '../src/data/conditions';
import { CITY_CIRCUIT, CITY_OVERPASS } from '../src/data/tracks/city';
import { RenderPipeline } from '../src/render/core/pipeline';
import { qualitySettings } from '../src/render/core/quality';
import { Environment } from '../src/render/env/environment';
import { LampLights } from '../src/render/track/lampLights';
import { FACADES, facadeFor } from '../src/render/track/scenery/buildingMaterial';
import { planCity } from '../src/render/track/scenery/cityPlan';
import { massBlocks } from '../src/render/track/scenery/massing';
import { GLASS_TYPES, windowSpec } from '../src/render/track/scenery/windowRooms';
import { buildTrackScene } from '../src/render/track/trackScene';
import { Precipitation } from '../src/render/weather/precipitation';
import { buildTrack } from '../src/sim/track/track';

/**
 * 건물 외벽 가까이 보기(유리·실내 매핑 확인). URL:
 * ?s=<진행거리>&side=<1 왼쪽 | -1 오른쪽>(그 지점에서 가장 가까운 건물의 트랙 쪽 벽) 또는 ?b=<덩어리 번호>
 * &dist=<벽에서 m>&h=<카메라 높이>&th=<볼 높이>&off=<벽 따라 옆으로 m>&tod=&weather=&fov=&quality=
 */
const params = new URLSearchParams(location.search);
const canvas = document.querySelector<HTMLCanvasElement>('#c')!;
const info = document.querySelector<HTMLDivElement>('#info')!;
const scene = new Scene();
const camera = new PerspectiveCamera(Number(params.get('fov') ?? 60), 1, 0.2, 9000);
const quality = qualitySettings(params.get('quality') ?? 'high');
const pipeline = new RenderPipeline(canvas, scene, camera, quality, { preserveDrawingBuffer: true });
const env = new Environment(scene, pipeline.renderer, quality);
const def = CITY_CIRCUIT;
const track = buildTrack(def.layout);
const seed = 7;
const ts = buildTrackScene(track, def, quality, seed);
scene.add(ts.group);
const lamps = new LampLights(scene, ts.lamps, 4);
const tod = (params.get('tod') as TimeOfDay) ?? 'day';
const weather = (params.get('weather') as Weather) ?? 'clear';
const c = resolveConditions(tod, weather);
ts.applyConditions(c);
env.apply(c, pipeline, { bakeProps: ts.bakeProps });
const precip = new Precipitation(scene, quality.maxParticles * 3);
precip.apply(c);
// 창 밝기 조절값 바로 바꿔 보기: &look=interiorDay,nightGain,fixtureGain,dayLights,coverDay,coverGlow,farGlow,oppGlow
const look = params.get('look')?.split(',').map(Number);
if (look?.length === 8) {
  ts.group.traverse((o) => {
    const m = (o as { material?: { userData?: { windowLook?: { uWinLook0: { value: { set(...v: number[]): void } }; uWinLook1: { value: { set(...v: number[]): void } } } } } }).material;
    const u = m?.userData?.windowLook;
    if (!u) return;
    u.uWinLook0.value.set(look[0]!, look[1]!, look[2]!, look[3]!);
    u.uWinLook1.value.set(look[4]!, look[5]!, look[6]!, look[7]!);
  });
}

const plan = planCity(track, def, CITY_OVERPASS, seed, quality.sceneryDensity);
const blocks = massBlocks(plan.buildings);
const i = Math.round(Number(params.get('s') ?? def.startS + 400) / track.spacing) % track.count;
const P = new Vector3(track.px[i]!, track.py[i]!, track.pz[i]!);
const side = Number(params.get('side') ?? 1);
let bi = Number(params.get('b') ?? -1);
if (bi < 0) {
  let best = Infinity;
  blocks.forEach((b, k) => {
    if (b.base !== 0) return;
    const lat = (b.x - P.x) * track.lx[i]! + (b.z - P.z) * track.lz[i]!;
    if (Math.sign(lat) !== Math.sign(side)) return;
    const d = Math.hypot(b.x - P.x, b.z - P.z);
    if (d < best) {
      best = d;
      bi = k;
    }
  });
}
const b = blocks[Math.max(0, bi)]!;
// 덩어리 로컬 축: x = (cos, 0, -sin), z = (sin, 0, cos). 트랙 점 쪽을 보는 면을 고른다.
const ax = new Vector3(Math.cos(b.yaw), 0, -Math.sin(b.yaw));
const az = new Vector3(Math.sin(b.yaw), 0, Math.cos(b.yaw));
const toP = new Vector3(P.x - b.x, 0, P.z - b.z);
const faces = [
  { n: ax.clone(), half: b.w / 2, t: az.clone() },
  { n: ax.clone().negate(), half: b.w / 2, t: az.clone() },
  { n: az.clone(), half: b.d / 2, t: ax.clone() },
  { n: az.clone().negate(), half: b.d / 2, t: ax.clone() },
];
faces.sort((f1, f2) => f2.n.dot(toP) - f1.n.dot(toP));
const face = faces[Number(params.get('face') ?? 0)] ?? faces[0]!;
const center = new Vector3(b.x, b.y, b.z).addScaledVector(face.n, face.half);
const dist = Number(params.get('dist') ?? 15);
const off = Number(params.get('off') ?? 0);
camera.position.copy(center).addScaledVector(face.n, dist).addScaledVector(face.t, off);
camera.position.y = b.y + 0.6 + Number(params.get('h') ?? 1.7);
const controls = new OrbitControls(camera, canvas);
controls.target.copy(center).addScaledVector(face.t, off * Number(params.get('lookOff') ?? 0.3));
controls.target.y = b.y + Number(params.get('th') ?? 12);
controls.update();

const facadeKey = FACADES[b.facade ? FACADES.findIndex((f) => f.key === b.facade) : facadeFor(b.style, b.seed)]?.key ?? '?';
const spec = windowSpec(b.style, b.seed, facadeKey);

function resize(): void {
  pipeline.setSize(window.innerWidth, window.innerHeight);
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();
const timer = new Timer();
timer.connect(document);
pipeline.renderer.setAnimationLoop((t) => {
  timer.update(t);
  const dt = Math.min(timer.getDelta(), 0.1);
  controls.update();
  env.update(dt, controls.target, camera);
  lamps.update(controls.target.x, controls.target.z, c.streetLights);
  precip.update(dt, camera, b.y, controls.target.x, controls.target.z);
  pipeline.render(dt);
  const r = pipeline.renderer.info.render;
  info.textContent = `block ${bi}/${blocks.length} style ${b.style} facade ${facadeKey} glass ${GLASS_TYPES[spec.glass]!.key} ${spec.kind ? 'home' : 'office'}  ${tod}/${weather}  draw ${r.calls}  tris ${(r.triangles / 1000).toFixed(0)}k`;
});
document.documentElement.dataset.ready = '1';
(window as unknown as { __lab: unknown }).__lab = { scene, track, ts, camera, controls };
