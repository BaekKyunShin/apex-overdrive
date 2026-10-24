import { describe, expect, it } from 'vitest';
import { ROOM_BACK, ROOM_COUNT, ROOM_SCENES, paintRoom, projectRoom, roomRayHit } from './interiorAtlas';
import { ROOM_KIND, ROOM_LAYERS, ROOM_LAYERS_PER_KIND } from './windowRooms';

describe('한 점 투시 방 투영', () => {
  const [w, h, d] = [6, 3, 8];

  it('창 면(z=0)은 그림 전체, 뒷벽은 가운데 ROOM_BACK 크기', () => {
    expect(projectRoom(0, 0, 0, w, h, d)).toEqual([0, 0]);
    expect(projectRoom(w, h, 0, w, h, d)).toEqual([1, 1]);
    const [u0, v0] = projectRoom(0, 0, d, w, h, d);
    const [u1, v1] = projectRoom(w, h, d, w, h, d);
    expect(u1 - u0).toBeCloseTo(ROOM_BACK, 12);
    expect(v1 - v0).toBeCloseTo(ROOM_BACK, 12);
    expect(projectRoom(w / 2, h / 2, d * 0.7, w, h, d)).toEqual([0.5, 0.5]);
  });

  it('픽셀 광선이 닿은 점을 다시 투영하면 같은 픽셀(방 벽·바닥·천장)', () => {
    for (let i = 0; i < 400; i++) {
      const u = ((i * 0.618) % 1) * 0.98 + 0.01;
      const v = ((i * 0.414 + 0.3) % 1) * 0.98 + 0.01;
      const hit = roomRayHit(u, v, w, h, d);
      const [pu, pv] = projectRoom(hit.x, hit.y, hit.z, w, h, d);
      expect(pu).toBeCloseTo(u, 9);
      expect(pv).toBeCloseTo(v, 9);
      expect(hit.z).toBeGreaterThanOrEqual(0);
      expect(hit.z).toBeLessThanOrEqual(d + 1e-9);
    }
  });

  it('위쪽 가장자리는 천장, 아래쪽은 바닥, 가운데는 뒷벽', () => {
    expect(roomRayHit(0.5, 0.97, w, h, d).face).toBe('ceil');
    expect(roomRayHit(0.5, 0.03, w, h, d).face).toBe('floor');
    expect(roomRayHit(0.03, 0.5, w, h, d).face).toBe('left');
    expect(roomRayHit(0.97, 0.5, w, h, d).face).toBe('right');
    expect(roomRayHit(0.5, 0.5, w, h, d).face).toBe('back');
  });
});

describe('방 그림', () => {
  const SIZE = 64;

  it('사무실 6장 + 집 6장 = 셰이더 층 수', () => {
    expect(ROOM_COUNT).toBe(ROOM_LAYERS);
    expect(ROOM_SCENES.filter((s) => s.kind === ROOM_KIND.office)).toHaveLength(ROOM_LAYERS_PER_KIND);
    expect(ROOM_SCENES.slice(0, ROOM_LAYERS_PER_KIND).every((s) => s.kind === ROOM_KIND.office)).toBe(true);
  });

  it('같은 방은 늘 같은 그림(결정적)', () => {
    const a = paintRoom(3, SIZE);
    const b = paintRoom(3, SIZE);
    expect(a.data).toEqual(b.data);
    expect(a.data.length).toBe(SIZE * SIZE * 4);
  });

  it('방마다 그림이 다르고, 밋밋하지 않다(반사율 분산)', () => {
    const lums: number[] = [];
    for (let i = 0; i < ROOM_COUNT; i++) {
      const { data, avg } = paintRoom(i, SIZE);
      let s = 0;
      let s2 = 0;
      const n = SIZE * SIZE;
      for (let p = 0; p < n; p++) {
        const l = (data[p * 4]! + data[p * 4 + 1]! + data[p * 4 + 2]!) / (3 * 255);
        s += l;
        s2 += l * l;
      }
      const mean = s / n;
      expect(s2 / n - mean * mean).toBeGreaterThan(0.002);
      // 평균 반사율(선형)과 평균 밤 조명은 적당한 범위
      expect(avg[0] + avg[1] + avg[2]).toBeGreaterThan(0.1);
      expect(avg[0] + avg[1] + avg[2]).toBeLessThan(1.8);
      expect(avg[3]).toBeGreaterThan(0.05);
      expect(avg[3]).toBeLessThan(0.9);
      lums.push(mean);
    }
    expect(new Set(lums.map((l) => l.toFixed(3))).size).toBeGreaterThan(ROOM_COUNT - 2);
  });

  it('사무실 천장에는 불 켜진 조명 기구(알파 최대)가 있다', () => {
    const size = 128;
    for (let i = 0; i < ROOM_LAYERS_PER_KIND; i++) {
      const { data } = paintRoom(i, size);
      let lit = 0;
      // 그림 위쪽 띠(천장)
      for (let y = Math.floor(size * 0.8); y < size; y++) for (let x = 0; x < size; x++) if (data[(y * size + x) * 4 + 3]! >= 250) lit++;
      expect(lit).toBeGreaterThan(0);
    }
  });
});
