import { describe, expect, it } from 'vitest';
import { resolveConditions, TIMES_OF_DAY, WEATHERS, SKY_META } from './conditions';

describe('resolveConditions', () => {
  it('12가지 조합 모두 유효한 범위의 값을 낸다', () => {
    for (const t of TIMES_OF_DAY) {
      for (const w of WEATHERS) {
        const c = resolveConditions(t, w);
        for (const [k, v] of Object.entries(c)) {
          if (typeof v === 'number') expect(Number.isFinite(v), `${t}/${w} ${k}`).toBe(true);
        }
        expect(c.sunIntensity).toBeGreaterThan(0);
        expect(c.fogDensity).toBeGreaterThan(0);
        expect(c.cloudCover).toBeGreaterThanOrEqual(0);
        expect(c.cloudCover).toBeLessThanOrEqual(1);
        expect(c.wetness).toBeGreaterThanOrEqual(0);
        expect(c.wetness).toBeLessThanOrEqual(1);
        expect(c.sunElevationDeg).toBeGreaterThan(0);
      }
    }
  });

  it('날씨별 그립 배수: 맑음 1, 비 0.82, 안개 1, 눈 0.68', () => {
    expect(resolveConditions('day', 'clear').grip).toBe(1);
    expect(resolveConditions('day', 'rain').grip).toBeCloseTo(0.82);
    expect(resolveConditions('night', 'fog').grip).toBe(1);
    expect(resolveConditions('sunset', 'snow').grip).toBeCloseTo(0.68);
  });

  it('밤이나 안개·비·눈에는 헤드라이트를 켜고, 맑은 낮에는 끈다', () => {
    expect(resolveConditions('day', 'clear').headlights).toBe(false);
    expect(resolveConditions('night', 'clear').headlights).toBe(true);
    expect(resolveConditions('day', 'fog').headlights).toBe(true);
    expect(resolveConditions('sunset', 'rain').headlights).toBe(true);
  });

  it('번개는 밤 비에서만 친다', () => {
    expect(resolveConditions('night', 'rain').lightning).toBe(true);
    expect(resolveConditions('day', 'rain').lightning).toBe(false);
    expect(resolveConditions('night', 'snow').lightning).toBe(false);
  });

  it('흐린 날씨는 햇빛을 줄이고 안개를 짙게 한다', () => {
    const clear = resolveConditions('day', 'clear');
    const rain = resolveConditions('day', 'rain');
    const fog = resolveConditions('day', 'fog');
    expect(rain.sunIntensity).toBeLessThan(clear.sunIntensity);
    expect(fog.fogDensity).toBeGreaterThan(rain.fogDensity);
    expect(rain.fogDensity).toBeGreaterThan(clear.fogDensity);
    expect(rain.cloudCover).toBeGreaterThan(clear.cloudCover);
  });

  it('강수 종류와 젖음', () => {
    expect(resolveConditions('day', 'rain').precipitation).toBe('rain');
    expect(resolveConditions('day', 'snow').precipitation).toBe('snow');
    expect(resolveConditions('day', 'fog').precipitation).toBe('none');
    expect(resolveConditions('day', 'rain').wetness).toBe(1);
    expect(resolveConditions('day', 'clear').wetness).toBe(0);
    expect(resolveConditions('day', 'snow').snowCover).toBeGreaterThan(0.5);
  });

  it('가로등·창문 불빛은 밤에 가장 밝다', () => {
    const day = resolveConditions('day', 'clear');
    const night = resolveConditions('night', 'clear');
    expect(night.streetLights).toBeGreaterThan(day.streetLights);
    expect(night.windowLights).toBeGreaterThan(day.windowLights);
    expect(night.stars).toBeGreaterThan(0);
    expect(day.stars).toBe(0);
  });

  it('색은 0~1 선형 RGB 세 값이다', () => {
    const c = resolveConditions('sunset', 'clear');
    for (const col of [c.sunColor, c.skyZenith, c.skyHorizon, c.fogColor, c.hemiSky, c.hemiGround]) {
      expect(col).toHaveLength(3);
      for (const x of col) {
        expect(x).toBeGreaterThanOrEqual(0);
        expect(x).toBeLessThanOrEqual(1);
      }
    }
  });
});

