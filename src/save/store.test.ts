import { describe, expect, it } from 'vitest';
import { SAVE_KEY, SaveStore, defaultSave, type StorageLike } from './store';

/** 시험용 저장소(localStorage와 같은 동작). */
function memoryStorage(initial: Record<string, string> = {}): StorageLike & { data: Record<string, string> } {
  const data = { ...initial };
  return {
    data,
    getItem: (k) => (k in data ? data[k]! : null),
    setItem: (k, v) => {
      data[k] = v;
    },
    removeItem: (k) => {
      delete data[k];
    },
  };
}

describe('SaveStore', () => {
  it('처음에는 기본값을 쓰고, 고친 값은 저장소에 남는다', () => {
    const storage = memoryStorage();
    const s = new SaveStore(storage);
    expect(s.data).toEqual(defaultSave());
    s.update((d) => {
      d.last.carId = 'mazda-rx7';
    });
    expect(new SaveStore(storage).data.last.carId).toBe('mazda-rx7');
  });

  it('랩 기록: 더 빠를 때만 최고 기록이 바뀌고 그때 true', () => {
    const s = new SaveStore(memoryStorage());
    const cond = { carId: 'porsche-911-gt3-rs', timeOfDay: 'sunset', weather: 'clear' } as const;
    expect(s.recordLap('city', 92_345, cond)).toBe(true);
    expect(s.recordLap('city', 95_000, cond)).toBe(false);
    expect(s.recordLap('city', 91_000, cond)).toBe(true);
    expect(s.data.records['city']!.bestLapMs).toBe(91_000);
    expect(s.data.records['city']!.carId).toBe('porsche-911-gt3-rs');
  });

  it('레이스 결과로 통계(레이스 수·우승·주행 거리)가 쌓인다', () => {
    const s = new SaveStore(memoryStorage());
    s.recordRace({ position: 1, distanceM: 9_882 });
    s.recordRace({ position: 3, distanceM: 9_882 });
    expect(s.data.stats.races).toBe(2);
    expect(s.data.stats.wins).toBe(1);
    expect(s.data.stats.distanceKm).toBeCloseTo(19.764, 3);
  });

  it('깨진 저장 데이터는 백업해 두고 기본값으로 시작한다', () => {
    const storage = memoryStorage({ [SAVE_KEY]: '{not json' });
    const s = new SaveStore(storage);
    expect(s.data).toEqual(defaultSave());
    const backup = Object.keys(storage.data).find((k) => k.startsWith(`${SAVE_KEY}:backup`));
    expect(backup).toBeDefined();
    expect(storage.data[backup!]).toBe('{not json');
  });

  it('모르는 값·빠진 항목은 기본값으로 채운다(이전 버전 데이터 호환)', () => {
    const storage = memoryStorage({ [SAVE_KEY]: JSON.stringify({ version: 1, last: { carId: 'bmw-m4-csl' }, settings: { quality: 'ultra' } }) });
    const s = new SaveStore(storage);
    expect(s.data.last.carId).toBe('bmw-m4-csl');
    expect(s.data.last.trackId).toBe(defaultSave().last.trackId);
    expect(s.data.settings.quality).toBe('high');
    expect(s.data.stats.races).toBe(0);
  });

  it('저장소를 쓸 수 없으면(사파리 개인 정보 보호 모드 등) 메모리에만 두고 오류를 내지 않는다', () => {
    const broken: StorageLike = {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('denied');
      },
      removeItem: () => undefined,
    };
    const s = new SaveStore(broken);
    expect(() => s.update((d) => (d.stats.races = 5))).not.toThrow();
    expect(s.data.stats.races).toBe(5);
    expect(s.persistent).toBe(false);
  });
});
