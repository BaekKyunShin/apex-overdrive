import { PerspectiveCamera, Scene, Timer, Vector3 } from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import '../src/ui/styles/fonts';
import { CARS } from '../src/data/cars';
import { resolveConditions, type TimeOfDay, type Weather } from '../src/data/conditions';
import { trackById, TRACKS } from '../src/data/tracks';
import { buildCar } from '../src/render/car/buildCar';
import { RenderPipeline } from '../src/render/core/pipeline';
import { qualitySettings } from '../src/render/core/quality';
import { Environment } from '../src/render/env/environment';
import { LampLights } from '../src/render/track/lampLights';
import { Precipitation } from '../src/render/weather/precipitation';
import { buildTrackScene } from '../src/render/track/trackScene';
import { buildTrack } from '../src/sim/track/track';

/**
 * 트랙·도시 둘러보기. URL: ?track=city&s=<진행거리>&lat=<횡>&h=<높이>&back=<뒤 거리>&yaw=<도>&tod=&weather=&car=1
 * 또는 &top=1(위에서 내려다보기). 마우스로 회전·확대.
 */
const params = new URLSearchParams(location.search);
const canvas = document.querySelector<HTMLCanvasElement>('#c')!;
const info = document.querySelector<HTMLDivElement>('#info')!;
const scene = new Scene();
const camera = new PerspectiveCamera(60, 1, 0.2, 9000);
const quality = qualitySettings(params.get('quality') ?? 'high');
const pipeline = new RenderPipeline(canvas, scene, camera, quality, { preserveDrawingBuffer: true });
const env = new Environment(scene, pipeline.renderer, quality);
const def = trackById(params.get('track') ?? 'city') ?? TRACKS[0]!;
const track = buildTrack(def.layout);
const ts = buildTrackScene(track, def, quality, Number(params.get('seed') ?? 7));
scene.add(ts.group);
const lamps = new LampLights(scene, ts.lamps, 4);
const tod = (params.get('tod') as TimeOfDay) ?? 'day';
const weather = (params.get('weather') as Weather) ?? 'clear';
const c = resolveConditions(tod, weather);
ts.applyConditions(c);
env.apply(c, pipeline, { bakeProps: ts.bakeProps });
const precip = new Precipitation(scene, quality.maxParticles * 3);
precip.apply(c);

const s = Number(params.get('s') ?? def.startS);
const i = Math.round(s / track.spacing) % track.count;
const at = (lat: number, up: number, along: number) =>
  new Vector3(
    track.px[i]! + track.lx[i]! * lat + track.tx[i]! * along,
    track.py[i]! + up,
    track.pz[i]! + track.lz[i]! * lat + track.tz[i]! * along,
  );
if (params.has('car')) {
  const model = buildCar(CARS.find((x) => x.id === 'porsche-911-gt3-rs')!);
  model.root.position.copy(at(0, 0, 0));
  model.root.rotation.y = Math.atan2(track.tx[i]!, track.tz[i]!);
  model.setLights({ headlights: c.headlights ? 1 : 0, brake: 0, reverse: 0, drl: 1 });
  scene.add(model.root);
}
const controls = new OrbitControls(camera, canvas);
if (params.has('top')) {
  camera.position.set(380, 1800, 80);
  controls.target.set(380, 0, 70);
} else {
  const lat = Number(params.get('lat') ?? 0);
  const h = Number(params.get('h') ?? 2.2);
  const back = Number(params.get('back') ?? 8);
  camera.position.copy(at(lat, h, -back));
  const tlat = params.has('tlat') ? Number(params.get('tlat')) : lat * 0.5;
  const ahead = Number(params.get('ahead') ?? 25);
  controls.target.copy(at(tlat, Number(params.get('th') ?? 1.2), ahead));
}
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
  precip.update(dt, camera, track.py[i]!, controls.target.x, controls.target.z);
  pipeline.render(dt);
  const r = pipeline.renderer.info.render;
  info.textContent = `${def.name.en}  ${tod}/${weather}  draw ${r.calls}  tris ${(r.triangles / 1000).toFixed(0)}k`;
});
document.documentElement.dataset.ready = '1';
(window as unknown as { __lab: unknown }).__lab = { scene, track, ts };
