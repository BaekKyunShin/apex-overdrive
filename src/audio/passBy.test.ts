import { describe, expect, it } from 'vitest';
import { bankedTrack } from '../sim/vehicle/testTracks';
import { airRush, PassBySounds, PassByTracker, roadRoar, wallJoints, whooshShape, windGain, type PassByEvent, type PassByListener } from './passBy';

const DT = 1 / 60;

/** +Z로 달리는 청취자(전방 (0,1), 왼쪽 = +X). */
function listener(z: number, x = 0): PassByListener {
  return { x, z, fx: 0, fz: 1 };
}

/** z0에서 속도 v로 seconds 동안 달리며 생긴 사건을 모은다. */
function drive(tracker: PassByTracker, xs: number[], zs: number[], v: number, seconds: number, z0 = 0): PassByEvent[] {
  const out: PassByEvent[] = [];
  for (let t = 0, z = z0; t < seconds; t += DT, z += v * DT) tracker.update(DT, listener(z), xs, zs, out);
  return out;
}

describe('PassByTracker', () => {
  it('옆의 고정 물체를 앞에서 뒤로 지나칠 때 한 번 소리를 내고, 왼쪽 물체는 왼쪽(음수 팬)이다', () => {
    const t = new PassByTracker('lamp');
    const ev = drive(t, [3], [40], 50, 2);
    expect(ev).toHaveLength(1);
    expect(ev[0]!.kind).toBe('lamp');
    expect(ev[0]!.pan).toBeLessThan(0);
    expect(ev[0]!.distance).toBeCloseTo(3, 5);
    expect(ev[0]!.speed).toBeCloseTo(50, 0);
    expect(ev[0]!.overtaken).toBe(false);
  });

  it('오른쪽 물체는 오른쪽(양수 팬)이다', () => {
    const ev = drive(new PassByTracker('lamp'), [-4], [40], 50, 2);
    expect(ev).toHaveLength(1);
    expect(ev[0]!.pan).toBeGreaterThan(0);
  });

  it('옆으로 너무 멀거나, 너무 느리면 소리를 내지 않는다', () => {
    expect(drive(new PassByTracker('lamp', { maxDistance: 10 }), [14], [40], 50, 2)).toHaveLength(0);
    expect(drive(new PassByTracker('lamp', { minSpeed: 12 }), [3], [10], 8, 3)).toHaveLength(0);
  });

  it('여러 물체를 차례로 지나치면 물체마다 한 번씩', () => {
    const xs = [3, -3, 3, -3];
    const zs = [20, 40, 60, 80];
    const ev = drive(new PassByTracker('lamp'), xs, zs, 60, 2);
    expect(ev.map((e) => Math.sign(e.pan))).toEqual([-1, 1, -1, 1]);
  });

  it('지나치기 조금 전에(약 leadTime 앞) 소리를 시작해 가장 큰 순간이 옆을 지날 때와 맞는다', () => {
    const t = new PassByTracker('lamp', { leadTime: 0.1 });
    const out: PassByEvent[] = [];
    let firedAt = -1;
    for (let z = 0; z < 80 && firedAt < 0; z += 50 * DT) {
      t.update(DT, listener(z), [3], [40], out);
      if (out.length) firedAt = z;
    }
    expect(40 - firedAt).toBeGreaterThan(3.5);
    expect(40 - firedAt).toBeLessThan(6.5);
  });

  it('순간이동(리셋)으로 한 프레임에 크게 넘어가면 소리를 내지 않는다', () => {
    const t = new PassByTracker('lamp');
    const out: PassByEvent[] = [];
    t.update(DT, listener(0), [3], [40], out);
    t.update(DT, listener(41), [3], [40], out);
    expect(out).toHaveLength(0);
  });

  it('움직이는 차: 내가 앞지르면 overtaken=false, 뒤에서 나를 앞지르면 overtaken=true, 상대 속도로 잰다', () => {
    const t = new PassByTracker('car');
    const out: PassByEvent[] = [];
    // 상대 차는 왼쪽 2.5m에서 40m/s, 나는 55m/s → 내가 15m/s로 앞지름
    for (let k = 0; k < 120; k++) t.update(DT, listener(k * 55 * DT), [2.5], [10 + k * 40 * DT], out);
    expect(out).toHaveLength(1);
    expect(out[0]!.overtaken).toBe(false);
    expect(out[0]!.speed).toBeCloseTo(15, 0);
    const t2 = new PassByTracker('car');
    const out2: PassByEvent[] = [];
    // 오른쪽 뒤 15m에서 시작한 상대 차가 70m/s로 나(50m/s)를 앞지름
    for (let k = 0; k < 120; k++) t2.update(DT, listener(k * 50 * DT), [-2.5], [-15 + k * 70 * DT], out2);
    expect(out2).toHaveLength(1);
    expect(out2[0]!.overtaken).toBe(true);
    expect(out2[0]!.pan).toBeGreaterThan(0);
  });

  it('물체 수가 바뀌면 기억을 새로 시작한다(엉뚱한 소리 없음)', () => {
    const t = new PassByTracker('car');
    const out: PassByEvent[] = [];
    t.update(DT, listener(0), [2, 2], [10, -10], out);
    t.update(DT, listener(1), [2], [-10], out);
    expect(out).toHaveLength(0);
  });
});

