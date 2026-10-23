import { describe, expect, it } from 'vitest';
import { emptyInput } from '../sim/vehicle/types';
import { KeyboardInput } from './keyboard';

function key(target: EventTarget, type: 'keydown' | 'keyup', code: string, extra: Record<string, unknown> = {}): void {
  target.dispatchEvent(Object.assign(new Event(type), { code, key: '', repeat: false, ...extra }));
}

describe('KeyboardInput', () => {
  it('maps WASD and arrow keys to driving input by physical key code', () => {
    const t = new EventTarget();
    const kb = new KeyboardInput(t);
    const inp = emptyInput();
    key(t, 'keydown', 'KeyW', { key: 'ㅈ' });
    kb.readDriver(inp);
    expect(inp.throttle).toBe(1);
    key(t, 'keyup', 'KeyW');
    key(t, 'keydown', 'ArrowDown');
    kb.readDriver(inp);
    expect(inp.throttle).toBe(0);
    expect(inp.brake).toBe(1);
  });

  it('steers left and right and cancels when both are held', () => {
    const t = new EventTarget();
    const kb = new KeyboardInput(t);
    const inp = emptyInput();
    key(t, 'keydown', 'KeyA');
    kb.readDriver(inp);
    expect(inp.steer).toBe(-1);
    key(t, 'keydown', 'ArrowRight');
    kb.readDriver(inp);
    expect(inp.steer).toBe(0);
    key(t, 'keyup', 'KeyA');
    kb.readDriver(inp);
    expect(inp.steer).toBe(1);
    expect(inp.steerMode).toBe('keyboard');
  });

  it('reports one-shot presses once and ignores key repeat', () => {
    const t = new EventTarget();
    const kb = new KeyboardInput(t);
    key(t, 'keydown', 'KeyC');
    expect(kb.wasPressed('camera')).toBe(true);
    kb.endFrame();
    key(t, 'keydown', 'KeyC', { repeat: true });
    expect(kb.wasPressed('camera')).toBe(false);
    expect(kb.isDown('camera')).toBe(true);
  });

  it('releases everything when the window loses focus', () => {
    const t = new EventTarget();
    const kb = new KeyboardInput(t);
    const inp = emptyInput();
    key(t, 'keydown', 'KeyW');
    key(t, 'keydown', 'Space');
    t.dispatchEvent(new Event('blur'));
    kb.readDriver(inp);
    expect(inp.throttle).toBe(0);
    expect(inp.handbrake).toBe(false);
  });

  it('turns shift-up and shift-down presses into one-frame gear requests', () => {
    const t = new EventTarget();
    const kb = new KeyboardInput(t);
    const inp = emptyInput();
    key(t, 'keydown', 'KeyE');
    kb.readDriver(inp);
    expect(inp.shiftUp).toBe(true);
    kb.endFrame();
    kb.readDriver(inp);
    expect(inp.shiftUp).toBe(false);
  });
});
