import type { Weather } from './conditions';

/**
 * 기록 도전 칸의 노면: 접지력이 같은 날씨끼리 묶는다(맑음·안개 1.0 · 비 0.82 · 눈 0.68).
 * 시간대는 주행에 영향이 없어 칸을 나누지 않는다.
 */
export type Surface = 'dry' | 'wet' | 'snow';

export const SURFACES: readonly Surface[] = ['dry', 'wet', 'snow'];

export function surfaceOf(weather: Weather): Surface {
  return weather === 'rain' ? 'wet' : weather === 'snow' ? 'snow' : 'dry';
}

/** 저장 칸 이름: `<트랙 id>:<노면>`. */
export function slotKey(trackId: string, surface: Surface): string {
  return `${trackId}:${surface}`;
}

/** 설정 화면·기록 화면에서 어느 기록과 겨루는지 보여 주는 이름. */
export const SURFACE_RECORD_LABEL: Readonly<Record<Surface, string>> = {
  dry: '마른 노면 기록',
  wet: '젖은 노면 기록',
  snow: '눈 덮인 노면 기록',
};
