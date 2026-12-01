import { describe, expect, it } from 'vitest';
import { frontToBack } from './drawOrder';

const item = (id: number, z: number, materialId: number, renderOrder = 0, groupOrder = 0) => ({ id, z, renderOrder, groupOrder, material: { id: materialId } });

describe('frontToBack', () => {
  it('재질 번호와 상관없이 가까운 것(z 작은 것)부터', () => {
    const list = [item(1, 0.9, 1), item(2, 0.2, 5), item(3, 0.5, 3)];
    expect(list.sort(frontToBack).map((x) => x.id)).toEqual([2, 3, 1]);
  });

  it('그룹 순서·renderOrder가 깊이보다 먼저다(three 규칙 유지)', () => {
    const list = [item(1, 0.1, 1, 1), item(2, 0.9, 1, 0), item(3, 0.05, 1, 0, 1)];
    expect(list.sort(frontToBack).map((x) => x.id)).toEqual([2, 1, 3]);
  });

  it('깊이가 같으면 만든 순서(id)', () => {
    const list = [item(7, 0.5, 9), item(3, 0.5, 1)];
    expect(list.sort(frontToBack).map((x) => x.id)).toEqual([3, 7]);
  });
});
