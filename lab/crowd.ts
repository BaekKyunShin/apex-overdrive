import { PerspectiveCamera, Scene, Timer } from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import '../src/ui/styles/fonts';
import { resolveConditions, type TimeOfDay, type Weather } from '../src/data/conditions';
import { CITY_CIRCUIT, CITY_OVERPASS } from '../src/data/tracks/city';
import { RenderPipeline } from '../src/render/core/pipeline';
import { qualitySettings } from '../src/render/core/quality';
import { Environment } from '../src/render/env/environment';
import { LampLights } from '../src/render/track/lampLights';
import { planCity } from '../src/render/track/scenery/cityPlan';
import { CROWD_HYPE } from '../src/render/track/scenery/crowd';
import { STAND, sideStrip, standRows, toWorld } from '../src/render/track/scenery/venueLayout';
import { buildTrackScene } from '../src/render/track/trackScene';
import { Precipitation } from '../src/render/weather/precipitation';
import { buildTrack } from '../src/sim/track/track';

/**
 * 관중 가까이 보기(관중석 앞 트랙에서). URL:
 * &along=<m, 관중석 가운데에서 진행 방향> &dist=<m, 앞벽에서 트랙 쪽> &h=<카메라 높이(관중석 바닥 기준)> &az=<도, 옆으로 돌기>
 * &row=<바라볼 줄> &fov= &hype=<0~1 관중 흥분도> &tod= &weather= &quality= &shade=<아래쪽 최소 밝기> &flood=<밤 투광등>
 */
const params = new URLSearchParams(location.search);
const canvas = document.querySelector<HTMLCanvasElement>('#c')!;
const info = document.querySelector<HTMLDivElement>('#info')!;
const scene = new Scene();
const camera = new PerspectiveCamera(Number(params.get('fov') ?? 40), 1, 0.2, 9000);
const quality = qualitySettings(params.get('quality') ?? 'high');
const pipeline = new RenderPipeline(canvas, scene, camera, quality, { preserveDrawingBuffer: true });
const env = new Environment(scene, pipeline.renderer, quality);
const def = CITY_CIRCUIT;
const track = buildTrack(def.layout);
const seed = 7;
const ts = buildTrackScene(track, def, quality, seed);
scene.add(ts.group);
const lamps = new LampLights(scene, ts.lamps, 4);
const tod = (params.get('tod') as TimeOfDay) ?? 'sunset';
const weather = (params.get('weather') as Weather) ?? 'clear';
const c = resolveConditions(tod, weather);
ts.applyConditions(c);
env.apply(c, pipeline, { bakeProps: ts.bakeProps });
const precip = new Precipitation(scene, quality.maxParticles * 3);
precip.apply(c);
CROWD_HYPE.value = Number(params.get('hype') ?? 0.17);

const crowd = ts.group.getObjectByName('venue:crowd');
const tune = crowd?.userData.tune as { value: { x: number; y: number } } | undefined;
if (tune && params.has('shade')) tune.value.x = Number(params.get('shade'));
if (tune && params.has('flood')) tune.value.y = Number(params.get('flood'));
// &debug=1 빛만(회색 바탕) · 2 바탕색만
if (tune && params.has('debug')) (tune.value as unknown as { w: number }).w = Number(params.get('debug'));

// &notint=1: 윗옷 색 바꾸기를 끈다(스캔 원래 옷).
if (crowd && params.has('notint')) {
  const tint = (crowd as unknown as { geometry: { getAttribute(n: string): { array: Float32Array; needsUpdate: boolean } } }).geometry.getAttribute('aTint');
  for (let i = 3; i < tint.array.length; i += 4) tint.array[i] = 0;
  tint.needsUpdate = true;
}

const plan = planCity(track, def, CITY_OVERPASS, seed, quality.sceneryDensity);
const st = plan.grandstands[Number(params.get('stand') ?? 0)]!;
const f = sideStrip(track, st.index0, st.index1, st.side);
const floor = Math.max(f.y0, f.y1) - 0.06;
const rows = standRows();
const row = rows[Math.min(rows.length - 1, Number(params.get('row') ?? 3))]!;
const along = f.length / 2 + Number(params.get('along') ?? 0);
const dist = Number(params.get('dist') ?? 12);
const az = (Number(params.get('az') ?? 0) * Math.PI) / 180;
const [tx, ty, tz] = toWorld(f, along, floor + row.y + 1.0, (row.z0 + row.z1) / 2);
const [cx, , cz] = toWorld(f, along + Math.sin(az) * dist, 0, STAND.walkway - Math.cos(az) * dist);
camera.position.set(cx, floor + Number(params.get('h') ?? 1), cz);
const controls = new OrbitControls(camera, canvas);
controls.target.set(tx, ty, tz);
controls.update();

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
  precip.update(dt, camera, floor, controls.target.x, controls.target.z);
  pipeline.render(dt);
  const r = pipeline.renderer.info.render;
  info.textContent = `crowd ${crowd?.visible ? 'on' : 'loading'}  hype ${CROWD_HYPE.value.toFixed(2)}  ${tod}/${weather}  draw ${r.calls}  tris ${(r.triangles / 1000).toFixed(0)}k`;
});
// 시험 스크립트용: 흥분도 바꾸기.
Object.assign(window, { __crowdLab: { hype: CROWD_HYPE, tune, scene } });
document.documentElement.dataset.ready = '1';
