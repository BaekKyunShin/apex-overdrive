import { describe, expect, it } from 'vitest';
import { G, SEA_WAVES, WIND_DIR, gerstner, lodFade, seaHeightStats, shoreFade, waveTerms, wavesGlsl, type Wave } from './waves';

const len = (x: number, y: number, z: number): number => Math.hypot(x, y, z);

describe('거스트너 파', () => {
  it('바다 파는 긴 너울 2 + 중간 2 + 짧은 2, 가파름 합이 0.9 미만이다', () => {
    expect(SEA_WAVES.map((w) => w.length)).toEqual([60, 38, 17, 11, 6, 3.5]);
    const sum = SEA_WAVES.reduce((s, w) => s + w.steep, 0);
    expect(sum).toBeLessThan(0.9);
    for (const w of SEA_WAVES) expect(w.steep).toBeGreaterThan(0);
  });

  it('바람 방향 ±40° 안에 퍼져 있고 모두 해안(+z) 쪽으로 밀려온다', () => {
    expect(Math.sin(WIND_DIR)).toBeGreaterThan(0.9);
    for (const w of SEA_WAVES) {
      const off = Math.atan2(Math.sin(w.dir - WIND_DIR), Math.cos(w.dir - WIND_DIR));
      expect(Math.abs(off)).toBeLessThanOrEqual((40 * Math.PI) / 180);
      expect(Math.sin(w.dir)).toBeGreaterThan(0);
    }
  });

  it('진폭은 가파름/파수, 위상 속도는 심해 분산 관계 ω = √(gk)', () => {
    const [t] = waveTerms([{ dir: 0, length: 20, steep: 0.1 }]);
    const k = (2 * Math.PI) / 20;
    expect(t!.k).toBeCloseTo(k, 12);
    expect(t!.a).toBeCloseTo(0.1 / k, 12);
    expect(t!.omega).toBeCloseTo(Math.sqrt(G * k), 12);
    expect(t!.dx).toBeCloseTo(1, 12);
    expect(t!.dz).toBeCloseTo(0, 12);
  });

  it('법선은 단위 길이이고 위(+y)를 향한다', () => {
    for (const amp of [0.5, 1, 1.7, 3]) {
      for (let i = 0; i < 200; i++) {
        const r = gerstner(i * 7.3 - 500, i * -3.1 + 80, i * 0.37, SEA_WAVES, amp);
        expect(len(r.nx, r.ny, r.nz)).toBeCloseTo(1, 9);
        expect(r.ny).toBeGreaterThan(0);
      }
    }
  });

  it('진폭 배수 0이면 변위 0, 법선 (0,1,0)', () => {
    for (let i = 0; i < 20; i++) {
      const r = gerstner(i * 11, -i * 5, i, SEA_WAVES, 0);
      expect([r.dx, r.dy, r.dz].map(Math.abs)).toEqual([0, 0, 0]);
      expect(r.nx).toBeCloseTo(0, 12);
      expect(r.ny).toBeCloseTo(1, 12);
      expect(r.nz).toBeCloseTo(0, 12);
    }
  });

  it('파 하나만 쓰면 주기 T = 2π/ω 뒤 같은 높이·법선', () => {
    const one: Wave[] = [SEA_WAVES[0]!];
    const [t] = waveTerms(one);
    const period = (2 * Math.PI) / t!.omega;
    expect(period).toBeCloseTo(Math.sqrt((2 * Math.PI * 60) / G), 9);
    for (let i = 0; i < 10; i++) {
      const a = gerstner(i * 13.7, i * -4.2, 3.3, one, 1);
      const b = gerstner(i * 13.7, i * -4.2, 3.3 + period, one, 1);
      expect(b.dy).toBeCloseTo(a.dy, 9);
      expect(b.nx).toBeCloseTo(a.nx, 9);
    }
  });

  it('높이는 어디서나 진폭 합을 넘지 않는다', () => {
    const terms = waveTerms(SEA_WAVES);
    const bound = terms.reduce((s, w) => s + w.a, 0);
    for (let i = 0; i < 4000; i++) {
      const r = gerstner((i * 37.1) % 900, (i * 91.7) % 700, i * 0.11, SEA_WAVES, 1);
      expect(Math.abs(r.dy)).toBeLessThanOrEqual(bound + 1e-12);
    }
  });

  it('맑은 날(amp 1) 너울: 유의 파고 0.4~0.8m, 마루~골 상한 1m 이하', () => {
    const s = seaHeightStats(SEA_WAVES, 1);
    expect(s.significant).toBeGreaterThanOrEqual(0.4);
    expect(s.significant).toBeLessThanOrEqual(0.8);
    expect(s.crestToTroughBound).toBeLessThanOrEqual(1.0);
  });

  it('큰 진폭 배수에서도 수평 변위가 고리(접힘)를 만들지 않는다', () => {
    // 표면이 접히지 않으면 x 방향 기울기 ∂(x+dx)/∂x가 항상 양수다.
    const h = 1e-3;
    for (const amp of [1.7, 5, 20]) {
      for (let i = 0; i < 400; i++) {
        const x = (i * 3.7) % 200;
        const z = (i * 5.3) % 150;
        const a = gerstner(x, z, i * 0.2, SEA_WAVES, amp);
        const b = gerstner(x + h, z, i * 0.2, SEA_WAVES, amp);
        expect(h + b.dx - a.dx).toBeGreaterThan(0);
      }
    }
  });

  it('법선은 변위된 표면의 수치 미분과 일치한다', () => {
    const h = 1e-4;
    for (let i = 0; i < 30; i++) {
      const x = i * 9.1 - 40;
      const z = i * -6.3 + 25;
      const t = i * 0.7;
      const p = gerstner(x, z, t, SEA_WAVES, 1.4);
      const px = gerstner(x + h, z, t, SEA_WAVES, 1.4);
      const pz = gerstner(x, z + h, t, SEA_WAVES, 1.4);
      const tx = [h + px.dx - p.dx, px.dy - p.dy, px.dz - p.dz];
      const tz = [pz.dx - p.dx, pz.dy - p.dy, h + pz.dz - p.dz];
      // n = tz × tx
      const n = [tz[1]! * tx[2]! - tz[2]! * tx[1]!, tz[2]! * tx[0]! - tz[0]! * tx[2]!, tz[0]! * tx[1]! - tz[1]! * tx[0]!];
      const l = len(n[0]!, n[1]!, n[2]!);
      expect(p.nx).toBeCloseTo(n[0]! / l, 4);
      expect(p.ny).toBeCloseTo(n[1]! / l, 4);
      expect(p.nz).toBeCloseTo(n[2]! / l, 4);
    }
  });

  it('격자 간격이 파장의 1/6 이하면 그대로, 1/3 이상이면 그 파를 끈다(앨리어싱 방지)', () => {
    expect(lodFade(12, 0)).toBe(1);
    expect(lodFade(12, 2)).toBe(1);
    expect(lodFade(12, 4)).toBe(0);
    expect(lodFade(12, 3)).toBeGreaterThan(0);
    expect(lodFade(12, 3)).toBeLessThan(1);
    // 간격이 넓으면 짧은 파만 빠진다: 3.5m 파는 꺼지고 60m 너울은 남는다.
    const flat = gerstner(10, 10, 1, [SEA_WAVES[5]!], 1, 2);
    expect(flat.dy).toBe(0);
    const swell = gerstner(10, 10, 1, [SEA_WAVES[0]!], 1, 2);
    expect(swell.dy).toBe(gerstner(10, 10, 1, [SEA_WAVES[0]!], 1).dy);
  });
});

