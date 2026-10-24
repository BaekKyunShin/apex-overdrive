import { Mesh, PerspectiveCamera, PlaneGeometry, Scene, Timer } from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { resolveConditions, type TimeOfDay, type Weather } from '../src/data/conditions';
import { RenderPipeline } from '../src/render/core/pipeline';
import { qualitySettings } from '../src/render/core/quality';
import { Environment } from '../src/render/env/environment';
import type { PropKind, PropSpot } from '../src/render/track/scenery/propsPlan';
import { buildStreetProps } from '../src/render/track/scenery/streetProps';
import { createPavementMaterial } from '../src/render/track/terrain';

/**
 * 보도 소품 전시장: 종류·변형마다 한 줄로 세워 가까이서 본다(+Z가 카메라 쪽).
 * URL: ?tod=day|sunset|night&weather=clear|rain|fog|snow&x=<카메라 x>&d=<거리>&h=<높이>&tx=<볼 x>&th=<볼 높이>
 */
const params = new URLSearchParams(location.search);
const canvas = document.querySelector<HTMLCanvasElement>('#c')!;
const info = document.querySelector<HTMLDivElement>('#info')!;
const scene = new Scene();
const camera = new PerspectiveCamera(50, 1, 0.1, 4000);
const quality = qualitySettings(params.get('quality') ?? 'high');
const pipeline = new RenderPipeline(canvas, scene, camera, quality, { preserveDrawingBuffer: true });
const env = new Environment(scene, pipeline.renderer, quality);
const tod = (params.get('tod') as TimeOfDay) ?? 'day';
const weather = (params.get('weather') as Weather) ?? 'clear';
const c = resolveConditions(tod, weather);
env.apply(c, pipeline);

const ground = new Mesh(new PlaneGeometry(400, 400).rotateX(-Math.PI / 2), createPavementMaterial());
ground.receiveShadow = true;
scene.add(ground);

const row: [PropKind, number][] = [
  ['trafficLight', 0],
  ['sign', 0],
  ['lamp', 0],
  ['bench', 0],
  ['planter', 0],
  ['planter', 1],
  ['planter', 2],
  ['hydrant', 0],
  ['hydrant', 1],
  ['bin', 0],
  ['bollard', 0],
  ['trafficLight', 1],
];
const gap: Partial<Record<PropKind, number>> = { trafficLight: 3, bench: 3.2, sign: 1.6, planter: 1.8, lamp: 1.6 };
let x = 0;
const spots: PropSpot[] = row.map(([kind, variant]) => {
  x += gap[kind] ?? 1.2;
  const s: PropSpot = { kind, variant, x, y: 0, z: 0, yaw: 0, index: 0, side: 1 };
  x += gap[kind] ?? 1.2;
  return s;
});
const props = buildStreetProps(spots);
props.applyConditions(c);
scene.add(props.group);

const tx = Number(params.get('tx') ?? x / 2);
camera.position.set(Number(params.get('x') ?? tx), Number(params.get('h') ?? 1.7), Number(params.get('d') ?? 9));
const controls = new OrbitControls(camera, canvas);
controls.target.set(tx, Number(params.get('th') ?? 1.0), 0);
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
  pipeline.render(dt);
  const r = pipeline.renderer.info.render;
  info.textContent = `props  ${tod}/${weather}  draw ${r.calls}  tris ${(r.triangles / 1000).toFixed(0)}k`;
});
void props.ready.then(() => (document.documentElement.dataset.ready = '1'));
