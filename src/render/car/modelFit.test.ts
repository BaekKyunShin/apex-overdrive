import { describe, expect, it } from 'vitest';
import { fitTransform, forwardYaw } from './modelFit';

describe('forwardYaw', () => {
  it('모델의 앞 방향을 +z로 돌리는 Y축 회전각', () => {
    const turn = (axis: '+z' | '-z' | '+x' | '-x') => {
      const a = forwardYaw(axis);
      // 앞 방향 단위벡터를 a만큼 Y축 회전 → (0,0,1)이어야 한다.
      const v = { '+z': [0, 1], '-z': [0, -1], '+x': [1, 0], '-x': [-1, 0] }[axis]!;
      const x = v[0]! * Math.cos(a) + v[1]! * Math.sin(a);
      const z = -v[0]! * Math.sin(a) + v[1]! * Math.cos(a);
      return [x, z];
    };
    for (const axis of ['+z', '-z', '+x', '-x'] as const) {
      const [x, z] = turn(axis);
      expect(x).toBeCloseTo(0, 9);
      expect(z).toBeCloseTo(1, 9);
    }
  });
});

describe('fitTransform', () => {
  // 길이 5m(앞 −z), 바닥 0.1, 앞바퀴 z −1.6, 뒷바퀴 z +1.3인 모델을 돌린 뒤의 값으로 시험한다.
  const box = { minX: -1, maxX: 1, minY: 0.1, maxY: 1.4, minZ: -2.5, maxZ: 2.5 };
  it('전체 길이를 스펙 길이에 맞추고, 바닥을 y=0에, 축 중간을 목표 위치에 둔다', () => {
    const f = fitTransform(box, { front: 2.0, rear: -0.6 }, { length: 4.6, axleFront: 1.4, axleRear: -1.1 });
    expect(f.scale).toBeCloseTo(4.6 / 5, 9);
    // 바닥: (0.1 × scale) + y = 0
    expect(0.1 * f.scale + f.y).toBeCloseTo(0, 9);
    // 축 중간: ((2.0 + −0.6)/2 × scale) + z = (1.4 + −1.1)/2
    expect(0.7 * f.scale + f.z).toBeCloseTo(0.15, 9);
    // 가로 중심: (0 × scale) + x = 0
    expect(f.x).toBeCloseTo(0, 9);
  });
});
