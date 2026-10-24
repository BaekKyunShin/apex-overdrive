import { CircleGeometry, Color, Mesh, MeshPhysicalMaterial, PerspectiveCamera, PMREMGenerator, Scene, Timer, Vector3 } from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import '../src/ui/styles/fonts';
import { CARS } from '../src/data/cars';
import { resolveConditions, type TimeOfDay, type Weather } from '../src/data/conditions';
import { RenderPipeline } from '../src/render/core/pipeline';
import { qualitySettings } from '../src/render/core/quality';
import { buildCar, type CarModel } from '../src/render/car/buildCar';
import { CAR_MODEL_FITS, DEV_MODEL_FIT } from '../src/render/car/carModels';
import { loadModelCar } from '../src/render/car/modelCar';
import { Environment } from '../src/render/env/environment';

/**
 * 차 디자인 실험실. URL: ?car=<id>&view=3q|front|rear|side|top|low&tod=studio|day|sunset|night&weather=clear|rain…&spin=<km/h>
 * 키: [ ] 차 변경, 1 스튜디오 2 낮 3 노을 4 밤, L 헤드라이트, B 브레이크등, Space 자동 회전.
 * spin: 그 속도로 바퀴를 돌린다(스포크 흐림 확인).
 */
const params = new URLSearchParams(location.search);
const canvas = document.querySelector<HTMLCanvasElement>('#c')!;
const info = document.querySelector<HTMLDivElement>('#info')!;
const scene = new Scene();
const camera = new PerspectiveCamera(32, 1, 0.1, 9000);
const pipeline = new RenderPipeline(canvas, scene, camera, qualitySettings('high'), { preserveDrawingBuffer: true });
const renderer = pipeline.renderer;
const env = new Environment(scene, renderer, qualitySettings('high'));
const controls = new OrbitControls(camera, canvas);
controls.target.set(0, 0.55, 0.15);
controls.enableDamping = true;
controls.maxPolarAngle = Math.PI * 0.495;
controls.minDistance = 3;
controls.maxDistance = 16;

const floor = new Mesh(new CircleGeometry(30, 64), new MeshPhysicalMaterial({ color: 0x1a1c20, roughness: 0.42, metalness: 0, clearcoat: 0.4, clearcoatRoughness: 0.25 }));
floor.rotation.x = -Math.PI / 2;
floor.receiveShadow = true;
scene.add(floor);

let mode: TimeOfDay | 'studio' = (params.get('tod') as TimeOfDay | 'studio') ?? 'studio';
const weather = (params.get('weather') as Weather) ?? 'clear';
let headlights = params.has('lights') ? 1 : 0;
let brake = 0;
let autoRotate = false;
let index = Math.max(0, CARS.findIndex((c) => c.id === (params.get('car') ?? 'porsche-911-gt3-rs')));
let model: CarModel | undefined;
const spinKmh = Number(params.get('spin') ?? 0) || 0;
let wheelAngle = 0;

function applyMode(): void {
  if (mode === 'studio') {
    env.apply(resolveConditions('day', 'clear'), pipeline);
    const pmrem = new PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.03).texture;
    scene.environmentIntensity = 1.1;
    scene.background = new Color(0x0d0f14);
    env.sky.mesh.visible = false;
    env.sun.intensity = 2.2;
    env.hemi.intensity = 0.25;
    env.fog.density = 0.0;
    pipeline.finish.exposure = 1.0;
    pipeline.bloom.intensity = 0.4;
    (floor.material as MeshPhysicalMaterial).color.set(0x15171b);
  } else {
    scene.background = null;
    env.sky.mesh.visible = true;
    env.apply(resolveConditions(mode, weather), pipeline);
    (floor.material as MeshPhysicalMaterial).color.set(0x2a2c30);
  }
}

function setCar(i: number): void {
  index = (i + CARS.length) % CARS.length;
  if (model) {
    scene.remove(model.root);
    model.dispose();
  }
  const fit = params.get('model') === 'dev' ? DEV_MODEL_FIT : params.get('model') === 'real' ? CAR_MODEL_FITS[CARS[index]!.id] : undefined;
  if (fit) {
    model = undefined;
    void loadModelCar(CARS[index]!, fit, params.has('paint') ? parseInt(params.get('paint')!, 16) : undefined).then((m) => {
      model = m;
      scene.add(m.root);
    });
    return;
  }
  model = buildCar(CARS[index]!);
  scene.add(model.root);
}

function setView(view: string): void {
  const views: Record<string, [number, number, number]> = {
    '3q': [4.6, 1.55, 5.6],
    front: [0, 1.0, 7.4],
    rear: [0, 1.2, -7.4],
    rear3q: [-4.8, 1.6, -5.4],
    side: [7.4, 0.9, 0.2],
    top: [0.01, 9, 0.2],
    low: [3.6, 0.45, 4.8],
    chase: [0, 2.05, -6.6],
  };
  const v = views[view] ?? views['3q']!;
  camera.position.set(...v);
  controls.update();
}

window.addEventListener('keydown', (e) => {
  if (e.code === 'BracketRight') setCar(index + 1);
  if (e.code === 'BracketLeft') setCar(index - 1);
  if (e.code === 'Digit1') mode = 'studio';
  if (e.code === 'Digit2') mode = 'day';
  if (e.code === 'Digit3') mode = 'sunset';
  if (e.code === 'Digit4') mode = 'night';
  if (e.code.startsWith('Digit')) applyMode();
  if (e.code === 'KeyL') headlights = headlights ? 0 : 1;
  if (e.code === 'KeyB') brake = brake ? 0 : 1;
  if (e.code === 'Space') autoRotate = !autoRotate;
});

function resize(): void {
  const w = window.innerWidth;
  const h = window.innerHeight;
  pipeline.setSize(w, h);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);

setCar(index);
applyMode();
resize();
setView(params.get('view') ?? '3q');
const timer = new Timer();
timer.connect(document);
const focus = new Vector3();
renderer.setAnimationLoop((t) => {
  timer.update(t);
  const dt = Math.min(timer.getDelta(), 0.1);
  controls.autoRotate = autoRotate;
  controls.update(dt);
  model?.setLights({ headlights, brake, reverse: 0, drl: 1 });
  if (spinKmh) {
    const rate = spinKmh / 3.6 / CARS[index]!.dims.wheelRadius;
    wheelAngle += rate * dt;
    model?.updateWheels([wheelAngle, wheelAngle, wheelAngle, wheelAngle], [0, 0, 0, 0], [0, 0, 0, 0], [rate, rate, rate, rate]);
  }
  env.update(dt, focus, camera);
  pipeline.render(dt);
  const c = CARS[index]!;
  info.textContent = `${c.brand} ${c.model}  [${mode}]  draw ${renderer.info.render.calls}  tris ${(renderer.info.render.triangles / 1000).toFixed(0)}k`;
});
document.documentElement.dataset.ready = '1';
