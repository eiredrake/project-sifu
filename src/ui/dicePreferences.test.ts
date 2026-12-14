import { expect, test } from 'vitest';
import { defaultDicePreferences, diceOverrides, initializeModuleDice, moduleDicePreferences } from './dicePreferences';

test('module preferences inherit global values until initialized and stay isolated', () => {
  const base = { global: defaultDicePreferences, modules: {} };
  expect(moduleDicePreferences(base, 'neighborhood-watch').autoRollAdversary).toBe(true);
  const created = initializeModuleDice(base, 'neighborhood-watch');
  const changed = { ...created, modules: {
    ...created.modules, 'neighborhood-watch': { autoRollAdversary: false, adversaryColor: '#ff0000' },
  } };
  expect(initializeModuleDice(changed, 'neighborhood-watch')).toBe(changed);
  expect(moduleDicePreferences(changed, 'neighborhood-watch')).toMatchObject({
    autoRollAdversary: false, adversaryColor: '#ff0000', durationSeconds: 10,
  });
  expect(moduleDicePreferences(changed, 'another-module')).toEqual(defaultDicePreferences);
  expect(diceOverrides({ playerColor: 'invalid', durationSeconds: 0, autoRollAdversary: true }))
    .toEqual({ autoRollAdversary: true });
});
