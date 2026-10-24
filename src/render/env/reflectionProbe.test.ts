import { BoxGeometry, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, Points, BufferGeometry, Vector3, Quaternion } from 'three';
import { describe, expect, it } from 'vitest';
import { FaceCycle, meshTraits, probeSettings, probeWorthy, sortStrip, stripRange } from './reflectionProbe';

describe('probeSettings(품질별 반사 프로브)', () => {
  it('높음은 256 해상도로 한 프레임에 면 2개(3프레임마다 전체)', () => {
    const s = probeSettings('high');
    expect(s.enabled).toBe(true);
    expect(s.size).toBe(256);
    expect(s.facesPerFrame).toBe(2);
    expect(6 / s.facesPerFrame).toBe(3);
  });

  it('중간은 더 낮은 해상도에 더 느리게(6프레임마다 전체)', () => {
    const high = probeSettings('high');
    const mid = probeSettings('medium');
    expect(mid.enabled).toBe(true);
    expect(mid.size).toBeLessThan(high.size);
    expect(mid.facesPerFrame).toBeLessThan(high.facesPerFrame);
    expect(6 / mid.facesPerFrame).toBe(6);
  });

  it('낮음은 끈다(기존 구운 반사맵 사용)', () => {
    expect(probeSettings('low').enabled).toBe(false);
  });

  it('반환값을 고쳐도 표가 바뀌지 않는다', () => {
    const a = probeSettings('high');
    a.size = 8;
    expect(probeSettings('high').size).toBe(256);
  });
});

describe('FaceCycle(면 순환 갱신)', () => {
  it('면 2개씩이면 3번에 6면을 한 번씩 다 돈다', () => {
    const c = new FaceCycle(2);
    const seen = [c.next(), c.next(), c.next()].flat();
    expect([...seen].sort()).toEqual([0, 1, 2, 3, 4, 5]);
    expect(c.next()).toEqual(seen.slice(0, 2));
  });

  it('면 1개씩이면 6번에 전부 돈다', () => {
    const c = new FaceCycle(1);
    const seen = Array.from({ length: 6 }, () => c.next()).flat();
    expect([...seen].sort()).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it('옆면(±X, ±Z)을 위아래(±Y)보다 먼저 갱신한다', () => {
    const c = new FaceCycle(1);
    const firstFour = Array.from({ length: 4 }, () => c.next()).flat();
    expect([...firstFour].sort()).toEqual([0, 1, 4, 5]);
  });

  it('전체 요청이면 6면을 한 번에 주고 순환은 처음부터 다시 시작한다', () => {
    const c = new FaceCycle(2);
    c.next();
    expect([...c.next(true)].sort()).toEqual([0, 1, 2, 3, 4, 5]);
    const again = new FaceCycle(2);
    expect(c.next()).toEqual(again.next());
  });
});

describe('트랙 띠 구간(차 주변만 그리기)', () => {
  // 길이 100m 트랙, 삼각형 10개가 진행거리 5, 15, … 95m에 뒤섞여 있다.
  const stations = new Float32Array([55, 5, 95, 25, 15, 75, 35, 85, 45, 65]);
  const strip = sortStrip(stations, 100);

  it('진행거리 순으로 정렬하고 한 바퀴 뒤(+길이)를 이어 붙인다', () => {
    expect(strip.order.length).toBe(20);
    expect(Array.from(strip.keys.slice(0, 10))).toEqual([5, 15, 25, 35, 45, 55, 65, 75, 85, 95]);
    expect(Array.from(strip.keys.slice(10))).toEqual([105, 115, 125, 135, 145, 155, 165, 175, 185, 195]);
    expect(stations[strip.order[0]!]).toBe(5);
    expect(strip.order[10]).toBe(strip.order[0]);
  });

  it('차 앞뒤 반경 안의 삼각형만 고른다', () => {
    const r = stripRange(strip.keys, 50, 12, 100);
    const picked = Array.from(strip.order.slice(r.start, r.start + r.count)).map((i) => stations[i]);
    expect(picked).toEqual([45, 55]);
  });

  it('출발선 근처는 한 바퀴 이음매를 넘어 이어 고른다', () => {
    const r = stripRange(strip.keys, 2, 14, 100);
    const picked = Array.from(strip.order.slice(r.start, r.start + r.count)).map((i) => stations[i]);
    expect(picked).toEqual([95, 5, 15]);
    const r2 = stripRange(strip.keys, 98, 14, 100);
    const picked2 = Array.from(strip.order.slice(r2.start, r2.start + r2.count)).map((i) => stations[i]);
    expect(picked2).toEqual([85, 95, 5]);
  });

  it('반경이 트랙 절반을 넘으면 전체를 한 번씩만 그린다', () => {
    const r = stripRange(strip.keys, 30, 80, 100);
    expect(r.count).toBe(10);
  });
});

describe('프로브에 넣을 메시 고르기', () => {
  const traits = (o: Parameters<typeof meshTraits>[0]) => meshTraits(o)!;

  it('건물처럼 크게 늘린 인스턴스는 넣는다(기하가 단위 상자여도)', () => {
    const m = new InstancedMesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial(), 3);
    for (let i = 0; i < 3; i++) m.setMatrixAt(i, new Matrix4().compose(new Vector3(i * 50, 0, 0), new Quaternion(), new Vector3(20, 60, 20)));
    expect(probeWorthy(traits(m))).toBe(true);
  });

  it('작은 소품 인스턴스(벤치·관중 등)는 뺀다', () => {
    const m = new InstancedMesh(new BoxGeometry(0.6, 0.5, 1.2), new MeshStandardMaterial(), 400);
    for (let i = 0; i < 400; i++) m.setMatrixAt(i, new Matrix4().makeTranslation(i * 3, 0, 0));
    expect(probeWorthy(traits(m))).toBe(false);
  });

  it('작아도 빛나는 것(가로등 머리)은 넣는다', () => {
    const head = new InstancedMesh(new BoxGeometry(0.4, 0.15, 0.9), new MeshStandardMaterial({ emissive: 0xffddaa, emissiveIntensity: 2 }), 50);
    expect(probeWorthy(traits(head))).toBe(true);
  });

  it('삼각형이 너무 많은 큰 메시(바닥 지형)는 뺀다', () => {
    const g = new BufferGeometry();
    g.setIndex(new Array(3 * 120_000).fill(0));
    g.setAttribute('position', new (BoxGeometry as unknown as { new (): BufferGeometry })().getAttribute('position'));
    const terrain = new Mesh(g, new MeshStandardMaterial());
    terrain.geometry.boundingSphere = { radius: 2000, center: new Vector3() } as never;
    expect(probeWorthy(traits(terrain))).toBe(false);
  });

  it('카메라마다 상태를 바꾸는 메시(onBeforeRender)는 뺀다', () => {
    const m = new Mesh(new BoxGeometry(10, 10, 10), new MeshStandardMaterial());
    m.onBeforeRender = () => {
      /* LOD 갱신 등 */
    };
    expect(probeWorthy(traits(m))).toBe(false);
  });

  it('입자(점)는 메시가 아니므로 고르지 않는다', () => {
    expect(meshTraits(new Points(new BufferGeometry(), new MeshBasicMaterial()))).toBeNull();
  });
});
