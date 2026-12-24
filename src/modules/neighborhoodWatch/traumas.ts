import type { NeighborhoodWatchState } from './state';

type Category = 'wound' | 'disease' | 'poison';
type Severity = 'minor' | 'dangerous' | 'deadly';
type Treatment = 'first-aid-supplies' | 'medicine' | 'antitoxin' | 'hospital';
type Definition = {
  name: string;
  category: Category;
  severity: Severity;
  effect?: string;
  treatment: Treatment;
  duration?: number;
  healthLoss?: number;
  powerLoss?: number;
  maxPowerLoss?: number;
  attackPenalty?: number;
  defensePenalty?: number;
  stun?: boolean;
  restrict?: readonly ('eat' | 'drink' | 'talk')[];
};

const definitions = {
  wound: { name: 'Wound', category: 'wound', severity: 'minor',
    treatment: 'first-aid-supplies' },
  slash: { name: 'Slash Wound', category: 'wound', severity: 'minor', effect: '−1 to attack rolls.',
    attackPenalty: 1, treatment: 'first-aid-supplies' },
  puncture: { name: 'Puncture Wound', category: 'wound', severity: 'minor', effect: '−1 to your defense TN.',
    defensePenalty: 1, treatment: 'first-aid-supplies' },
  bruise: { name: 'Impact Wound', category: 'wound', severity: 'minor', effect: '−1 to attack rolls.',
    attackPenalty: 1, treatment: 'first-aid-supplies' },
  shock: { name: 'Electrical Burn', category: 'wound', severity: 'dangerous', effect: 'Lose 1 Power when injured.',
    powerLoss: 1, treatment: 'first-aid-supplies' },
  burn: { name: 'Burn', category: 'wound', severity: 'dangerous', effect: 'Your Max Power is reduced by 1.',
    maxPowerLoss: 1, treatment: 'first-aid-supplies' },
  limb: { name: 'Broken Limb', category: 'wound', severity: 'dangerous', effect: '−2 to your defense TN.',
    defensePenalty: 2, treatment: 'hospital' },
  jaw: { name: 'Broken Jaw', category: 'wound', severity: 'dangerous', effect: 'You can’t eat, drink, or talk.',
    restrict: ['eat', 'drink', 'talk'], treatment: 'hospital' },
  concussion: { name: 'Concussion', category: 'wound', severity: 'dangerous',
    effect: 'Stun costs your next combat turn.', stun: true, treatment: 'hospital' },
  infection: { name: 'Minor Disease', category: 'disease', severity: 'minor', effect: '−1 to your defense TN.',
    defensePenalty: 1, treatment: 'medicine' },
  poisoning: { name: 'Dangerous Poison', category: 'poison', severity: 'dangerous',
    effect: 'Lose 1 Health per exploration tick for 3 ticks.', duration: 3, healthLoss: 1, treatment: 'antitoxin' },
} as const satisfies Record<string, Definition>;

export type TraumaKind = keyof typeof definitions;
export type Trauma = {
  readonly id: number;
  readonly kind: TraumaKind;
  readonly source: string;
  readonly bodyPart?: string;
  readonly expiresAt?: number;
  readonly stunSpent?: boolean;
};
type Fields = NeighborhoodWatchState['character']['fields'];

const treatmentText = {
  'first-aid-supplies': 'Use 1 First Aid Supplies, spend an entire First Aid Kit, or seek treatment at a hospital.',
  medicine: 'Use 1 Medicine or seek treatment at a hospital.',
  antitoxin: 'Use 1 Antitoxin or seek treatment at a hospital.',
  hospital: 'Seek medical attention at a hospital to heal this wound.',
} as const;

export function traumaDefinition(kind: TraumaKind): Definition {
  return definitions[kind];
}

/** Adapts aggregate wound and condition fields from saves predating individual traumas. */
export function activeTraumas(fields: Fields): readonly Trauma[] {
  if (fields.traumas) return fields.traumas;
  const brokenLimb = Boolean(fields.flaws?.includes('Broken limb') && (fields.wounds ?? 0) >= 2);
  const legacy = Array.from({ length: (fields.wounds ?? 0) - Number(brokenLimb) }, (_, index): Trauma =>
    ({ id: index + 1, kind: index === 0 && brokenLimb ? 'limb' : 'wound', source: 'Old injury' }));
  const conditions = fields.conditions?.map((condition) => condition.toLowerCase()) ?? [];
  if (conditions.includes('diseased')) legacy.push({ id: legacy.length + 1, kind: 'infection', source: 'Previous illness' });
  if (conditions.includes('poisoned')) legacy.push({ id: legacy.length + 1, kind: 'poisoning', source: 'Previous poisoning' });
  return legacy;
}

export function traumaEffect(trauma: Trauma): string | undefined {
  return trauma.stunSpent ? 'The wound remains. You have already lost the Stun turn.' : traumaDefinition(trauma.kind).effect;
}

export function traumaMessage(trauma: Trauma): string {
  const definition = traumaDefinition(trauma.kind);
  return definition.name + ' — ' + (traumaEffect(trauma) ?? 'Effect not implemented yet.') + ' ' + treatmentText[definition.treatment];
}

