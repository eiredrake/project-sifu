import { traumaTotal } from './traumas';
import type { ModuleForm } from '../../engine/moduleForm';
import { pointPreview, spendRatingPoints } from './customization';
import type { NeighborhoodWatchState } from './state';

type Fields = NeighborhoodWatchState['character']['fields'];
type FormField = ModuleForm['fields'][number];

export const creationActionPrefix = 'creation:';
const poolBase = 10;
const poolCap = 15;
const poolPrice = 2;
const pools = ['health', 'power', 'sanity'] as const;
type Pool = typeof pools[number];

/** Gets the maximum for a pool, inferring a usable maximum for older characters. */
export function poolMaximum(fields: Fields, pool: Pool): number {
  const maximum = fields[`${pool}Max`] ?? Math.max(poolBase, fields[pool]);
  return pool === 'power' ? Math.max(0, maximum - traumaTotal(fields, 'maxPowerLoss')) : maximum;
}

/** Creates a pool maximum selector for character generation. */
export function poolField(fields: Fields, pool: Pool, label: string): FormField {
  const value = fields[`${pool}Max`] ?? poolBase;
  return { id: pool, kind: 'display', label, value, rating: {
    label, value, min: poolBase, max: poolCap, keyStyle: 'typewriter',
    appearance: 'pips', commit: 'immediate', arrows: 'step', actionPrefix: creationActionPrefix + 'pool:' + pool,
    choices: Object.fromEntries(Array.from({ length: poolCap - poolBase + 1 }, (_, index) => {
      const target = poolBase + index;
      const cost = (target - value) * poolPrice;
      return [target, { description: cost ? pointPreview(fields.unspentPoints, cost) : 'Current maximum.',
        disabled: !cost || fields.unspentPoints < cost }];
    })),
  } };
}

/** Sets the current pools to the chosen maximums when character generation finishes. */
export function finalizePools(fields: Fields): Fields {
  const { healthMax = poolBase, powerMax = poolBase, sanityMax = poolBase } = fields;
  return { ...fields, healthMax, powerMax, sanityMax, purchasedSanityMax: sanityMax,
    health: healthMax, power: powerMax, sanity: sanityMax };
}

/** Applies a legal pool change to the draft and its point balance. */
export function changeCreationOption(session: NeighborhoodWatchState, actionId: string): NeighborhoodWatchState {
  if (session.isCharacterCreated) throw new Error('Character creation choices are locked.');
  const fields = session.character.fields;
  const [verb, poolId, targetText, ...rest] = actionId.slice(creationActionPrefix.length).split(':');
  if (verb !== 'pool') throw new RangeError('That character creation choice is unavailable.');
  const pool = pools.find((id) => id === poolId);
  if (!pool || rest.length || !/^1[0-5]$/.test(targetText)) {
    throw new RangeError('Pool maximum must be an integer from 10 to 15.');
  }
  const key = `${pool}Max` as const;
  const value = Number(targetText);
  const current = fields[key] ?? poolBase;
  const label = pool[0].toUpperCase() + pool.slice(1) + ' Pool';
  const unspentPoints = spendRatingPoints(fields.unspentPoints, (value - current) * poolPrice,
    label, current, value);
  return { ...session, character: { ...session.character, fields: { ...fields, [key]: value, unspentPoints } } };
}
