import { describe, expect, it } from 'vitest';
import type { SubmitResult } from '../save/ghostStore';
import { CLOSE_MS, outcomeView } from './challengeOutcome';

const r = (o: Partial<SubmitResult>): SubmitResult => ({ newBest: false, carBest: false, prevBestMs: undefined, prevCarBestMs: undefined, ...o });
const NEXT = '다음 판부터 반투명한 차가 이 주행을 그대로 달립니다';
const UNSAVED = '기록을 저장하지 못했습니다';

describe('outcomeView', () => {
  it('첫 기록', () => {
    expect(outcomeView(r({ newBest: true, carBest: true }), 92410)).toEqual({
      kind: 'first',
      title: '첫 기록',
      rows: [{ k: '이번', v: '1:32.410' }],
      note: NEXT,
    });
  });

  it('신기록: 이번은 보라(--best), 이전 최고, 차이는 초록(--gain, 세 자리)', () => {
    expect(outcomeView(r({ newBest: true, carBest: true, prevBestMs: 92410, prevCarBestMs: 92410 }), 91990)).toEqual({
      kind: 'best',
      title: 'NEW BEST',
      rows: [
        { k: '이번', v: '1:31.990', tone: 'best' },
        { k: '이전 최고', v: '1:32.410' },
        { k: '차이', v: '−0.420', tone: 'gain' },
      ],
      note: NEXT,
    });
  });

  it('차이는 화면에 쓴 두 시각(내림)의 차라 셈이 맞는다(랩 시각은 틱 안에서 보간해 소수 ms가 있다)', () => {
    const v = outcomeView(r({ newBest: true, carBest: true, prevBestMs: 92410.2 }), 91990.9);
    expect(v.rows.map((row) => row.v)).toEqual(['1:31.990', '1:32.410', '−0.420']);
    // 1ms 안으로 깼어도 신기록이면 앞선 쪽(−, 초록)으로 쓴다.
    const tie = outcomeView(r({ newBest: true, carBest: true, prevBestMs: 90000.9 }), 90000.1);
    expect(tie.rows[2]).toEqual({ k: '차이', v: '−0.000', tone: 'gain' });
    expect(outcomeView(r({ prevBestMs: 90000.1, prevCarBestMs: 90000.1 }), 90080.9).title).toBe('0.08초 차이 — 거의 다 왔습니다');
  });

  it('이 차로는 가장 빠름(그 차의 이전 기록을 줄임, 전체 최고는 못 깸): 제목만(설명 줄 없음)', () => {
    const v = outcomeView(r({ carBest: true, prevBestMs: 90000, prevCarBestMs: 95612.9 }), 95200.4);
    expect(v).toEqual({
      kind: 'carBest',
      title: '이 차로는 가장 빠른 기록',
      rows: [
        { k: '이번', v: '1:35.200' },
        { k: '최고', v: '1:30.000' },
        { k: '차이', v: '+5.200', tone: 'behind' },
      ],
    });
  });

  it('이 차로 첫 기록(그 차로 처음 달린 판, 전체 최고는 못 깸): 약한 소식이라 같은 시각·아까움보다 뒤', () => {
    const v = outcomeView(r({ carBest: true, prevBestMs: 90000 }), 95000);
    expect(v).toEqual({
      kind: 'carFirst',
      title: '이 차로 첫 기록',
      rows: [
        { k: '이번', v: '1:35.000' },
        { k: '최고', v: '1:30.000' },
        { k: '차이', v: '+5.000', tone: 'behind' },
      ],
    });
    expect(outcomeView(r({ carBest: true, prevBestMs: 90000 }), 90080).kind).toBe('close');
    expect(outcomeView(r({ carBest: true, prevBestMs: 90000 }), 90000.5).kind).toBe('tie');
  });

  it('그 차의 기록을 줄였으면 같은 시각·아까움보다 먼저', () => {
    expect(outcomeView(r({ carBest: true, prevBestMs: 90000, prevCarBestMs: 91000 }), 90080).kind).toBe('carBest');
    const same = outcomeView(r({ carBest: true, prevBestMs: 90000, prevCarBestMs: 91000 }), 90000.5);
    expect(same.kind).toBe('carBest');
    expect(same.rows[2]).toEqual({ k: '차이', v: '±0.000' });
  });

  it('0.2초 안으로 못 깸: 아까움(두 자리, 0.00으로는 쓰지 않는다)', () => {
    const v = outcomeView(r({ prevBestMs: 90000, prevCarBestMs: 90000 }), 90080);
    expect(v.kind).toBe('close');
    expect(v.title).toBe('0.08초 차이 — 거의 다 왔습니다');
    expect(v.rows[2]).toEqual({ k: '차이', v: '+0.080', tone: 'behind' });
    expect(v.note).toBeUndefined();
    const at = (ms: number) => outcomeView(r({ prevBestMs: 90000, prevCarBestMs: 90000 }), ms);
    expect(at(90004).title).toBe('0.01초 차이 — 거의 다 왔습니다');
    expect(at(90195).title).toBe('0.20초 차이 — 거의 다 왔습니다');
    expect(at(90000 + CLOSE_MS).kind).toBe('close');
    expect(at(90001 + CLOSE_MS).kind).toBe('slower');
  });

  it('최고 기록과 같은 시각(내림한 ms가 같고 신기록이 아님): 똑같다는 제목, 차이는 색 없는 ±0.000, 안내 없음', () => {
    const v = outcomeView(r({ prevBestMs: 90000.2, prevCarBestMs: 90000.2 }), 90000.7);
    expect(v).toEqual({
      kind: 'tie',
      title: '최고 기록과 똑같습니다',
      rows: [
        { k: '이번', v: '1:30.000' },
        { k: '최고', v: '1:30.000' },
        { k: '차이', v: '±0.000' },
      ],
    });
  });

  it('저장하지 못한 판(saved = false): 「다음 판부터 …」 없음, 더 빨랐으면 앞선 차이(−)와 저장하지 못했다는 안내만(제목 없음)', () => {
    expect(outcomeView(r({}), 92410, false)).toEqual({ kind: 'first', title: '첫 기록', rows: [{ k: '이번', v: '1:32.410' }] });
    const v = outcomeView(r({ prevBestMs: 92410 }), 91990, false);
    expect(v).toEqual({
      kind: 'unsaved',
      rows: [
        { k: '이번', v: '1:31.990' },
        { k: '최고', v: '1:32.410' },
        { k: '차이', v: '−0.420', tone: 'gain' },
      ],
      note: UNSAVED,
    });
    // 0.2초 안으로 앞섰어도 「거의 다 왔습니다」가 아니다.
    expect(outcomeView(r({ prevBestMs: 92410 }), 92300, false).kind).toBe('unsaved');
    // 더 느렸으면 잃은 것이 없다: 그냥 못 깸.
    const slow = outcomeView(r({ prevBestMs: 92410 }), 93000, false);
    expect(slow.kind).toBe('slower');
    expect(slow.note).toBeUndefined();
  });

  it('그냥 못 깸: 제목·안내 없음', () => {
    const v = outcomeView(r({ prevBestMs: 90000, prevCarBestMs: 90000 }), 93000);
    expect(v.kind).toBe('slower');
    expect(v.title).toBeUndefined();
    expect(v.note).toBeUndefined();
    expect(v.rows).toHaveLength(3);
  });
});
