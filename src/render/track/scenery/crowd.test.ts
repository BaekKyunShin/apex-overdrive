import { describe, expect, it } from 'vitest';
import { buildCrowd, personGeometry } from './crowd';

describe('personGeometry(앉은 관중 한 명)', () => {
  const g = personGeometry();
  const p = g.getAttribute('position');
  const part = g.getAttribute('aPart');
  const idx = g.index!;

  it('삼각형 24개: 비탈진 어깨 몸통 12 + 육각 머리 12', () => {
    expect(idx.count / 3).toBe(24);
  });

  it('엉덩이(좌석 높이)부터 정수리까지 사람 키(앉은 키 약 1.25m)', () => {
    let lo = Infinity;
    let hi = -Infinity;
    for (let i = 0; i < p.count; i++) {
      lo = Math.min(lo, p.getY(i));
      hi = Math.max(hi, p.getY(i));
    }
    expect(lo).toBeCloseTo(0.44, 2);
    expect(hi).toBeGreaterThan(1.2);
    expect(hi).toBeLessThan(1.32);
  });

  it('모든 면이 바깥(몸통은 몸 중심축, 머리는 머리 중심)을 향한다', () => {
    for (let t = 0; t < idx.count; t += 3) {
      const [a, b, c] = [idx.getX(t), idx.getX(t + 1), idx.getX(t + 2)];
      const e1 = [p.getX(b) - p.getX(a), p.getY(b) - p.getY(a), p.getZ(b) - p.getZ(a)];
      const e2 = [p.getX(c) - p.getX(a), p.getY(c) - p.getY(a), p.getZ(c) - p.getZ(a)];
      const n = [e1[1]! * e2[2]! - e1[2]! * e2[1]!, e1[2]! * e2[0]! - e1[0]! * e2[2]!, e1[0]! * e2[1]! - e1[1]! * e2[0]!];
      const my = (p.getY(a) + p.getY(b) + p.getY(c)) / 3;
      const head = my > 1.0;
      const center = head ? [0, 1.12, -0.04] : [0, my, -0.04];
      const mid = [(p.getX(a) + p.getX(b) + p.getX(c)) / 3 - center[0]!, my - center[1]!, (p.getZ(a) + p.getZ(b) + p.getZ(c)) / 3 - center[2]!];
      expect(n[0]! * mid[0]! + n[1]! * mid[1]! + n[2]! * mid[2]!, `tri ${t / 3}`).toBeGreaterThan(0);
    }
  });

  it('피부·옷·머리카락 부위가 모두 있다', () => {
    const parts = new Set<number>();
    for (let i = 0; i < part.count; i++) parts.add(part.getX(i));
    expect([...parts].sort()).toEqual([0, 1, 2]);
  });
});

describe('buildCrowd', () => {
  const spots = Array.from({ length: 50 }, (_, i) => ({ x: i * 0.55, y: 2, z: 3, yaw: Math.PI }));

  it('자리 수만큼 인스턴스, 같은 시드면 같은 옷 색', () => {
    const a = buildCrowd(spots, 7);
    const b = buildCrowd(spots, 7);
    expect(a.mesh.count).toBe(50);
    expect(Array.from(a.mesh.geometry.getAttribute('aShirt').array)).toEqual(Array.from(b.mesh.geometry.getAttribute('aShirt').array));
  });
});
