import { describe, expect, it } from 'vitest';
import { SEAWALL, planRocks, rockReach, seawallGeometry, seawallProfile } from './seawall';
import { shoreField } from './shoreField';

const LEVEL = -1.2;
/** 굽은 해안선: x −300~300, 10m 간격. */
const EDGE: [number, number][] = [];
for (let x = -300; x <= 300; x += 10) EDGE.push([x, -200 + Math.sin(x / 70) * 25 + (x > 100 ? (x - 100) * 0.2 : 0)]);
const field = shoreField(EDGE);

describe('안벽 단면', () => {
  const p = seawallProfile(0.5, LEVEL);

  it('안쪽 보도 끝 → 갓돌(폭 0.6m, 위로 솟고 모서리를 깎음) → 수직 면 → 물 아래까지', () => {
    const s = p.map((q) => q[0]);
    const y = p.map((q) => q[1]);
    expect(Math.min(...s)).toBeCloseTo(-SEAWALL.apron, 5);
    // 갓돌 윗면: 보도보다 높고 폭 ≈ 0.6m
    const top = Math.max(...y);
    expect(top).toBeGreaterThan(0.5);
    const capTop = p.filter((q) => Math.abs(q[1] - top) < 1e-6).map((q) => q[0]);
    // 평평한 윗면 + 깎은 모서리 = 갓돌 폭
    expect(Math.max(...capTop) - Math.min(...capTop) + SEAWALL.chamfer).toBeCloseTo(SEAWALL.cap, 5);
    // 수직 면은 수면보다 2m 이상 아래까지
    expect(Math.min(...y)).toBeLessThan(LEVEL - 2);
    // 단면의 가장 바다 쪽은 해안선에서 10cm 안
    expect(Math.max(...s)).toBeLessThanOrEqual(0.1);
  });
});

describe('안벽 지오메트리', () => {
  const { wall: g, apron } = seawallGeometry(EDGE, () => 0.5, LEVEL);
  const pos = g.getAttribute('position');
  const nor = g.getAttribute('normal');

  it('모든 정점이 해안선을 따라간다: 벽은 해안 거리 −갓돌 폭 ~ +10cm, 보도는 −보도 폭 ~ −갓돌 폭', () => {
    for (let i = 0; i < pos.count; i++) {
      const d = field.distance(pos.getX(i), pos.getZ(i));
      expect(d).toBeGreaterThan(-SEAWALL.cap - 0.1);
      expect(d).toBeLessThan(0.15);
    }
    const ap = apron.getAttribute('position');
    for (let i = 0; i < ap.count; i++) {
      const d = field.distance(ap.getX(i), ap.getZ(i));
      expect(d).toBeGreaterThan(-SEAWALL.apron * 1.6);
      expect(d).toBeLessThan(-SEAWALL.cap + 0.1);
      // 보도는 위를 향한다.
      expect(apron.getAttribute('normal').getY(i)).toBeGreaterThan(0.9);
    }
  });

  it('수직 면(물 닿는 곳) 정점은 해안선 위에 있고 법선은 바다 쪽을 향한다', () => {
    let n = 0;
    for (let i = 0; i < pos.count; i++) {
      // 수직 면 아래 끝(물속): 법선이 수평인 정점
      if (pos.getY(i) > LEVEL - 2) continue;
      if (Math.abs(nor.getY(i)) > 0.2) continue;
      n++;
      const x = pos.getX(i);
      const z = pos.getZ(i);
      expect(Math.abs(field.distance(x, z))).toBeLessThan(0.08);
      // 법선 방향으로 1m 가면 바다 쪽으로 멀어진다.
      expect(field.distance(x + nor.getX(i), z + nor.getZ(i))).toBeGreaterThan(0.5);
    }
    expect(n).toBeGreaterThanOrEqual(EDGE.length);
  });

  it('법선은 단위 길이, 세계 좌표 uv(텍스처 한 장 = texTile m)가 있다', () => {
    for (let i = 0; i < nor.count; i += 7) expect(Math.hypot(nor.getX(i), nor.getY(i), nor.getZ(i))).toBeCloseTo(1, 4);
    const uv = g.getAttribute('uv');
    expect(uv.count).toBe(pos.count);
    let maxU = 0;
    for (let i = 0; i < uv.count; i++) maxU = Math.max(maxU, uv.getX(i));
    // 해안선 길이(≈ 600m 이상)만큼 u가 늘어난다.
    expect(maxU * SEAWALL.texTile).toBeGreaterThan(600);
  });
});

describe('방파석 배치', () => {
  const rocks = planRocks(EDGE, LEVEL, { seed: 3 });

  it('모두 물속(해안 거리 0.3~6m)에 놓이고 반쯤 잠긴다', () => {
    expect(rocks.length).toBeGreaterThan(20);
    for (const r of rocks) {
      const d = field.distance(r.x, r.z);
      expect(d).toBeGreaterThan(0.3);
      expect(d).toBeLessThan(6);
      expect(r.y).toBeLessThan(LEVEL + r.size * 0.4);
      expect(r.y).toBeGreaterThan(LEVEL - r.size * 0.6);
      expect(r.size).toBeGreaterThanOrEqual(1);
      expect(r.size).toBeLessThanOrEqual(2.8);
    }
  });

  it('띄엄띄엄 구간(덩어리)으로 놓여 해안선 대부분은 비어 있다', () => {
    const covered = new Set(rocks.map((r) => Math.floor(r.x / 20)));
    const all = Math.ceil((EDGE[EDGE.length - 1]![0] - EDGE[0]![0]) / 20);
    expect(covered.size).toBeLessThan(all * 0.7);
    expect(covered.size).toBeGreaterThan(all * 0.15);
  });

  it('제외 구역(관중석·피트 앞)에는 놓지 않는다, 시드가 같으면 같은 배치', () => {
    const ex = planRocks(EDGE, LEVEL, { seed: 3, excluded: (x) => x > -100 && x < 100 });
    expect(ex.some((r) => r.x > -100 && r.x < 100)).toBe(false);
    expect(planRocks(EDGE, LEVEL, { seed: 3 })).toEqual(rocks);
  });

  it('바위 바깥 끝(해안 거리) 표: 바위가 있는 x에서 그 바위의 바깥 끝 이상, 없는 곳은 0', () => {
    const reach = rockReach(field, rocks);
    expect(reach.length).toBe(field.count);
    for (const r of rocks) {
      const i = Math.round((r.x - field.x0) / field.step);
      expect(reach[i]!).toBeGreaterThanOrEqual(field.distance(r.x, r.z));
    }
    const empty = [...reach].filter((v) => v === 0).length;
    expect(empty).toBeGreaterThan(field.count * 0.3);
  });
});
