import type { Scene } from 'three';
import type { CarSpec } from '../../sim/vehicle/types';
import type { CarView } from './carView';
import { createAiCar, loadCarTemplate, loadModelCar, type ModelFit } from './modelCar';

/**
 * 받은 모델은 두 계열의 재질 이름 규칙을 쓴다.
 * - 'Max' 계열: CarPaint(트림 제외)·LightGlass…Red·TireBlur
 * - 'Reward' 계열: …Paint_Material·RED_GLASS·…3DWheel…(타이어+림 한 재질)
 * 바퀴는 타이어(바퀴) 재질·노드 이름으로 자동으로 찾고, 앞뒤는 빨간 불빛 쪽을 뒤로 본다.
 */
const TIRE = 'tire|tyre|3dwheel|wheel1a_3d';
const BRAKE = 'red_glass|light.*red|tail';

function maxFamily(id: string, extra: Partial<ModelFit> = {}): ModelFit {
  return { url: `${import.meta.env.BASE_URL}assets/cars/${id}.glb`, paint: 'carpaint(?!.*trim)', brake: BRAKE, head: 'light.*clear|headl', tire: TIRE, ...extra };
}

function rewardFamily(id: string, extra: Partial<ModelFit> = {}): ModelFit {
  return { url: `${import.meta.env.BASE_URL}assets/cars/${id}.glb`, paint: 'paint_material', brake: BRAKE, head: '^$', tire: TIRE, ...extra };
}

/** 실사 모델 목록(차 id → 맞춤 설정). scripts/assets/cars.mjs로 받아 optimize-car.mjs로 줄여 public/assets/cars/에 둔다. */
export const CAR_MODEL_FITS: Partial<Record<string, ModelFit>> = {
  'mazda-rx7': maxFamily('mazda-rx7'),
  'audi-r8-v10': maxFamily('audi-r8-v10'),
  'mercedes-amg-gt-black-series': maxFamily('mercedes-amg-gt-black-series'),
  'ford-mustang-gt500': rewardFamily('ford-mustang-gt500'),
  'bmw-m4-csl': rewardFamily('bmw-m4-csl'),
  'porsche-taycan-turbo-gt': rewardFamily('porsche-taycan-turbo-gt'),
  'nissan-gtr-nismo': rewardFamily('nissan-gtr-nismo'),
  'porsche-911-gt3-rs': rewardFamily('porsche-911-gt3-rs'),
  'ferrari-812-competizione': rewardFamily('ferrari-812-competizione'),
  'mclaren-720s': rewardFamily('mclaren-720s'),
  // 이 모델만 차체 도장 재질 이름이 RED_PAINT다(다른 차의 RED_PAINT는 색을 바꾸지 않는 강조색이라 계열 규칙에는 넣지 않는다).
  'lamborghini-aventador-svj': rewardFamily('lamborghini-aventador-svj', { paint: '^red_paint$' }),
  'bugatti-chiron-super-sport': rewardFamily('bugatti-chiron-super-sport'),
};

/** 개발 확인용 실사 모델(three.js 예제 페라리 458, 배포 안 함). 먼저 node scripts/assets/dev-model.mjs */
export const DEV_MODEL_FIT: ModelFit = {
  url: '/dev-assets/ferrari.opt.glb',
  wheels: ['wheel_fl', 'wheel_fr', 'wheel_rl', 'wheel_rr'],
  paint: 'Body_Color',
  brake: 'Taillight',
  head: 'Projector',
};

export function modelFitFor(car: CarSpec, dev: boolean): ModelFit | undefined {
  return dev ? DEV_MODEL_FIT : CAR_MODEL_FITS[car.id];
}

/**
 * 직접 만든 차로 먼저 달리게 하고, 실사 모델이 있으면 받아서 같은 자리에 바꿔 끼운다.
 * 받는 사이 차가 바뀌었거나(다른 차로 교체) 장면에서 빠졌으면 받은 모델은 버린다. 실패하면 직접 만든 차를 그대로 쓴다.
 * shared(AI 차): 차종별 원본을 같이 쓰고 거리에 따라 가벼운/가까운 버전을 바꿔 그리는 모델.
 */
export async function upgradeCarView(view: CarView, scene: Scene, car: CarSpec, fit: ModelFit | undefined, paint?: number, shared = false): Promise<boolean> {
  if (!fit) return false;
  const original = view.model;
  try {
    const next = shared ? createAiCar(await loadCarTemplate(car, fit), car, paint ?? 0xffffff) : await loadModelCar(car, fit, paint);
    if (view.model !== original || !original.root.parent) {
      next.dispose();
      return false;
    }
    next.root.position.copy(original.root.position);
    next.root.quaternion.copy(original.root.quaternion);
    scene.remove(original.root);
    original.dispose();
    scene.add(next.root);
    view.model = next;
    return true;
  } catch (e) {
    console.warn(`실사 모델을 못 불러와 기본 차로 달립니다: ${car.id}`, e);
    return false;
  }
}
