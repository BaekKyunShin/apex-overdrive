import type { Texture } from 'three';

/**
 * 하늘만 구운 반사맵(PMREM, 주변 건물 고리·바닥 원판 없이). 바다처럼 먼 하늘을 비추는 넓은 수면이 쓴다 —
 * 장면 반사맵(scene.environment)에는 차·노면용으로 원점 둘레 건물 고리와 바닥이 들어 있어, 수면에 비치면
 * 먼바다에 회색 얼룩과(낮) 가로등에 물든 바닥(밤)이 번진다.
 * Environment가 조건이 바뀔 때마다 같은 크기(SKY_REFLECTION_SIZE)로 다시 굽는다(크기가 같아 재질 셰이더가 다시 컴파일되지 않는다).
 */
export const SKY_REFLECTION: { texture: Texture | null; intensity: number } = { texture: null, intensity: 1 };

/** 하늘 반사맵 큐브 한 면(px). 수면은 늘 조금 거칠어 장면 반사맵(512)보다 작아도 된다(GPU 6MB). */
export const SKY_REFLECTION_SIZE = 256;
