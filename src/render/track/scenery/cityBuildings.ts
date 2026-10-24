import type { InstancedMesh, Material } from 'three';
import type { Track } from '../../../sim/track/track';
import { buildingInstances, createBuildingMaterial } from './buildingMaterial';
import type { CityPlan } from './cityPlan';
import { massBlocks } from './massing';
import { TrackField } from './placement';
import { buildRoofProps } from './rooftopMesh';
import { planRooftops } from './rooftops';
import { facingTrack, planAwnings } from './storefront';

export interface CityBuildings {
  meshes: { mesh: InstancedMesh; cast: boolean; receive: boolean }[];
  dispose(): void;
}

/**
 * 도시 건물 전체: 덩어리(포디움·셋백·왕관) 건물 + 먼 스카이라인 + 옥상 설비·안테나·헬기장 + 거리 쪽 상가 차양.
 * 그리기: 건물 2 + 소품 3(그림자는 건물·상자·원기둥만).
 */
export function buildCityBuildings(plan: CityPlan, track: Track): CityBuildings {
  const blocks = massBlocks(plan.buildings);
  // 먼 스카이라인은 파라펫이 보이지 않으므로 평지붕(삼각형 절약). 설비는 지붕 꼭대기에 선다.
  const skyBlocks = massBlocks(plan.skyline).map((b) => ({ ...b, parapetH: 0, parapetT: 0 }));
  const material = createBuildingMaterial();
  const near = buildingInstances(blocks, material);
  const far = buildingInstances(skyBlocks, material, false);
  const props = buildRoofProps([
    ...planRooftops(blocks, 'full'),
    ...planAwnings(blocks, facingTrack(new TrackField(track))),
    ...planRooftops(skyBlocks, 'silhouette'),
  ]);
  const extra: Material[] = [material];
  for (const m of [near, far]) if (m.customDepthMaterial) extra.push(m.customDepthMaterial);
  return {
    meshes: [
      { mesh: near, cast: true, receive: true },
      { mesh: far, cast: false, receive: false },
      ...props.meshes.map((m) => ({ mesh: m.mesh, cast: m.cast, receive: true })),
    ],
    dispose() {
      near.geometry.dispose();
      far.geometry.dispose();
      for (const m of extra) m.dispose();
      props.dispose();
    },
  };
}
