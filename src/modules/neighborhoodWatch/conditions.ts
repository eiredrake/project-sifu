import type { ConditionStripModel } from '../../engine/controls/conditionStrip/conditionModel';
import type { NeighborhoodWatchState } from './state';
import { activeTraumas, traumaDefinition, traumaEffect, treatmentInstruction } from './traumas';

const categories = [
  { category: 'wound', id: 'wounded', label: 'Wounded', icon: 'bandage' },
  { category: 'disease', id: 'diseased', label: 'Diseased', icon: 'virus' },
  { category: 'poison', id: 'poisoned', label: 'Poisoned', icon: 'skull' },
] as const;

/** Groups saved traumas for the shared Dashboard badges. */
export function activeConditions(fields: NeighborhoodWatchState['character']['fields']): NonNullable<ConditionStripModel['badges']> {
  const active = activeTraumas(fields);
  return categories.flatMap(({ category, ...badge }) => {
    const details = active.filter(({ kind }) => traumaDefinition(kind).category === category)
      .map((trauma) => ({ id: String(trauma.id), name: traumaDefinition(trauma.kind).name, bodyPart: trauma.bodyPart,
        source: trauma.source, effect: traumaEffect(trauma), treatment: treatmentInstruction(trauma) }));
    return details.length ? [{ ...badge, details }] : [];
  });
}
