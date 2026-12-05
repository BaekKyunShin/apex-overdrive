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
  startS: 374,
  lateral: -3,
  motion: 'AAAA',
  inputs: 'AAAA',
  marks: '',
});

describe('GhostStore', () => {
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

  it('칸 하나가 깨지면 그 칸만 버린다', () => {
    const mem = new MemStorage();
    mem.setItem(GHOST_KEY, JSON.stringify({ version: 1, slots: { 'coast:dry': { best: entry(90000), carBest: { 'mazda-rx7': 90000 } }, 'city:wet': { best: { lapMs: 'x' }, carBest: {} } } }));
    const store = new GhostStore(mem);
    expect(store.slot('coast', 'dry')?.best?.lapMs).toBe(90000);
    expect(store.slot('city', 'wet')).toBeUndefined();
    expect(store.dropped).toBe(true);
  });

  it('쓰기에 실패하면 메모리에 두고 persistent = false', () => {
    const mem = new MemStorage();
    mem.failWrites = true;
    const store = new GhostStore(mem);
    store.submit(entry(90000));
    expect(store.persistent).toBe(false);
    expect(store.slot('coast', 'dry')?.best?.lapMs).toBe(90000);
  });

  it('저장소가 없으면 처음부터 persistent = false', () => {
    expect(new GhostStore(null).persistent).toBe(false);
  });
});
