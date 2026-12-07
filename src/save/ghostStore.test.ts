import { describe, expect, it } from 'vitest';
import { GHOST_KEY, GhostStore, type GhostEntry } from './ghostStore';
import type { StorageLike } from './store';

class MemStorage implements StorageLike {
  map = new Map<string, string>();
  failWrites = false;
  getItem(k: string): string | null {
    return this.map.get(k) ?? null;
  }
  setItem(k: string, v: string): void {
    if (this.failWrites) throw new Error('QuotaExceededError');
    this.map.set(k, v);
  }
  removeItem(k: string): void {
    this.map.delete(k);
  }
}

const entry = (lapMs: number, carId = 'mazda-rx7'): GhostEntry => ({
  format: 1,
  sim: 1,
  trackId: 'coast',
  surface: 'dry',
  carId,
  paint: 0xff0000,
  timeOfDay: 'day',
  weather: 'clear',
  assists: 0,
  lapMs,
  date: '2026-12-05T00:00:00.000Z',
  motion: 'AAAA',
  inputs: 'AAAA',
  marks: '',
});

describe('GhostStore', () => {
  it('시작 자리 없이 읽고 쓴다 — 예전 기록에 남은 startS·lateral은 무시한다', () => {
    const mem = new MemStorage();
    new GhostStore(mem).submit(entry(90000));
    expect(JSON.parse(mem.getItem(GHOST_KEY)!).slots['coast:dry'].best).not.toHaveProperty('startS');
    const legacy = new MemStorage();
    legacy.setItem(GHOST_KEY, JSON.stringify({ version: 1, slots: { 'coast:dry': { best: { ...entry(91000), startS: 374, lateral: -3 }, carBest: {} } } }));
    const store = new GhostStore(legacy);
    expect(store.dropped).toBe(false);
    expect(store.slot('coast', 'dry')?.best?.lapMs).toBe(91000);
  });

  it('첫 기록은 새 최고이자 그 차의 최고, 저장소에 남는다', () => {
    const mem = new MemStorage();
    const store = new GhostStore(mem);
    expect(store.submit(entry(90000))).toEqual({ newBest: true, carBest: true, prevBestMs: undefined, prevCarBestMs: undefined });
    expect(new GhostStore(mem).slot('coast', 'dry')?.best?.lapMs).toBe(90000);
  });

  it('느리면 최고는 그대로, 다른 차라면 그 차의 최고만 남긴다', () => {
    const store = new GhostStore(new MemStorage());
    store.submit(entry(90000, 'mazda-rx7'));
    expect(store.submit(entry(91000, 'mazda-rx7'))).toEqual({ newBest: false, carBest: false, prevBestMs: 90000, prevCarBestMs: 90000 });
    expect(store.submit(entry(95000, 'audi-r8-v10'))).toEqual({ newBest: false, carBest: true, prevBestMs: 90000, prevCarBestMs: undefined });
    const slot = store.slot('coast', 'dry')!;
    expect(slot.best?.lapMs).toBe(90000);
    expect(slot.carBest).toEqual({ 'mazda-rx7': 90000, 'audi-r8-v10': 95000 });
  });

  it('빠르면 최고 기록(반투명한 차)을 바꾼다', () => {
    const store = new GhostStore(new MemStorage());
    store.submit(entry(90000));
    expect(store.submit(entry(89000, 'audi-r8-v10')).newBest).toBe(true);
    expect(store.slot('coast', 'dry')?.best?.carId).toBe('audi-r8-v10');
  });

  it('JSON이 깨지면 백업 키로 옮기고 빈 상태로 시작, 비운 것을 알린다', () => {
    const mem = new MemStorage();
    mem.setItem(GHOST_KEY, '{not json');
    const store = new GhostStore(mem);
    expect(store.slot('coast', 'dry')).toBeUndefined();
    expect(store.dropped).toBe(true);
    expect(mem.map.has(`${GHOST_KEY}:backup`)).toBe(true);
    // 정리된 상태를 바로 저장해 다시 열어도 또 백업하지 않는다.
    expect(new GhostStore(mem).dropped).toBe(false);
  });

  it('takeDropped: 비운 일이 있었는지 한 번만 알려 주고 내린다(읽기와 내리기를 한 번에 — 화면이 그리며 값을 바꾸지 않게)', () => {
    const mem = new MemStorage();
    mem.setItem(GHOST_KEY, '{not json');
    const store = new GhostStore(mem);
    expect(store.takeDropped()).toBe(true);
    expect(store.dropped).toBe(false);
    expect(store.takeDropped()).toBe(false);
    expect(new GhostStore(new MemStorage()).takeDropped()).toBe(false);
  });

  it('칸 하나가 깨지면 그 칸만 버린다', () => {
    const mem = new MemStorage();
    mem.setItem(GHOST_KEY, JSON.stringify({ version: 1, slots: { 'coast:dry': { best: entry(90000), carBest: { 'mazda-rx7': 90000 } }, 'city:wet': { best: { lapMs: 'x' }, carBest: {} } } }));
    const store = new GhostStore(mem);
    expect(store.slot('coast', 'dry')?.best?.lapMs).toBe(90000);
    expect(store.slot('city', 'wet')).toBeUndefined();
    expect(store.dropped).toBe(true);
  });

  it('칸 이름과 기록의 트랙·노면이 다르면 그 칸을 버린다', () => {
    const mem = new MemStorage();
    mem.setItem(GHOST_KEY, JSON.stringify({ version: 1, slots: { 'city:dry': { best: entry(90000), carBest: { 'mazda-rx7': 90000 } }, 'coast:wet': { best: entry(91000), carBest: {} } } }));
    const store = new GhostStore(mem);
    expect(store.slot('city', 'dry')).toBeUndefined();
    expect(store.slot('coast', 'wet')).toBeUndefined();
    expect(store.dropped).toBe(true);
  });

  it('차별 최고 시각이 최고 기록보다 느리거나 없으면 최고 기록에 맞춘다', () => {
    const mem = new MemStorage();
    mem.setItem(GHOST_KEY, JSON.stringify({ version: 1, slots: { 'coast:dry': { best: entry(90000, 'mazda-rx7'), carBest: { 'mazda-rx7': 95000, 'audi-r8-v10': 93000 } }, 'city:dry': { best: { ...entry(80000, 'audi-r8-v10'), trackId: 'city' }, carBest: {} } } }));
    const store = new GhostStore(mem);
    expect(store.slot('coast', 'dry')?.carBest).toEqual({ 'mazda-rx7': 90000, 'audi-r8-v10': 93000 });
    expect(store.slot('city', 'dry')?.carBest).toEqual({ 'audi-r8-v10': 80000 });
    expect(store.dropped).toBe(false);
  });

  it('잘못된 기록(시각 NaN 등)은 받지 않고 칸도 그대로 둔다', () => {
    const mem = new MemStorage();
    const store = new GhostStore(mem);
    store.submit(entry(90000));
    expect(() => store.submit(entry(Number.NaN))).toThrow();
    expect(() => store.submit({ ...entry(85000), surface: 'mud' as never })).toThrow();
    expect(store.slot('coast', 'dry')?.best?.lapMs).toBe(90000);
    expect(new GhostStore(mem).slot('coast', 'dry')?.best?.lapMs).toBe(90000);
  });

  it('쓰기에 실패하면 메모리에 두고 persistent = false', () => {
    const mem = new MemStorage();
    mem.failWrites = true;
    const store = new GhostStore(mem);
    store.submit(entry(90000));
    expect(store.persistent).toBe(false);
    expect(store.slot('coast', 'dry')?.best?.lapMs).toBe(90000);
  });

  it('discardBest: 풀 수 없는 최고 기록만 버리고(원문은 백업) 차별 최고 시각은 남긴다', () => {
    const mem = new MemStorage();
    const store = new GhostStore(mem);
    store.submit(entry(90000, 'mazda-rx7'));
    store.submit(entry(93000, 'audi-r8-v10'));
    store.discardBest('coast', 'dry');
    expect(store.slot('coast', 'dry')).toEqual({ carBest: { 'mazda-rx7': 90000, 'audi-r8-v10': 93000 } });
    expect(store.dropped).toBe(true);
    expect(JSON.parse(mem.getItem(`${GHOST_KEY}:backup`)!).slots['coast:dry'].best.lapMs).toBe(90000);
    const again = new GhostStore(mem);
    expect(again.slot('coast', 'dry')).toEqual({ carBest: { 'mazda-rx7': 90000, 'audi-r8-v10': 93000 } });
    expect(again.dropped).toBe(false);
  });

  it('discardBest: 버릴 기록이 없으면 아무것도 하지 않는다', () => {
    const mem = new MemStorage();
    const store = new GhostStore(mem);
    store.discardBest('coast', 'dry');
    expect(store.dropped).toBe(false);
    expect(mem.getItem(`${GHOST_KEY}:backup`)).toBeNull();
  });

  it('저장소가 없으면 처음부터 persistent = false', () => {
    expect(new GhostStore(null).persistent).toBe(false);
  });
});
