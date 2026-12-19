import { percentileTable } from './percentileTables';
import type { Check } from './savingThrows';
import type { LocationId } from './map';

const entries = [
  [10, 'electrical-disturbance', 'A fallen cable spits sparks across the road.'],
  [10, 'plumbing-problems', 'A burst pipe sends cloudy water across the street.'],
  [10, 'vehicle-breakdown', 'A stalled vehicle sits in the roadway.'],
  [10, 'blocked-by-debris', 'Rubble spills across one side of the road.'],
  [10, 'no-event', ''],
  [10, 'road-fire', 'Flames spill from a roadside wreck.'],
  [10, 'sinkhole', 'The pavement starts collapsing underfoot.'],
  [10, 'weather-change', 'The outdoor conditions begin to change.'],
  [10, 'car-passes', 'A car approaches along the road.'],
  [10, 'distant-blast', 'A distant burst of gunfire or an explosion breaks the silence.'],
] as const;

export type RoadEvent = {
  readonly id: typeof entries[number][1];
  readonly resolved: boolean;
  readonly target?: LocationId;
  readonly choice?: string;
  readonly dice?: readonly number[];
};

/** Returns the authored narration for a saved Road event. */
export function roadEventNarration(id: RoadEvent['id']): string | undefined {
  return entries.find(([, eventId]) => eventId === id)?.[2];
}

/** Weighted event table reached from Contents. */
export const roadEvents = percentileTable('road-event', entries.map(([weight, id, message]) => [
  weight, { type: 'result', result: { kind: 'road-event', id, label: id, data: message } },
]));

export const roadChecks = {
  dash: { ability: { kind: 'save', id: 'avoid' }, tn: 9, label: 'Avoid' },
  wade: { ability: { kind: 'save', id: 'toughness' }, tn: 8, label: 'Toughness' },
  push: { ability: { kind: 'save', id: 'toughness' }, tn: 11, label: 'Toughness' },
  sinkhole: { ability: { kind: 'save', id: 'avoid' }, tn: 9, label: 'Avoid' },
  notice: { ability: { kind: 'skill', id: 'notice' }, tn: 8, label: 'Notice' },
} as const satisfies Record<string, Check & { label: string }>;

/** The same broken-down vehicle is used by the loot table and breakdown event. */
export const brokenVehicle = {
  id: 'broken-down-vehicle', description: 'A broken-down vehicle stands with its hood ajar.',
  examination: 'The engine will not turn over. The vehicle is unusable.',
} as const;
export const workingVehicle = {
  id: 'working-vehicle', description: 'A working vehicle is parked beside the road.',
  examination: 'The vehicle appears intact. Driving is not available yet.',
} as const;
