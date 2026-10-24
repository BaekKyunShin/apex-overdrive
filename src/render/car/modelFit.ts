/** 실사 차 모델을 게임 좌표(+Z 앞, 바닥 y=0, 원점 = 무게중심 아래)에 맞추는 계산. */

export type ForwardAxis = '+z' | '-z' | '+x' | '-x';

/** 모델의 앞 방향을 +Z로 돌리는 Y축 회전각(rad). */
export function forwardYaw(axis: ForwardAxis): number {
  switch (axis) {
    case '+z':
      return 0;
    case '-z':
      return Math.PI;
    case '+x':
      return -Math.PI / 2;
    case '-x':
      return Math.PI / 2;
  }
}

export interface Box {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}

/**
 * 회전한 뒤의 경계상자·바퀴 축 위치(z) → 균일 배율과 이동량.
 * 길이를 스펙에 맞추고, 바닥을 y=0에, 가로 중심을 x=0에, 앞뒤 축 중간을 게임의 축 중간에 둔다.
 */
export function fitTransform(
  box: Box,
  axles: { front: number; rear: number },
  target: { length: number; axleFront: number; axleRear: number },
): { scale: number; x: number; y: number; z: number } {
  const scale = target.length / Math.max(1e-6, box.maxZ - box.minZ);
  const midModel = ((axles.front + axles.rear) / 2) * scale;
  const midTarget = (target.axleFront + target.axleRear) / 2;
  return {
    scale,
    x: -((box.minX + box.maxX) / 2) * scale,
    y: -box.minY * scale,
    z: midTarget - midModel,
  };
}