describe('룩뎁: 빛·노출·색 기준값', () => {
  const combos = TIMES_OF_DAY.flatMap((t) => WEATHERS.map((w) => resolveConditions(t, w)));
  const luma = (c: readonly number[]): number => c[0]! * 0.2126 + c[1]! * 0.7152 + c[2]! * 0.0722;

  it('맑은 낮 햇빛:하늘빛 비율이 실제(수평면 기준 약 3~5배)와 맞다', () => {
    const c = resolveConditions('day', 'clear');
    const meta = SKY_META[c.skyMap];
    // 하늘 평균 휘도 ≈ 지평선·천정 평균(사진 원래 밝기) × 밝기 × 색조
    const sky = luma(meta.horizon.map((h, i) => ((h + meta.zenith[i]!) / 2) * c.skyIntensity * c.skyTint[i]!));
    const sunOnGround = c.sunIntensity * Math.sin((c.sunElevationDeg * Math.PI) / 180);
    const skyOnGround = Math.PI * sky * c.envIntensity;
    const ratio = sunOnGround / skyOnGround;
    expect(ratio).toBeGreaterThan(3);
    expect(ratio).toBeLessThan(5.5);
  });

  it('환경광 세기는 보이는 하늘과 같은 밝기(그늘이 하늘빛을 그대로 받는다)', () => {
    for (const c of combos) expect(c.envIntensity, `${c.time}/${c.weather}`).toBeCloseTo(1, 5);
  });

  it('자동 노출: 모든 조합에서 기준·범위·적응 시간이 올바르다', () => {
    for (const c of combos) {
      const ae = c.autoExposure;
      const id = `${c.time}/${c.weather}`;
      expect(Number.isFinite(ae.refLog2), id).toBe(true);
      expect(ae.strength, id).toBeGreaterThan(0);
      expect(ae.strength, id).toBeLessThanOrEqual(1);
      expect(ae.minEv, id).toBeLessThan(0);
      expect(ae.maxEv, id).toBeGreaterThan(0);
      // 90% 적응에 0.5~1.5초
      for (const tau of [ae.tauUp, ae.tauDown]) {
        expect(tau * Math.log(10), id).toBeGreaterThanOrEqual(0.5);
        expect(tau * Math.log(10), id).toBeLessThanOrEqual(1.5);
      }
      // 어두운 곳 들어갈 때가 나올 때보다 느리다
      expect(ae.tauUp, id).toBeGreaterThan(ae.tauDown);
    }
  });

  it('눈·안개는 노출 기준을 밝게 잡아 하얀 장면이 회색으로 눌리지 않는다(사진가의 +보정)', () => {
    for (const t of TIMES_OF_DAY) {
      const clear = resolveConditions(t, 'clear').autoExposure.refLog2;
      expect(resolveConditions(t, 'snow').autoExposure.refLog2).toBeGreaterThan(clear + 0.5);
      expect(resolveConditions(t, 'fog').autoExposure.refLog2).toBeGreaterThan(clear);
    }
  });

  it('밤은 노출 보정 폭이 낮보다 좁다(밤이 낮처럼 밝아지지 않게)', () => {
    const day = resolveConditions('day', 'clear').autoExposure;
    const night = resolveConditions('night', 'clear').autoExposure;
    expect(night.maxEv - night.minEv).toBeLessThan(day.maxEv - day.minEv);
    expect(night.maxEv).toBeLessThan(day.maxEv);
  });

  it('반사맵 주변 반사율: 눈 덮인 바닥은 밝고, 젖은 바닥은 어둡다(모두 0~1)', () => {
    const clear = resolveConditions('day', 'clear');
    const rain = resolveConditions('day', 'rain');
    const snow = resolveConditions('day', 'snow');
    for (const c of combos) for (const v of [...c.groundAlbedo, ...c.facadeAlbedo]) expect(v).toBeGreaterThan(0), expect(v).toBeLessThan(1);
    expect(luma(snow.groundAlbedo)).toBeGreaterThan(luma(clear.groundAlbedo) * 2);
    expect(luma(rain.groundAlbedo)).toBeLessThan(luma(clear.groundAlbedo));
    // 도시 바닥(아스팔트+보도) 0.1~0.2, 외벽 0.2~0.4
    expect(luma(clear.groundAlbedo)).toBeGreaterThan(0.1);
    expect(luma(clear.groundAlbedo)).toBeLessThan(0.2);
    expect(luma(clear.facadeAlbedo)).toBeGreaterThan(0.2);
    expect(luma(clear.facadeAlbedo)).toBeLessThan(0.4);
  });

  it('스플릿 톤은 밝기를 바꾸지 않고 색만 살짝(그늘·하이라이트 각각 ±8% 안)', () => {
    for (const c of combos) {
      for (const tint of [c.shadowTint, c.highlightTint]) {
        expect(luma(tint)).toBeCloseTo(1, 2);
        for (const v of tint) expect(Math.abs(v - 1)).toBeLessThan(0.08);
      }
    }
  });

  it('AO는 접촉부만: 반경 0.5~2m, 세기 1~3', () => {
    for (const c of combos) {
      expect(c.aoRadius).toBeGreaterThanOrEqual(0.5);
      expect(c.aoRadius).toBeLessThanOrEqual(2);
      expect(c.aoIntensity).toBeGreaterThanOrEqual(1);
      expect(c.aoIntensity).toBeLessThanOrEqual(3);
    }
  });

  it('블룸: 낮에는 흰 물체가 빛나지 않을 만큼 문턱이 높고, 밤에는 낮다', () => {
    const day = resolveConditions('day', 'clear');
    const night = resolveConditions('night', 'clear');
    expect(day.bloomThreshold).toBeGreaterThan(1);
    expect(night.bloomThreshold).toBeLessThan(day.bloomThreshold);
    for (const c of combos) {
      expect(c.bloomRadius).toBeGreaterThan(0);
      expect(c.bloomRadius).toBeLessThan(1);
    }
  });
});

