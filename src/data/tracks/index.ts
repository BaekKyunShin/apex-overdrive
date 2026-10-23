import { PROVING_GROUND } from './proving';
import type { TrackDef } from './types';

export const TRACKS: readonly TrackDef[] = [PROVING_GROUND];

export function trackById(id: string): TrackDef | undefined {
  return TRACKS.find((t) => t.id === id);
}
