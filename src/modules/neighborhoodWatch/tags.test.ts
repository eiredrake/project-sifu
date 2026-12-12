import { expect, test } from 'vitest';
import type { InventoryStack } from '../../engine/character';
import { hasAllTags, hasAnyTag, hasTag, type Taggable } from '../../engine/tags';
import { gearTable } from './gear';
import { environmentObjects, neighborhoodTags as tags } from './tags';

test('power failure and EMP queries select different objects from the same metadata', () => {
  const objects = [
    { id: 'phone', ...gearTable['mobile-phone'] },
    environmentObjects.elevator,
  ];
  expect(objects.filter((item) => hasTag(item, tags.electrical) && !hasTag(item, tags.battery))
    .map(({ id }) => id)).toEqual(['elevator']);
  expect(objects.filter((item) => hasTag(item, tags.electrical) && !hasTag(item, tags.hardened))
    .map(({ id }) => id)).toEqual(['phone', 'elevator']);
  expect(hasAllTags(gearTable['mobile-phone'], [tags.communications, tags.battery])).toBe(true);
  expect(hasTag(environmentObjects.elevator, 'another-module:electrical')).toBe(false);
});

test('blade tags can be matched against a target’s immunities without applying damage', () => {
  const knife = gearTable['kitchen-knife'];
  expect(hasAllTags(knife, [tags.small, tags.weapon, tags.bladed])).toBe(true);
  const target = { immunities: [tags.bladed] };
  expect(hasAnyTag(knife, target.immunities)).toBe(true);
  expect(hasAnyTag(knife, [tags.electrical, tags.battery])).toBe(false);
});

test('untagged older entities behave as empty sets and tags survive JSON storage', () => {
  const legacy: InventoryStack = { itemId: 'food', quantity: 1 };
  expect(hasTag(legacy, tags.small)).toBe(false);
  expect(hasAllTags(legacy, [])).toBe(true);
  expect(hasAnyTag(legacy, [])).toBe(false);
  const restored: Taggable = JSON.parse(JSON.stringify(gearTable['mobile-phone']));
  expect(hasTag(restored, tags.electrical)).toBe(true);
});
