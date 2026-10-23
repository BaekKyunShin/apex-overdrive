import './ui/styles/fonts';
import './ui/styles/global.css';
import { Game } from './app/Game';
import { parseLaunchParams } from './app/launchParams';

const canvas = document.querySelector<HTMLCanvasElement>('#game-canvas')!;
const uiRoot = document.querySelector<HTMLDivElement>('#ui-root')!;
const game = new Game(canvas, uiRoot, parseLaunchParams(location.search));
game.start();
