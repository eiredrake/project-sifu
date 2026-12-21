import type { ConditionStripModel } from '../../engine/controls/conditionStrip/conditionModel';
import type { NeighborhoodWatchState } from './state';

/** Reads the same active condition set for badges and new-condition feedback. */
export function activeConditions(fields: NeighborhoodWatchState['character']['fields']): NonNullable<ConditionStripModel['badges']> {
  const recorded = new Set(fields.conditions?.map((condition) => condition.toLowerCase()));
  return [
    ...((fields.wounds ?? 0) > 0 ? [{ id: 'wounded', label: 'Wounded', icon: 'bandage' as const }] : []),
    ...(recorded.has('diseased') ? [{ id: 'diseased', label: 'Diseased', icon: 'virus' as const }] : []),
    ...(recorded.has('poisoned') ? [{ id: 'poisoned', label: 'Poisoned', icon: 'skull' as const }] : []),
  ];
}
