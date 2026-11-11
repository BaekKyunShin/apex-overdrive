import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SaveStore } from '../../save/store';
import '../hud/hud.css';
import './menu.css';
import { Menu, type MenuHandlers } from './Menu';

const noop: MenuHandlers = {
  preview: () => {},
  start: () => {},
  restart: () => {},
  backToMenu: () => {},
  resume: () => {},
  canPause: () => false,
  pause: () => {},
  stage: () => {},
  previewConditions: () => {},
};

let host: HTMLDivElement;

beforeEach(() => {
  host = document.createElement('div');
  document.body.append(host);
});

afterEach(() => {
  host.remove();
});

describe('Menu 보이기', () => {
  it('만들기만 하면 숨어 있어 장면을 가리거나 클릭을 막지 않는다(주소로 바로 레이스를 열 때)', () => {
    const menu = new Menu(host, new SaveStore(null), noop);
    const root = host.querySelector<HTMLElement>('.mn')!;
    expect(menu.visible).toBe(false);
    expect(getComputedStyle(root).display).toBe('none');
  });

  it('타이틀을 띄우면 보이고, 숨기면 다시 사라진다', () => {
    const menu = new Menu(host, new SaveStore(null), noop);
    menu.show('title');
    expect(menu.visible).toBe(true);
    menu.hide();
    expect(menu.visible).toBe(false);
  });
});
