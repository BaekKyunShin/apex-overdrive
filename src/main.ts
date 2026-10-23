import './ui/styles/fonts';
import './ui/styles/global.css';
import { ACESFilmicToneMapping, Color, Scene, PerspectiveCamera, Timer, WebGLRenderer } from 'three';
import { parseLaunchParams } from './app/launchParams';
import { DebugOverlay } from './app/DebugOverlay';

const params = parseLaunchParams(location.search);
const canvas = document.querySelector<HTMLCanvasElement>('#game-canvas')!;
const uiRoot = document.querySelector<HTMLDivElement>('#ui-root')!;

const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.toneMapping = ACESFilmicToneMapping;
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));

const scene = new Scene();
scene.background = new Color('#05070b');
const camera = new PerspectiveCamera(60, 1, 0.1, 5000);

function resize(): void {
  const w = window.innerWidth;
  const h = window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

const debug = new DebugOverlay(uiRoot, params.debug);
const timer = new Timer();
timer.connect(document);

renderer.setAnimationLoop((time) => {
  timer.update(time);
  renderer.render(scene, camera);
  debug.update(timer.getDelta(), renderer);
});

document.documentElement.dataset.ready = '1';
