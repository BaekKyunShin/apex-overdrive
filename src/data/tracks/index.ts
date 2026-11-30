import { CITY_CIRCUIT } from './city';
import { COAST_CIRCUIT } from './coast';
import { PROVING_GROUND } from './proving';
import type { TrackDef } from './types';

export const TRACKS: readonly TrackDef[] = [CITY_CIRCUIT, COAST_CIRCUIT, PROVING_GROUND];

export function trackById(id: string): TrackDef | undefined {
  return TRACKS.find((t) => t.id === id);
}
