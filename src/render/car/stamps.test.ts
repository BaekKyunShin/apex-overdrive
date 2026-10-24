import { describe, expect, it } from 'vitest';
import { packStamp, projectStamp } from './stamps';

describe('packStamp', () => {
  it('기울기 없는 앞 무늬는 지정한 중심·깊이를 그대로 쓴다', () => {
    const p = packStamp({ kind: 'opening', axis: 'front', center: [0, 0.27], half: [0.34, 0.085], radius: 0.045, depth: [2.1, 2.6] });
    expect([p.a.z, p.a.w]).toEqual([0, 0.27]);
    expect([p.c.x, p.c.y]).toEqual([2.1, 2.6]);
    expect(p.d.x).toBeCloseTo(1);
    expect(p.d.y).toBeCloseTo(0);
  });

  it('기울인 앞 무늬는 3D 중심점이 투영 좌표 (0,0)에 오도록 중심을 계산한다', () => {
    const st = { kind: 'headlight' as const, axis: 'front' as const, center: [0.6, 0.72] as [number, number], z: 2.1, tilt: 40, half: [0.1, 0.1] as [number, number] };
    const p = packStamp(st);
    const q = projectStamp(p, 0.6, 0.72, 2.1);
    expect(q.u).toBeCloseTo(0, 6);
    expect(q.v).toBeCloseTo(0, 6);
    // 깊이 범위는 중심 깊이를 감싼다(지정하지 않으면 ±0.25m).
    expect(q.depth).toBeGreaterThan(p.c.x);
    expect(q.depth).toBeLessThan(p.c.y);
    expect(p.c.y - p.c.x).toBeCloseTo(0.5);
  });

  it('기울인 무늬의 투영 방향 법선은 앞·위 사이를 향한다', () => {
    const p = packStamp({ kind: 'headlight', axis: 'front', center: [0.6, 0.72], z: 2.1, tilt: 40, half: [0.1, 0.1] });
    // 투영 방향 = (0, sin, cos): 정면 법선(0,0,1)과 위 법선(0,1,0) 모두 일부 향함
    expect(p.d.x).toBeCloseTo(Math.cos((40 * Math.PI) / 180));
    expect(p.d.y).toBeCloseTo(Math.sin((40 * Math.PI) / 180));
  });
});
