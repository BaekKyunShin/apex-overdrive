import { describe, expect, it } from 'vitest';
import { qualitySettings } from '../../../render/core/quality';
import { FULL_ASSISTS, NO_ASSISTS } from '../../../sim/vehicle/types';
import { ASSIST_SETS, assistDetail, qualityDetail, volumeDetail } from './settingsModel';

describe('assistDetail — 주행 보조 단계가 켜는 장치', () => {
  it('단계별 장치 구성은 게임(ASSIST_LEVELS)과 같다: 전체 · ABS+드리프트 · 없음', () => {
    expect(ASSIST_SETS[0]).toEqual(FULL_ASSISTS);
    expect(ASSIST_SETS[1]).toEqual({ ...NO_ASSISTS, abs: true, drift: true });
    expect(ASSIST_SETS[2]).toEqual(NO_ASSISTS);
  });

  it('네 장치를 늘 같은 순서로 내고 켜짐만 바뀐다', () => {
    const on = (level: 0 | 1 | 2): Record<string, boolean> => Object.fromEntries(assistDetail(level).systems.map((s) => [s.key, s.on]));
    expect(assistDetail(0).systems.map((s) => s.name)).toEqual(['ABS', '구동력 제어', '자세 제어', '드리프트 보조']);
    expect(on(0)).toEqual({ abs: true, traction: true, stability: true, drift: true });
    expect(on(1)).toEqual({ abs: true, traction: false, stability: false, drift: true });
    expect(on(2)).toEqual({ abs: false, traction: false, stability: false, drift: false });
  });

  it('단계마다 설명이 다르고, 장치마다 무엇을 돕는지 한 줄이 있다', () => {
    const summaries = ([0, 1, 2] as const).map((l) => assistDetail(l).summary);
    expect(new Set(summaries).size).toBe(3);
    for (const s of assistDetail(0).systems) expect(s.what.length).toBeGreaterThan(8);
  });
});

describe('qualityDetail — 그래픽 품질 단계의 실제 수치', () => {
  it('네 줄(해상도 · 계단 제거 · 그림자 · 장식 밀도)의 수치는 품질 표에서 읽는다', () => {
    for (const level of ['low', 'medium', 'high'] as const) {
      const q = qualitySettings(level);
      const lines = qualityDetail(level, 2).lines;
      expect(lines.map((l) => l.name)).toEqual(['해상도', '계단 제거', '그림자', '장식 밀도']);
      const value = Object.fromEntries(lines.map((l) => [l.name, l.value]));
      expect(value['그림자']).toBe(String(q.shadowMapSize));
      expect(value['장식 밀도']).toBe(`${Math.round(q.sceneryDensity * 100)}%`);
      expect(value['계단 제거']).toBe(q.msaa > 0 ? `MSAA ${q.msaa}×` : '끔');
      for (const l of lines) expect(l.what.length).toBeGreaterThan(6);
    }
  });

  it('해상도 줄: 화면 배율과 품질 상한 중 작은 값', () => {
    const res = (level: 'low' | 'medium' | 'high', dpr: number): string => qualityDetail(level, dpr).lines.find((l) => l.name === '해상도')!.value;
    expect(res('high', 2)).toBe('최대 1.5×');
    expect(res('medium', 2)).toBe('최대 1.25×');
    expect(res('low', 2)).toBe('1×');
    expect(res('high', 1)).toBe('1×');
  });

  it('자동 조절이 실제로 도는 단계에서만 60 fps 유지를 말한다', () => {
    expect(qualityDetail('high', 2).auto).toBe(true);
    expect(qualityDetail('medium', 2).auto).toBe(true);
    // 높음은 화면 배율이 1이어도 MSAA를 낮추는 단계가 있다.
    expect(qualityDetail('high', 1).auto).toBe(true);
    expect(qualityDetail('medium', 1).auto).toBe(false);
    expect(qualityDetail('low', 2).auto).toBe(false);
    expect(qualityDetail('high', 2).summary).toContain('60 fps');
    expect(qualityDetail('low', 2).summary).not.toContain('60 fps');
  });

  it('무엇을 낮추는지도 사실대로: 해상도 단계가 있으면 해상도, MSAA 단계뿐이면 계단 제거', () => {
    expect(qualityDetail('high', 2).summary).toContain('해상도를 자동으로 낮춰');
    expect(qualityDetail('high', 1).summary).toContain('계단 제거를 자동으로 낮춰');
    expect(qualityDetail('high', 1).summary).not.toContain('해상도를 자동으로 낮춰');
  });
});

describe('volumeDetail', () => {
  it('크기를 백분율로', () => {
    expect(volumeDetail(0.8).percent).toBe(80);
    expect(volumeDetail(0.4).percent).toBe(40);
    expect(volumeDetail(1).percent).toBe(100);
  });

  it('0이면 끈다고 말한다', () => {
    expect(volumeDetail(0).percent).toBe(0);
    expect(volumeDetail(0).summary).not.toBe(volumeDetail(0.8).summary);
  });

  it('단계마다 한 줄: 이름 · 크기(0~1) · 백분율, 지금 단계만 켜짐', () => {
    expect(volumeDetail(0.8).steps).toEqual([
      { name: '끔', level: 0, value: '0%', on: false },
      { name: '작게', level: 0.4, value: '40%', on: false },
      { name: '보통', level: 0.8, value: '80%', on: true },
      { name: '크게', level: 1, value: '100%', on: false },
    ]);
    expect(volumeDetail(0).steps.filter((s) => s.on).map((s) => s.name)).toEqual(['끔']);
  });
});
