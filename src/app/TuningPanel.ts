import type { ChaseConfig } from '../render/camera/chase';
import type { SteeringConfig } from '../input/steeringFilter';
import type { VehicleParams } from '../sim/vehicle/types';

/** 개발용 실시간 튜닝 패널(F4). lil-gui는 개발 빌드에서만 불러온다. */
export async function openTuningPanel(target: { params: () => VehicleParams; steering: SteeringConfig; chase: ChaseConfig }): Promise<() => void> {
  const { default: GUI } = await import('lil-gui');
  const gui = new GUI({ title: 'Tuning (F4)' });
  const car = gui.addFolder('Car (현재 차량)');
  const p = target.params();
  car.add(p, 'muLat', 0.6, 2.2, 0.01);
  car.add(p, 'rearGrip', 0.8, 1.2, 0.01);
  car.add(p.tire, 'B', 10, 40, 0.5).name('tire sharpness');
  car.add(p, 'rollFront', 0.3, 0.8, 0.01);
  car.add(p, 'peakTorque', 100, 2500, 10);
  car.add(p, 'maxSteer', 0.3, 0.8, 0.01);
  const st = gui.addFolder('Steering (키보드)');
  st.add(target.steering, 'rateIn', 1, 10, 0.1);
  st.add(target.steering, 'rateInFast', 0.5, 8, 0.1);
  st.add(target.steering, 'rateOut', 1, 14, 0.1);
  st.add(target.steering, 'minLockFraction', 0.05, 0.6, 0.01);
  const cam = gui.addFolder('Camera');
  cam.add(target.chase, 'distance', 3, 14, 0.1);
  cam.add(target.chase, 'height', 0.8, 5, 0.05);
  cam.add(target.chase, 'fovBase', 40, 80, 1);
  cam.add(target.chase, 'fovMax', 50, 100, 1);
  cam.add(target.chase, 'velocityBlend', 0, 1, 0.01);
  cam.add(target.chase, 'lateralShift', 0, 1.5, 0.01);
  return () => gui.destroy();
}