/** Updates the individual records and legacy summary fields in the same save. */
export function traumaFields(fields: Fields, traumas: readonly Trauma[]): Fields {
  const conditions = (fields.conditions ?? []).filter((value) => !['diseased', 'poisoned'].includes(value.toLowerCase()));
  const category = (kind: Category) => traumas.filter(({ kind: id }) => definitions[id].category === kind).length;
  return { ...fields, traumas,
    wounds: category('wound') + traumas.filter(({ kind }) => kind === 'limb').length,
    conditions: [...conditions, ...(category('disease') ? ['Diseased'] : []), ...(category('poison') ? ['Poisoned'] : [])] };
}

/** Each repeat receives a stable ID. Penalties add, and treatments remove one record. */
export function addTrauma(session: NeighborhoodWatchState, kind: TraumaKind, source: string,
  bodyPart?: string): NeighborhoodWatchState {
  const fields = session.character.fields;
  const active = activeTraumas(fields);
  const id = Math.max(fields.traumaSequence ?? 0, ...active.map((entry) => entry.id)) + 1;
  const definition = traumaDefinition(kind);
  const elapsed = session.survival?.elapsed ?? session.blocksTraveled ?? 0;
  const trauma: Trauma = { id, kind, source, ...(bodyPart ? { bodyPart } : {}),
    ...(definition.duration ? { expiresAt: elapsed + definition.duration } : {}) };
  const traumas = [...active, trauma];
  const maxPower = Math.max(0, (fields.powerMax ?? Math.max(10, fields.power)) -
    traumas.reduce((sum, entry) => sum + (traumaDefinition(entry.kind).maxPowerLoss ?? 0), 0));
  return { ...session, character: { ...session.character, fields: {
    ...traumaFields(fields, traumas), traumaSequence: id,
    power: Math.max(0, Math.min(maxPower, fields.power - (definition.powerLoss ?? 0))),
  } } };
}

export function traumaTotal(fields: Fields, effect: 'maxPowerLoss' | 'attackPenalty' | 'defensePenalty'): number {
  return activeTraumas(fields).reduce((sum, trauma) => sum + (traumaDefinition(trauma.kind)[effect] ?? 0), 0);
}

export function traumaRestricts(fields: Fields, action: 'eat' | 'drink' | 'talk'): boolean {
  return activeTraumas(fields).some(({ kind }) => traumaDefinition(kind).restrict?.includes(action));
}

export function treatmentInstruction(trauma: Trauma): string {
  return treatmentText[traumaDefinition(trauma.kind).treatment];
}

/** Lists field supplies that can clear this trauma. */
export function traumaSupplies(trauma: Trauma): readonly string[] {
  const treatment = traumaDefinition(trauma.kind).treatment;
  if (treatment === 'hospital') return [];
  return treatment === 'first-aid-supplies' ? [treatment, 'first-aid-kit'] : [treatment];
}

/** Verifies the selected record, route, and supplies before clearing that trauma. */
export function treatTrauma(session: NeighborhoodWatchState, id: number, atHospital: boolean): NeighborhoodWatchState {
  const fields = session.character.fields;
  const active = activeTraumas(fields);
  const trauma = active.find((entry) => entry.id === id);
  if (!trauma) throw new Error('That trauma is no longer active.');
  const treatment = traumaDefinition(trauma.kind).treatment;
  const inventory = [...session.inventory];
  if (!atHospital) {
    if (treatment === 'hospital') throw new Error(treatmentInstruction(trauma));
    const index = traumaSupplies(trauma).map((supply) => inventory.findIndex(({ itemId, quantity }) =>
      itemId === supply && quantity > 0)).find((position) => position >= 0) ?? -1;
    if (index < 0) throw new Error(treatmentInstruction(trauma));
    const stack = inventory[index];
    if (stack.quantity === 1) inventory.splice(index, 1);
    else inventory[index] = { ...stack, quantity: stack.quantity - 1 };
  }
  return { ...session, inventory, character: { ...session.character,
    fields: traumaFields(trauma.kind === 'limb' && !active.some((entry) => entry.id !== id && entry.kind === 'limb')
      ? { ...fields, flaws: fields.flaws?.filter((flaw) => flaw !== 'Broken limb'),
        banes: fields.banes?.filter((bane) => bane !== 'Broken limb') } : fields,
    active.filter((entry) => entry.id !== id)),
  } };
}

/** Validates unique saved records while accepting characters without trauma data. */
export function validTraumas(value: unknown, sequence: unknown): boolean {
  if (sequence !== undefined && (!Number.isSafeInteger(sequence) || Number(sequence) < 0)) return false;
  if (value === undefined) return true;
  const ids = new Set<number>();
  return Array.isArray(value) && value.every((entry) => {
    if (!entry || typeof entry !== 'object' || !Number.isSafeInteger(entry.id) || entry.id < 1 ||
        ids.has(entry.id) || (sequence !== undefined && entry.id > Number(sequence)) ||
        typeof entry.kind !== 'string' || !Object.hasOwn(definitions, entry.kind) ||
        typeof entry.source !== 'string' || !entry.source.trim() ||
        (entry.bodyPart !== undefined && (typeof entry.bodyPart !== 'string' || !entry.bodyPart.trim())) ||
        (entry.expiresAt !== undefined && (!Number.isSafeInteger(entry.expiresAt) || entry.expiresAt < 0)) ||
        (entry.stunSpent !== undefined && typeof entry.stunSpent !== 'boolean')) return false;
    ids.add(entry.id);
    return true;
  });
}
