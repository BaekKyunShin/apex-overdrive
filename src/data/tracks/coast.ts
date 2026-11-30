import { filletLoop, type FilletVertex } from '../../sim/track/fillet';
import type { TrackDef } from './types';

/**
 * Crescent Bay Circuit — 해안 도로 서킷(약 3.5km), 쉬운 코스.
 * 서쪽 출발 직선(관중석·피트) → 북쪽 도심 S자 → 동쪽 내리막 → 남쪽 바다를 끼고 길게 휘는 해안 스위퍼.
 * 직각·헤어핀·시케인 없이 반지름 80m 이상의 곡선만. 도로 16m, 런오프 9m.
 * 해안 스위퍼는 방파제 위 도로(노면 2.8m, 수면 −1.2m보다 4m 위)이고 출발 직선(3m)까지 거의 평평하게 이어진다.
 */
const W = { width: 16, runoffLeft: 9, runoffRight: 9 };
const VERTICES: FilletVertex[] = [
  { x: 0, z: -300, r: 110, y: 2.8, ...W },
  { x: 0, z: 420, r: 120, y: 3, ...W },
  { x: 300, z: 560, r: 220, y: 6, ...W },
  { x: 620, z: 430, r: 180, y: 8, ...W },
  { x: 900, z: 560, r: 200, y: 7, ...W },
  { x: 1150, z: 300, r: 140, y: 4, ...W, bank: 2 },
  { x: 1000, z: -220, r: 260, y: 2.8, ...W, bank: 3 },
  { x: 500, z: -420, r: 600, y: 2.8, ...W, bank: 2 },
];

const fillet = filletLoop(VERTICES, { straightStep: 45, arcStep: 5 });

export const COAST_CIRCUIT: TrackDef = {
  id: 'coast',
  name: { ko: '크레센트 베이 서킷', en: 'Crescent Bay Circuit' },
  theme: 'coastal',
  laps: 3,
  startS: 380,
  scenery: { zoning: 'coast', seaside: true },
  layout: { points: fillet.points, defaultWidth: 16, defaultRunoff: 9, defaultRunoffSurface: 'asphalt' },
};
