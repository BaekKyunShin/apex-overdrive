import { Scene } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { CARS } from '../data/cars';
import type { CarTemplate } from '../render/car/modelCar';
import type { RacingLine } from '../sim/ai/racingLine';
import type { Track } from '../sim/track/track';
import type { RivalEntry } from './lineup';
import { Rivals, rivalPace } from './Rivals';

/** 차종 원본 받기를 시험에서 끝낸다(진짜로 받지 않는다). */
const pending: { resolve: (t: CarTemplate) => void; reject: (e: unknown) => void }[] = [];
vi.mock('../render/car/modelCar', async (orig) => ({
  ...(await orig<typeof import('../render/car/modelCar')>()),
  loadCarTemplate: () => new Promise<CarTemplate>((resolve, reject) => pending.push({ resolve, reject })),
}));

const entry = (i: number): RivalEntry => ({ spec: CARS[i]! }) as RivalEntry;
const flush = () => new Promise((r) => setTimeout(r, 0));

describe('Rivals.loadingTemplates — 받는 중인 차종 원본 수(메뉴 성능 표본은 이때 재지 않는다)', () => {
  it('받기 시작하면 늘고, 받거나 실패하면 준다', async () => {
    const rivals = new Rivals(new Scene(), {} as Track, {} as RacingLine);
    expect(rivals.loadingTemplates).toBe(0);
    const done = rivals.prepare([entry(0), entry(1)]);
    await flush();
    expect(rivals.loadingTemplates).toBe(1);
    pending.shift()!.resolve({} as CarTemplate);
    await flush();
    expect(rivals.loadingTemplates).toBe(1);
    pending.shift()!.reject(new Error('망 오류'));
    await done;
    expect(rivals.loadingTemplates).toBe(0);
  });
});

// 사용자 피드백(2026-12-05) "상대 차 난이도가 다소 높다" → 0.90~0.99에서 0.82~0.92로 낮춘다.
describe('rivalPace — 상대 실력(목표 속도 배수)', () => {
  it('한계 속도의 82~92% 사이에서 고른다', () => {
    expect(rivalPace(0)).toBeCloseTo(0.82, 6);
    expect(rivalPace(0.999999)).toBeCloseTo(0.92, 4);
    expect(rivalPace(0.999999)).toBeLessThan(0.92);
  });
});
