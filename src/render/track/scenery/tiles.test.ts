import { BoxGeometry, BufferAttribute, BufferGeometry, Color, InstancedBufferAttribute, InstancedMesh, Matrix4, Mesh, MeshDepthMaterial, MeshStandardMaterial, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { PROBE_LAYER, ReflectionProbe } from '../../env/reflectionProbe';
import { boundedGrid, groupByTile, splitScenery, splitIndexed, splitInstanced, tileOf, tileSizeFor } from './tiles';

function instanced(points: readonly [number, number][], size = 2): InstancedMesh {
  const geo = new BoxGeometry(size, size, size);
  const style = new Float32Array(points.length * 2);
  points.forEach((_, i) => style.set([i, i * 10], i * 2));
  geo.setAttribute('aStyle', new InstancedBufferAttribute(style, 2));
  const mesh = new InstancedMesh(geo, new MeshStandardMaterial(), points.length);
  points.forEach(([x, z], i) => mesh.setMatrixAt(i, new Matrix4().makeTranslation(x, 1, z)));
  points.forEach((_, i) => mesh.setColorAt(i, new Color(i / 10, 0, 0)));
  mesh.castShadow = true;
  mesh.receiveShadow = false;
  mesh.layers.enable(3);
  mesh.renderOrder = 2;
  mesh.name = 'buildings';
  mesh.customDepthMaterial = new MeshDepthMaterial();
  mesh.computeBoundingSphere();
  return mesh;
}

describe('tileOf', () => {
  it('XZ 격자 칸 번호(음수 좌표 포함)', () => {
    expect(tileOf(10, 20, 100)).toBe(tileOf(90, 99, 100));
    expect(tileOf(-1, 0, 100)).not.toBe(tileOf(1, 0, 100));
    expect(tileOf(0, -1, 100)).not.toBe(tileOf(0, 1, 100));
  });
});

describe('groupByTile', () => {
  it('점 번호를 칸별로 묶는다(칸은 처음 나온 순서, 칸 안은 원래 순서)', () => {
    const xs = [0, 500, 10, 510, -20];
    const zs = [0, 20, 5, 600, 0];
    expect(groupByTile(xs, zs, 300)).toEqual([[0, 2], [1], [3], [4]]);
  });
});

describe('splitInstanced', () => {
  const pts: [number, number][] = [
    [0, 0],
    [500, 20],
    [10, 5],
    [510, 600],
  ];

  it('인스턴스를 칸별로 나누고 순서·행렬·인스턴스 속성·색을 그대로 옮긴다', () => {
    const mesh = instanced(pts);
    const tiles = splitInstanced(mesh, 300);
    expect(tiles.map((t) => t.count)).toEqual([2, 1, 1]);
    const first = tiles[0]!;
    const m = new Matrix4();
    first.getMatrixAt(1, m);
    expect(new Vector3().setFromMatrixPosition(m).toArray()).toEqual([10, 1, 5]);
    expect(Array.from((first.geometry.getAttribute('aStyle') as InstancedBufferAttribute).array)).toEqual([0, 0, 2, 20]);
    const c = new Color();
    first.getColorAt(1, c);
    expect(c.r).toBeCloseTo(0.2);
    expect(tiles[2]!.geometry.getAttribute('aStyle').getX(0)).toBe(3);
  });

  it('바탕 정점·색인 버퍼는 원본과 같이 쓴다(GPU 메모리 추가 없음)', () => {
    const mesh = instanced(pts);
    const tiles = splitInstanced(mesh, 300);
    for (const t of tiles) {
      expect(t.geometry.getAttribute('position')).toBe(mesh.geometry.getAttribute('position'));
      expect(t.geometry.index).toBe(mesh.geometry.index);
      expect(t.material).toBe(mesh.material);
    }
  });

  it('그림자·층·그리기 순서·깊이 재질·이름을 물려받는다', () => {
    const mesh = instanced(pts);
    for (const t of splitInstanced(mesh, 300)) {
      expect(t.castShadow).toBe(true);
      expect(t.receiveShadow).toBe(false);
      expect(t.layers.mask).toBe(mesh.layers.mask);
      expect(t.renderOrder).toBe(2);
      expect(t.customDepthMaterial).toBe(mesh.customDepthMaterial);
      expect(t.name.startsWith('buildings')).toBe(true);
    }
  });

  it('경계구는 자기 칸의 인스턴스만 감싼다(화면 밖 칸을 통째로 건너뛰게)', () => {
    const tiles = splitInstanced(instanced(pts), 300);
    const s = tiles[2]!.boundingSphere!;
    expect(s.center.distanceTo(new Vector3(510, 1, 600))).toBeLessThan(0.01);
    expect(s.radius).toBeLessThan(3);
  });

  it('모두 한 칸이면 원본을 그대로 돌려준다', () => {
    const mesh = instanced([
      [0, 0],
      [5, 5],
    ]);
    const tiles = splitInstanced(mesh, 300);
    expect(tiles).toEqual([mesh]);
  });

  it('반사 프로브 선택은 원본 기준으로 고정한다(나눠서 작아진 칸이 새로 비치지 않게)', () => {
    // 충분히 크지만(지름 10m) 삼각형이 많아(4000 × 12) 원본은 프로브에 비치지 않는다. 나눈 칸(2000 × 12)만 보면 비칠 크기다.
    const many = Array.from({ length: 4000 }, (_, i): [number, number] => [(i % 2) * 600, Math.floor(i / 2) * 0.1]);
    const mesh = instanced(many, 6);
    const tiles = splitInstanced(mesh, 300);
    expect(tiles.length).toBe(2);
    const root = new Mesh();
    root.add(...tiles);
    const probe = new ReflectionProbe(undefined as never, undefined as never, { enabled: false, size: 0, facesPerFrame: 0 });
    probe.addScenery(root);
    for (const t of tiles) expect(t.layers.isEnabled(PROBE_LAYER)).toBe(false);
  });
});

describe('splitIndexed', () => {
  /** 4×1칸 띠(칸 폭 100m): 삼각형 8개. */
  function strip(): Mesh {
    const pos: number[] = [];
    for (let i = 0; i <= 4; i++) pos.push(i * 100, 0, 0, i * 100, 0, 100);
    const idx: number[] = [];
    for (let i = 0; i < 4; i++) {
      const a = i * 2;
      idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
    g.setIndex(idx);
    const m = new Mesh(g, new MeshStandardMaterial());
    m.receiveShadow = true;
    return m;
  }

  it('삼각형을 무게중심 칸별로 나누고 정점 버퍼는 같이 쓴다', () => {
    const mesh = strip();
    const tiles = splitIndexed(mesh, 200);
    expect(tiles.length).toBe(2);
    const all = tiles.flatMap((t) => Array.from(t.geometry.index!.array));
    expect(all.length).toBe(mesh.geometry.index!.count);
    expect([...all].sort((a, b) => a - b)).toEqual(Array.from(mesh.geometry.index!.array).sort((a, b) => a - b));
    for (const t of tiles) {
      expect(t.geometry.getAttribute('position')).toBe(mesh.geometry.getAttribute('position'));
      expect(t.receiveShadow).toBe(true);
    }
  });

  it('경계구는 그 칸 삼각형이 쓰는 정점만 감싼다', () => {
    const tiles = splitIndexed(strip(), 200);
    const s = tiles[0]!.geometry.boundingSphere!;
    // 첫 칸: x 0~200(무게중심 x < 200인 삼각형)
    expect(s.center.x).toBeLessThan(150);
    expect(s.radius).toBeLessThan(160);
  });

  it('모두 한 칸이면 원본 그대로', () => {
    const mesh = strip();
    expect(splitIndexed(mesh, 10_000)).toEqual([mesh]);
  });
});

describe('tileSizeFor', () => {
  it('넓은 쪽을 나눔 수로 나눈 크기(하한 이상)', () => {
    expect(tileSizeFor(0, 3000, 0, 1200, 3, 500)).toBe(1000);
    expect(tileSizeFor(0, 900, 0, 600, 3, 500)).toBe(500);
  });
});

describe('boundedGrid', () => {
  it('범위 모서리에 맞춘 나눔 수² 칸(끝 점은 끝 칸)', () => {
    const key = boundedGrid(100, 3100, 0, 3000, 3, 500);
    const keys = new Set<number>();
    for (let x = 100; x <= 3100; x += 50) for (let z = 0; z <= 3000; z += 50) keys.add(key(x, z));
    expect(keys.size).toBe(9);
  });
});

describe('splitScenery', () => {
  it('삼각형이 적은 메시는 나누지 않는다(그리기 횟수만 는다)', () => {
    const mesh = instanced([
      [0, 0],
      [3000, 3000],
    ]);
    expect(splitScenery(mesh, { minTriangles: 50_000, divisions: 3, minSize: 500 })).toEqual([mesh]);
  });

  it('삼각형이 많은 인스턴싱은 범위를 나눔 수 칸 이하로 나눈다', () => {
    const pts = Array.from({ length: 5000 }, (_, i): [number, number] => [(i * 37) % 3000, (i * 91) % 3000]);
    const tiles = splitScenery(instanced(pts), { minTriangles: 50_000, divisions: 3, minSize: 500 });
    expect(tiles.length).toBeGreaterThan(1);
    expect(tiles.length).toBeLessThanOrEqual(9);
    expect(tiles.reduce((n, t) => n + (t as InstancedMesh).count, 0)).toBe(5000);
  });
});
