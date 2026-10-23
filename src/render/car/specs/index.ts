import type { CarSpec } from '../../../sim/vehicle/types';
import type { BodySpec } from '../bodySpec';
import { genericBodySpec } from './generic';
import { PORSCHE_911_GT3_RS } from './porsche911';

const HERO: Record<string, BodySpec> = {
  'porsche-911-gt3-rs': PORSCHE_911_GT3_RS,
};

export function bodySpecFor(car: CarSpec): BodySpec {
  return HERO[car.id] ?? genericBodySpec(car);
}
