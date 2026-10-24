import type { Scene } from 'three';
import type { CarSpec } from '../../sim/vehicle/types';
import type { CarView } from './carView';
import { loadModelCar, type ModelFit } from './modelCar';

/** 실사 모델 목록(차 id → 맞춤 설정). Sketchfab에서 받아 public/assets/cars/에 넣으면 여기에 등록한다. */
export const CAR_MODEL_FITS: Partial<Record<string, ModelFit>> = {};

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
 */
export async function upgradeCarView(view: CarView, scene: Scene, car: CarSpec, fit: ModelFit | undefined, paint?: number): Promise<boolean> {
  if (!fit) return false;
  const original = view.model;
  try {
    const next = await loadModelCar(car, fit, paint);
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
