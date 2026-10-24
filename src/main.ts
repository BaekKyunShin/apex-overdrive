import './ui/styles/fonts';
import './ui/styles/global.css';
import { App } from './app/App';
import { parseLaunchParams } from './app/launchParams';

const canvas = document.querySelector<HTMLCanvasElement>('#game-canvas')!;
const uiRoot = document.querySelector<HTMLDivElement>('#ui-root')!;
const app = new App(canvas, uiRoot, parseLaunchParams(location.search), location.search);
app.start();
