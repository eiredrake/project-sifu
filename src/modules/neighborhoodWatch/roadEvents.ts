import type { RollTable } from '../../engine/linkedRollTables';
import type { Check } from './savingThrows';
import type { LocationId } from './map';

const entries = [
  ['electrical-disturbance', 'A fallen cable spits sparks across the road.'],
  ['plumbing-problems', 'A burst pipe sends cloudy water across the street.'],
  ['vehicle-breakdown', 'A stalled vehicle sits in the roadway.'],
  ['blocked-by-debris', 'Rubble spills across one side of the road.'],
  ['no-event', ''],
  ['road-fire', 'Flames spill from a roadside wreck.'],
  ['sinkhole', 'The pavement starts collapsing underfoot.'],
  ['weather-change', 'The outdoor conditions begin to change.'],
  ['car-passes', 'A car approaches along the road.'],
  ['distant-blast', 'A distant burst of gunfire or an explosion breaks the silence.'],
] as const;

export type RoadEvent = {
  readonly id: typeof entries[number][0];
  readonly resolved: boolean;
  readonly target?: LocationId;
  readonly choice?: string;
  readonly dice?: readonly number[];
};

/** Road Events uses one ordinary d10. */
export const roadEvents: RollTable = {
  id: 'road-event', diceExpression: '1d10', rows: entries.map(([id, message], index) => ({
    id, min: index + 1, max: index + 1,
    outcome: { type: 'result', result: { kind: 'road-event', id, label: id, data: message } },
  })),
};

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