describe('해안 감쇠', () => {
  it('안벽 바로 앞 0.25, 60m 밖 1, 육지 쪽은 0.25로 고정', () => {
    expect(shoreFade(0)).toBeCloseTo(0.25, 12);
    expect(shoreFade(-30)).toBeCloseTo(0.25, 12);
    expect(shoreFade(60)).toBeCloseTo(1, 12);
    expect(shoreFade(500)).toBeCloseTo(1, 12);
  });

  it('바다 쪽으로 갈수록 단조 증가', () => {
    let prev = -Infinity;
    for (let d = -5; d <= 70; d += 0.5) {
      const f = shoreFade(d);
      expect(f).toBeGreaterThanOrEqual(prev);
      prev = f;
    }
    expect(shoreFade(30)).toBeGreaterThan(0.25);
    expect(shoreFade(30)).toBeLessThan(1);
  });
});

describe('GLSL 생성', () => {
  const src = wavesGlsl(SEA_WAVES);

  it('seaDisplace·seaDisplaceLod·seaShoreFade 함수를 만든다', () => {
    expect(src).toContain('vec3 seaDisplace(vec2 p, float t, float amp, out vec3 n)');
    expect(src).toContain('vec3 seaDisplaceLod(vec2 p, float t, float amp, float spacing, out vec3 n)');
    expect(src).toContain('float seaShoreFade(float d)');
  });

  it('파 개수만큼 항을 펼쳐 넣는다', () => {
    expect(src.match(/\/\/ wave \d+/g)?.length).toBe(SEA_WAVES.length);
    expect(wavesGlsl(SEA_WAVES.slice(0, 2)).match(/\/\/ wave \d+/g)?.length).toBe(2);
    expect(src.match(/sin\(f\)/g)?.length).toBe(SEA_WAVES.length);
  });

  it('상수는 모두 소수점이 있는 float 리터럴이다(GLSL ES는 int→float 암묵 변환이 없다)', () => {
    const body = src.replace(/\/\/[^\n]*/g, '');
    // 식별자에 붙지 않은 맨 정수(예: " 60 ")가 있으면 안 된다.
    expect(body).not.toMatch(/(?<![\w.])\d+(?![\w.])/);
  });
});