describe('실사 하늘(HDRI) 선택', () => {
  const combos = TIMES_OF_DAY.flatMap((t) => WEATHERS.map((w) => resolveConditions(t, w)));

  it('모든 조합이 준비된 하늘 사진과 양수 밝기를 쓴다', () => {
    for (const c of combos) {
      expect(SKY_META[c.skyMap]).toBeDefined();
      expect(c.skyIntensity).toBeGreaterThan(0);
    }
  });

  it('맑으면 시간대 하늘, 비·안개는 흐린 하늘, 눈은 눈 하늘', () => {
    expect(resolveConditions('day', 'clear').skyMap).toBe('day');
    expect(resolveConditions('sunset', 'clear').skyMap).toBe('sunset');
    expect(resolveConditions('night', 'clear').skyMap).toBe('night');
    expect(resolveConditions('day', 'rain').skyMap).toBe('overcast');
    expect(resolveConditions('sunset', 'fog').skyMap).toBe('overcast');
    expect(resolveConditions('day', 'snow').skyMap).toBe('snow');
  });

  it('맑은 낮·노을은 햇빛 방향이 사진 속 태양과 같다(그림자와 하늘이 맞게)', () => {
    for (const t of ['day', 'sunset'] as const) {
      const c = resolveConditions(t, 'clear');
      const meta = SKY_META[c.skyMap]!;
      expect(Math.abs(c.sunElevationDeg - meta.sun.elevationDeg)).toBeLessThan(0.5);
      const az = (((meta.sun.azimuthDeg + c.skyRotationDeg - c.sunAzimuthDeg) % 360) + 540) % 360 - 180;
      expect(Math.abs(az)).toBeLessThan(0.5);
    }
  });

  it('안개 색은 하늘 지평선 색을 따른다(먼 건물이 하늘에 자연스럽게 녹게)', () => {
    const c = resolveConditions('day', 'clear');
    const meta = SKY_META[c.skyMap]!;
    const sky = meta.horizon.map((v, i) => v * c.skyIntensity * c.skyTint[i]!);
    const ratio = (a: number[]) => a[2]! / Math.max(1e-6, a[0]!);
    expect(Math.abs(ratio(c.fogColor) - ratio(sky))).toBeLessThan(0.15);
  });
});
