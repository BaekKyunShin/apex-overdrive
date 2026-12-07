import { MeshPhysicalMaterial } from 'three';
import { describe, expect, it } from 'vitest';
import { classifyMaterial, createLampUniforms, glassColor, isCarGlass, isInvisible, isLampLens, isRubber, lampLevels, lensSide, tuneMaterial, type MaterialInfo } from './carMaterials';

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

describe('glassColor(유리 겉면 색)', () => {
  const TINT = [0.012, 0.016, 0.02];
  it('무채색 유리는 밝기와 상관없이 모두 같은 짙은 틴트(흰색·회색 유리를 그대로 두면 창이 뿌옇게 뜬다)', () => {
    // 검정(대부분의 차) · AMG 흰색 · 812 밝은 회색 · 720S 회색
    for (const c of [0, 1, 0.8, 0.308, 0.357]) expect(glassColor(c, c, c)).toEqual(TINT);
    expect(glassColor(0.02, 0.0, 0.01)).toEqual(TINT);
  });

  it('색 있는 렌즈(주황 방향지시등 등)는 원래 색 그대로', () => {
    expect(glassColor(1, 0.218, 0)).toEqual([1, 0.218, 0]);
    expect(glassColor(0.657, 0.252, 0.038)).toEqual([0.657, 0.252, 0.038]);
  });
});

describe('isInvisible(만든 사람이 숨겨 둔 재질)', () => {
  it('알파 0인 재질은 보이지 않는다 → 유리로 치지 않고 메시째 뺀다(AMG 번호판 자리)', () => {
    expect(isInvisible(info('Material.011', { opacity: 0 }))).toBe(true);
  });

  it('유리·불투명 재질은 보인다', () => {
    expect(isInvisible(info('Window', { opacity: 0.25, transmission: 1 }))).toBe(false);
    expect(isInvisible(info('Glass', { opacity: 0.328 }))).toBe(false);
    expect(isInvisible(info('M_CarPaint_Max'))).toBe(false);
    // 투과 유리는 알파가 0이어도 비친다.
    expect(isInvisible(info('Clear', { opacity: 0, transmission: 1 }))).toBe(false);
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

describe('isLampLens(램프 렌즈 알아보기 — 반투명한 차가 렌즈를 빼고 램프 속을 빛낸다)', () => {
  const tuned = (kind: 'tailLens' | 'headLens' | 'glass') => tuneMaterial(new MeshPhysicalMaterial({ transparent: true, opacity: 0.3 }), kind, { metersPerUnit: 1, lamp: createLampUniforms() });
  it('tuneMaterial이 렌즈에 표시(userData.apexLens)를 남기고, 복제(AI 차 램프 재질)에도 따라간다', () => {
    expect(tuned('tailLens').userData['apexLens']).toBe('tail');
    expect(tuned('headLens').userData['apexLens']).toBe('head');
    expect(tuned('glass').userData['apexLens']).toBeUndefined();
    expect(isLampLens(tuned('tailLens').clone())).toBe(true);
  });
  it('미등·전조등 렌즈는 렌즈, 창유리는 아니다', () => {
    expect(isLampLens(tuned('tailLens'))).toBe(true);
    expect(isLampLens(tuned('headLens'))).toBe(true);
    expect(isLampLens(tuned('glass'))).toBe(false);
  });
  it('발광색이 같아도 표시가 없으면 렌즈가 아니다(원래 모델의 흰 발광 실내 등)', () => {
    expect(isLampLens(new MeshPhysicalMaterial({ transparent: true, emissive: 0xffffff }))).toBe(false);
    const look = new MeshPhysicalMaterial({ transparent: true });
    look.emissive.copy((tuned('tailLens') as MeshPhysicalMaterial).emissive);
    expect(isLampLens(look)).toBe(false);
    expect(isLampLens(new MeshPhysicalMaterial())).toBe(false);
  });
});

describe('lensSide·isCarGlass(반투명한 차가 미등 덮개를 찾는다 — 렌즈는 통째로, 유리는 뒤 램프 속에 붙은 곳만 빛낸다)', () => {
  const tuned = (kind: 'tailLens' | 'headLens' | 'glass' | 'plastic') => tuneMaterial(new MeshPhysicalMaterial({ transparent: true, opacity: 0.3 }), kind, { metersPerUnit: 1, lamp: createLampUniforms() });
  it('렌즈의 앞뒤: 미등 tail · 전조등 head, 그 밖은 없음', () => {
    expect(lensSide(tuned('tailLens'))).toBe('tail');
    expect(lensSide(tuned('headLens').clone())).toBe('head');
    expect(lensSide(tuned('glass'))).toBeUndefined();
    expect(lensSide(new MeshPhysicalMaterial())).toBeUndefined();
  });
  it('tuneMaterial이 창유리에 표시(userData.apexGlass)를 남기고 복제에도 따라간다 — 렌즈·다른 재질은 유리가 아니다', () => {
    expect(isCarGlass(tuned('glass'))).toBe(true);
    expect(isCarGlass(tuned('glass').clone())).toBe(true);
    expect(isCarGlass(tuned('tailLens'))).toBe(false);
    expect(isCarGlass(tuned('plastic'))).toBe(false);
    expect(isCarGlass(new MeshPhysicalMaterial({ transparent: true, opacity: 0.3 }))).toBe(false);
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
