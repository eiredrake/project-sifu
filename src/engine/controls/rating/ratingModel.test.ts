import { expect, test } from 'vitest';
import { ratingRange, ratingSteps, ratingWindow } from './ratingModel';

test('the stepped range includes aligned endpoints and rejects off-step values', () => {
  const configuration = { label: 'Test', min: 10, max: 20, step: 5, value: 15 };
  const range = ratingRange(configuration);
  expect(Array.from({ length: range.count }, (_, index) => range.at(index))).toEqual([10, 15, 20]);
  expect(ratingRange({ ...configuration, max: 19 }).count).toBe(2);
  expect(() => ratingRange({ ...configuration, value: 16 })).toThrow();
  expect(() => ratingRange({ ...configuration, step: 0 })).toThrow();
  const decimal = ratingRange({ label: 'Decimal', min: 0, max: 0.3, step: 0.1, value: 0.3 });
  expect(decimal.count).toBe(4);
  expect(decimal.at(3)).toBe(0.3);
});

test('an unranked value leaves the normal keys available and the compact window reaches both ends', () => {
  expect(ratingRange({ label: 'Skill', min: 1, max: 5, value: 0, unranked: 0 }).count).toBe(5);
  expect(ratingWindow(9, 2, 5)).toMatchObject({ start: 1, end: 3 });
  expect(ratingWindow(9, 8, 5).end).toBe(8);
  expect(ratingWindow(9, 0, 5).start).toBe(0);
  expect(ratingWindow(9, 3, 3)).toMatchObject({ start: 3, end: 3 });
});

test('step arrows include unranked, honor the editing floor and stop at the maximum', () => {
  const skill = { label: 'Skill', min: 1, max: 5, value: 0, unranked: 0 };
  expect(ratingSteps(skill)).toEqual({ higher: 1, lower: undefined });
  expect(ratingSteps({ ...skill, value: 1 })).toEqual({ higher: 2, lower: 0 });
  expect(ratingSteps({ ...skill, value: 1, stepFloor: 1 })).toEqual({ higher: 2, lower: undefined });
  expect(ratingSteps({ ...skill, value: 5 })).toEqual({ higher: undefined, lower: 4 });
});
