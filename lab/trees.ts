import { PerspectiveCamera, Scene, Timer, Vector3 } from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import '../src/ui/styles/fonts';
import { resolveConditions, type TimeOfDay, type Weather } from '../src/data/conditions';
import { CITY_CIRCUIT, CITY_OVERPASS } from '../src/data/tracks/city';
import { RenderPipeline } from '../src/render/core/pipeline';
import { qualitySettings } from '../src/render/core/quality';
import { Environment } from '../src/render/env/environment';
import { LampLights } from '../src/render/track/lampLights';
import { planCity } from '../src/render/track/scenery/cityPlan';
import { treeInstances, TREE_ATLAS } from '../src/render/track/scenery/trees';
import { buildTrackScene } from '../src/render/track/trackScene';
import { Precipitation } from '../src/render/weather/precipitation';
import { buildTrack } from '../src/sim/track/track';

/**
 * 가로수 가까이 보기. URL: ?tree=<번호> 또는 ?s=<진행거리>(가장 가까운 나무)
 * &dist=<m>&az=<도, 0 = 나무에서 도로 쪽>&h=<카메라 높이>&th=<볼 높이>&fov=&tod=&weather=&quality=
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

// 조명 조정값 바로 바꿔 보기: &ao=최소,곡선,직사광비율 &wrap= &trans=
const tune = ts.group.getObjectByName('street-trees')?.userData.tune as
  | { uTreeAo: { value: { set(x: number, y: number, z: number, w: number): void } }; uTreeWrap: { value: number }; uTreeTrans: { value: number } }
  | undefined;
if (tune) {
  const ao = params.get('ao')?.split(',').map(Number);
  if (ao?.length === 3) tune.uTreeAo.value.set(ao[0]!, ao[1]!, ao[2]!, 0);
  if (params.has('wrap')) tune.uTreeWrap.value = Number(params.get('wrap'));
  if (params.has('trans')) tune.uTreeTrans.value = Number(params.get('trans'));
}

const plan = planCity(track, def, CITY_OVERPASS, seed, quality.sceneryDensity);
const trees = treeInstances(plan.trees, TREE_ATLAS);
const nearestSample = (x: number, z: number): number => {
  let best = Infinity;
  let bi = 0;
  for (let i = 0; i < track.count; i++) {
    const d = (track.px[i]! - x) ** 2 + (track.pz[i]! - z) ** 2;
    if (d < best) {
      best = d;
      bi = i;
    }
  }
  return bi;
};
let ti = Number(params.get('tree') ?? -1);
if (ti < 0) {
  const i = Math.round(Number(params.get('s') ?? def.startS) / track.spacing) % track.count;
  let best = Infinity;
  trees.forEach((t, k) => {
    const d = (t.x - track.px[i]!) ** 2 + (t.z - track.pz[i]!) ** 2;
    if (d < best) {
      best = d;
      ti = k;
    }
  });
}
const tree = trees[Math.max(0, ti)]!;
const road = nearestSample(tree.x, tree.z);
const toRoad = new Vector3(track.px[road]! - tree.x, 0, track.pz[road]! - tree.z).normalize();
const az = (Number(params.get('az') ?? 0) * Math.PI) / 180;
const dir = new Vector3(toRoad.x * Math.cos(az) + toRoad.z * Math.sin(az), 0, -toRoad.x * Math.sin(az) + toRoad.z * Math.cos(az));
const dist = Number(params.get('dist') ?? 12);
camera.position.set(tree.x + dir.x * dist, tree.y + Number(params.get('h') ?? 1.7), tree.z + dir.z * dist);
const controls = new OrbitControls(camera, canvas);
controls.target.set(tree.x, tree.y + Number(params.get('th') ?? tree.height * 0.5), tree.z);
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
  precip.update(dt, camera, tree.y, controls.target.x, controls.target.z);
  pipeline.render(dt);
  const r = pipeline.renderer.info.render;
  info.textContent = `tree ${ti}/${trees.length} ${TREE_ATLAS.species[tree.species]!.key} h ${tree.height.toFixed(1)}m  ${tod}/${weather}  draw ${r.calls}  tris ${(r.triangles / 1000).toFixed(0)}k`;
});
document.documentElement.dataset.ready = '1';
