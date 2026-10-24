import { describe, expect, it } from 'vitest';
import { classifyMaterial, isRubber, lampLevels, type MaterialInfo } from './carMaterials';

const fit = { paint: /paint_material/i, brake: /red_glass|light.*red|tail/i, head: /^$/i };
const info = (name: string, extra: Partial<MaterialInfo> = {}): MaterialInfo => ({ name, opacity: 1, transmission: 0, hasMap: false, hasMetalnessMap: false, ...extra });

describe('classifyMaterial(차 재질 종류 고르기)', () => {
  it('도장 재질', () => {
    expect(classifyMaterial(info('Porsche_911GT3RS992Tribute_2023Paint_Material', { hasMap: true }), fit)).toBe('paint');
  });

  it('창유리(투과·반투명)와 테두리 구분', () => {
    expect(classifyMaterial(info('Window_Material', { opacity: 0.25, transmission: 1 }), fit)).toBe('glass');
    expect(classifyMaterial(info('rM_Glass_WindowRear_Low1', { opacity: 0.25 }), fit)).toBe('glass');
    expect(classifyMaterial(info('rM_Glass_WindowSurroundRear_Low1'), fit)).not.toBe('glass');
  });

  it('빨간 렌즈는 미등·브레이크등 렌즈', () => {
    expect(classifyMaterial(info('RED_GLASS', { opacity: 0.25, transmission: 1 }), fit)).toBe('tailLens');
    expect(classifyMaterial(info('rM_LightGlass_Red_Low_002', { opacity: 0.25, transmission: 1 }), fit)).toBe('tailLens');
  });

  it('주황 렌즈는 일반 렌즈(빛나지 않는 유리)', () => {
    expect(classifyMaterial(info('ORANGE_GLASS', { opacity: 0.25, transmission: 1 }), fit)).toBe('glass');
  });

  it('텍스처가 있는 불투명 램프 아틀라스는 램프 속(앞은 흰빛, 뒤는 붉은빛)', () => {
    expect(classifyMaterial(info('Porsche_911GT3RS992Tribute_2023LightA_Material', { hasMap: true }), fit)).toBe('lamp');
    expect(classifyMaterial(info('rM_Light_Max1', { hasMap: true }), fit)).toBe('lamp');
  });

  it('타이어와 휠이 한 재질이면(금속도 텍스처 없음) 바퀴: 바깥 띠를 고무로', () => {
    expect(classifyMaterial(info('Porsche_911GT3RS992Tribute_2023_Wheel1A_3D_3DWheel1G_Material', { hasMap: true }), fit)).toBe('wheel');
    // 금속도·거칠기 텍스처가 있으면 텍스처를 믿는다.
    expect(classifyMaterial(info('R83DWheel_Front_LSG3', { hasMap: true, hasMetalnessMap: true }), fit)).toBe('other');
  });

  it('고무·크롬·거울·카본·플라스틱·실내·캘리퍼', () => {
    expect(classifyMaterial(info('rM_Opaque_RubberRough_Max1'), fit)).toBe('rubber');
    expect(classifyMaterial(info('rM_Opaque_ChromeSmooth_Max1'), fit)).toBe('chrome');
    expect(classifyMaterial(info('rM_Opaque_NickelSmooth_Max1'), fit)).toBe('chrome');
    expect(classifyMaterial(info('rM_GlassOpaque_Mirror_Max_005'), fit)).toBe('mirror');
    expect(classifyMaterial(info('Carbon1_Material', { hasMap: true }), fit)).toBe('carbon');
    expect(classifyMaterial(info('rM_Opaque_PlasticRoughBlack_Max1'), fit)).toBe('plastic');
    expect(classifyMaterial(info('PLASTIC'), fit)).toBe('plastic');
    expect(classifyMaterial(info('InteriorB_Material', { hasMap: true }), fit)).toBe('interior');
    expect(classifyMaterial(info('Lamborghini_AventadorLP7504Superveloce_2015CalliperGloss_Material'), fit)).toBe('caliper');
  });

  it('도장 규칙이 다른 규칙보다 먼저다(트림 카본 도장 제외는 맞춤 설정이 정한다)', () => {
    const maxFit = { paint: /carpaint(?!.*trim)/i, brake: fit.brake, head: /light.*clear|headl/i };
    expect(classifyMaterial(info('rM_CarPaint_Max1'), maxFit)).toBe('paint');
    expect(classifyMaterial(info('rM_CarPaint_Trim_CarbonA_Max_002', { hasMap: true }), maxFit)).toBe('carbon');
  });
});

describe('lampLevels(램프 밝기)', () => {
  const off = { headlights: 0, brake: 0, drl: 1 };
  it('브레이크를 밟으면 미등보다 훨씬 밝다(블룸이 걸릴 만큼)', () => {
    const run = lampLevels({ ...off, headlights: 1 });
    const brake = lampLevels({ ...off, headlights: 1, brake: 1 });
    expect(brake.tail).toBeGreaterThan(run.tail * 4);
    expect(brake.tail).toBeGreaterThan(8);
  });
  it('전조등을 켜면 앞·뒤가 모두 밝아지고, 낮(주간등만)에는 은은하다', () => {
    const day = lampLevels(off);
    const night = lampLevels({ ...off, headlights: 1 });
    expect(night.head).toBeGreaterThan(day.head * 5);
    expect(night.tail).toBeGreaterThan(day.tail);
    expect(day.head).toBeLessThan(1);
  });
});

describe('isRubber(바퀴 바깥 띠)', () => {
  it('림 안쪽은 금속, 바깥 띠는 고무', () => {
    expect(isRubber(0.5)).toBe(false);
    expect(isRubber(0.7)).toBe(false);
    expect(isRubber(0.76)).toBe(true);
    expect(isRubber(1)).toBe(true);
  });
});