describe('whooshShape', () => {
  const base: PassByEvent = { kind: 'lamp', pan: -0.85, distance: 3, speed: 40, overtaken: false };

  it('빠를수록 크고 높고 짧다', () => {
    const slow = whooshShape({ ...base, speed: 25 });
    const fast = whooshShape({ ...base, speed: 70 });
    expect(fast.gain).toBeGreaterThan(slow.gain);
    expect(fast.freq).toBeGreaterThan(slow.freq);
    expect(fast.attack + fast.release).toBeLessThan(slow.attack + slow.release);
  });

  it('멀수록 작다', () => {
    expect(whooshShape({ ...base, distance: 8 }).gain).toBeLessThan(whooshShape({ ...base, distance: 2 }).gain);
  });

  it('지나가며 음높이가 내려가고(도플러), 팬은 그대로 전달하며, 크기는 0~1', () => {
    for (const kind of ['lamp', 'joint', 'car'] as const)
      for (const speed of [15, 40, 90]) {
        const s = whooshShape({ ...base, kind, speed, distance: 1 });
        expect(s.freqEnd).toBeLessThan(s.freq);
        expect(s.pan).toBe(-0.85);
        expect(s.gain).toBeGreaterThan(0);
        expect(s.gain).toBeLessThanOrEqual(1);
        expect(s.attack).toBeGreaterThan(0);
        expect(s.release).toBeGreaterThan(0);
      }
  });

  it('차는 가로등보다, 가로등은 벽 이음매보다 크다', () => {
    const g = (kind: PassByEvent['kind']): number => whooshShape({ ...base, kind }).gain;
    expect(g('car')).toBeGreaterThan(g('lamp'));
    expect(g('lamp')).toBeGreaterThan(g('joint'));
  });
});

describe('바람·노면 소리', () => {
  it('바람은 속도의 제곱으로 커진다', () => {
    expect(windGain(0)).toBe(0);
    expect(windGain(40) / windGain(20)).toBeCloseTo(4, 5);
    expect(windGain(200)).toBeLessThanOrEqual(0.5);
  });

  it('공기 가르는 소리는 저속에서 0, 빨라지면 커지고 높아진다', () => {
    expect(airRush(10).gain).toBe(0);
    expect(airRush(60).gain).toBeGreaterThan(airRush(35).gain);
    expect(airRush(60).freq).toBeGreaterThan(airRush(35).freq);
  });

  it('노면 굴림 소리는 서 있으면 0, 속도와 함께 커지고 높아진다(상한 있음)', () => {
    expect(roadRoar(0).gain).toBe(0);
    expect(roadRoar(30).gain).toBeGreaterThan(roadRoar(10).gain);
    expect(roadRoar(60).freq).toBeGreaterThan(roadRoar(20).freq);
    expect(roadRoar(120).gain).toBeLessThanOrEqual(0.5);
  });
});

describe('wallJoints', () => {
  it('양쪽 벽을 따라 일정 간격으로 이음매를 놓고, 각 점은 벽 위에 있다', () => {
    const track = bankedTrack();
    const j = wallJoints(track, 12);
    const perSide = Math.floor(track.length / 12);
    expect(j.xs.length).toBe(perSide * 2);
    for (let k = 0; k < perSide; k += 7) {
      const i = Math.round((k * 12) / track.spacing) % track.count;
      const dx = j.xs[k]! - track.px[i]!;
      const dz = j.zs[k]! - track.pz[i]!;
      // 뱅크 트랙은 횡벡터가 기울어 있어 수평 거리 = 벽 거리 × 횡벡터 수평 성분(장식 배치와 같은 방식)
      expect(Math.hypot(dx, dz)).toBeCloseTo(track.wallLeft[i]! * Math.hypot(track.lx[i]!, track.lz[i]!), 3);
      expect(dx * track.lx[i]! + dz * track.lz[i]!).toBeGreaterThan(0);
    }
  });
});

describe('PassBySounds', () => {
  it('가로등·벽 이음매·상대 차를 지나칠 때마다 모양을 정해 재생 함수를 부른다', () => {
    const sounds = new PassBySounds({ xs: [3], zs: [30] }, { xs: [-2], zs: [50] });
    const played: { pan: number }[] = [];
    for (let k = 0; k < 90; k++) {
      const z = k * 50 * DT;
      sounds.update(DT, listener(z), { xs: [1.8], zs: [20 + k * 30 * DT] }, (s) => played.push(s));
    }
    // 가로등(왼쪽), 이음매(오른쪽), 상대 차(왼쪽) 세 번
    expect(played).toHaveLength(3);
    expect(played.filter((p) => p.pan < 0)).toHaveLength(2);
  });
});
