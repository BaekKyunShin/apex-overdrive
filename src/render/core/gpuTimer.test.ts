import { describe, expect, it } from 'vitest';
import { GpuTimer, MAX_IN_FLIGHT, type TimerGl } from './gpuTimer';

const TIME_ELAPSED = 0x88bf;
const DISJOINT = 0x8fbb;

/** 가짜 GL: 쿼리는 겹치면 던지고, resolve로 먼저 시작한 쿼리부터 결과(ms)를 채운다(resolveOnly는 i번째 쿼리만). */
function fakeGl(ext = true) {
  const begun: object[] = [];
  const result = new Map<object, number>();
  let active: object | null = null;
  let disjoint = false;
  let created = 0;
  let deleted = 0;
  const gl: TimerGl = {
    QUERY_RESULT: 0x8866,
    QUERY_RESULT_AVAILABLE: 0x8867,
    getExtension: (n) => (ext && n === 'EXT_disjoint_timer_query_webgl2' ? { TIME_ELAPSED_EXT: TIME_ELAPSED, GPU_DISJOINT_EXT: DISJOINT } : null),
    createQuery: () => {
      created++;
      return {} as WebGLQuery;
    },
    deleteQuery: () => {
      deleted++;
    },
    beginQuery: (_t, q) => {
      if (active) throw new Error('겹친 쿼리');
      active = q;
      begun.push(q);
    },
    endQuery: () => {
      if (!active) throw new Error('열린 쿼리 없음');
      active = null;
    },
    getQueryParameter: (q, p) => (p === 0x8867 ? result.has(q) : (result.get(q) ?? 0) * 1e6),
    getParameter: (p) => {
      if (p !== DISJOINT) return null;
      const d = disjoint;
      disjoint = false;
      return d;
    },
  };
  return {
    gl,
    created: () => created,
    deleted: () => deleted,
    resolve(ms: number[]) {
      for (const q of begun) if (!result.has(q) && ms.length > 0) result.set(q, ms.shift()!);
    },
    resolveOnly(i: number, ms: number) {
      result.set(begun[i]!, ms);
    },
    disjoint: () => (disjoint = true),
  };
}

describe('GpuTimer', () => {
  it('확장이 없으면(사파리) 만들지 않는다', () => {
    expect(GpuTimer.create(fakeGl(false).gl)).toBeNull();
  });

  it('한 프레임을 이름 붙인 구간으로 나눠 재고, 결과가 나온 뒤에 돌려준다', () => {
    const f = fakeGl();
    const t = GpuTimer.create(f.gl)!;
    expect(t.beginFrame()).toBe(true);
    t.segment('shadow');
    t.segment('scene'); // 앞 구간을 닫고 연다(겹치면 가짜 GL이 던진다)
    t.endFrame();
    expect(t.poll()).toEqual([]);
    f.resolve([2, 5]);
    const [frame] = t.poll();
    expect(frame!.total).toBeCloseTo(7);
    expect(frame!.parts.get('shadow')).toBeCloseTo(2);
    expect(frame!.parts.get('scene')).toBeCloseTo(5);
  });

  it('같은 이름 구간은 더한다(장면 → 그림자 → 장면)', () => {
    const f = fakeGl();
    const t = GpuTimer.create(f.gl)!;
    t.beginFrame();
    t.segment('scene');
    t.segment('shadow');
    t.segment('scene');
    t.endFrame();
    f.resolve([1, 2, 3]);
    expect(t.poll()[0]!.parts.get('scene')).toBeCloseTo(4);
  });

  it('프레임은 순서대로 나오고, 결과가 안 나온 프레임에서 멈춘다', () => {
    const f = fakeGl();
    const t = GpuTimer.create(f.gl)!;
    for (let i = 0; i < 2; i++) {
      t.beginFrame();
      t.segment('frame');
      t.endFrame();
    }
    f.resolve([3]);
    expect(t.poll().map((x) => x.total)).toEqual([3]);
    f.resolve([4]);
    expect(t.poll().map((x) => x.total)).toEqual([4]);
  });

  it('구간 하나라도 결과가 안 나왔으면 그 프레임은 기다린다(마지막 구간만 보지 않는다)', () => {
    const f = fakeGl();
    const t = GpuTimer.create(f.gl)!;
    t.beginFrame();
    t.segment('shadow');
    t.segment('scene');
    t.endFrame();
    f.resolveOnly(1, 5);
    expect(t.poll()).toEqual([]);
    f.resolve([2]);
    expect(t.poll()[0]!.total).toBeCloseTo(7);
  });

  it('GPU가 끊기면(disjoint) 기다리던 프레임을 모두 버리고 쿼리는 다시 쓴다', () => {
    const f = fakeGl();
    const t = GpuTimer.create(f.gl)!;
    t.beginFrame();
    t.segment('frame');
    t.endFrame();
    f.disjoint();
    expect(t.poll()).toEqual([]);
    t.beginFrame();
    t.segment('frame');
    t.endFrame();
    expect(f.created()).toBe(1);
  });

  it('결과를 기다리는 프레임이 너무 많으면(GPU가 밀림) 이번 프레임은 재지 않는다', () => {
    const t = GpuTimer.create(fakeGl().gl)!;
    for (let i = 0; i < MAX_IN_FLIGHT; i++) {
      expect(t.beginFrame()).toBe(true);
      t.segment('frame');
      t.endFrame();
    }
    expect(t.beginFrame()).toBe(false);
    t.segment('frame'); // 재지 않는 프레임의 구간은 무시된다
    t.endFrame();
  });

  it('프레임 도중에 버려도 그 프레임의 쿼리까지 지운다', () => {
    const f = fakeGl();
    const t = GpuTimer.create(f.gl)!;
    t.beginFrame();
    t.segment('shadow');
    t.segment('scene');
    t.dispose();
    expect(f.deleted()).toBe(2);
  });
});
