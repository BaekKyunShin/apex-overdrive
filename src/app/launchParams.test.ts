import { describe, expect, it } from 'vitest';
import { parseLaunchParams } from './launchParams';

describe('parseLaunchParams', () => {
  it('reads scene shortcuts from the query string', () => {
    const p = parseLaunchParams('?track=neo-city&car=porsche-911-gt3-rs&tod=night&weather=rain&seed=12&laps=2&ai=5&debug=1');
    expect(p).toEqual({
      track: 'neo-city',
      car: 'porsche-911-gt3-rs',
      timeOfDay: 'night',
      weather: 'rain',
      seed: 12,
      laps: 2,
      opponents: 5,
      debug: true,
      autostart: false,
      screen: undefined,
    });
  });

  it('ignores unknown or out-of-range values', () => {
    const p = parseLaunchParams('?tod=noon&weather=hail&laps=99&ai=-3&seed=abc');
    expect(p.timeOfDay).toBeUndefined();
    expect(p.weather).toBeUndefined();
    expect(p.laps).toBe(10);
    expect(p.opponents).toBe(0);
    expect(p.seed).toBeUndefined();
  });

  it('defaults to a plain launch', () => {
    const p = parseLaunchParams('');
    expect(p.debug).toBe(false);
    expect(p.autostart).toBe(false);
    expect(p.track).toBeUndefined();
  });

  it('treats autostart and screen as shortcuts', () => {
    const p = parseLaunchParams('?autostart&screen=garage');
    expect(p.autostart).toBe(true);
    expect(p.screen).toBe('garage');
  });
});
