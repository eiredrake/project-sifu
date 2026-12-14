import { expect, test } from 'vitest';
import { restoreSession, selectAction, startSession, submitForm } from '../../engine/session';
import { neighborhoodWatchModule as module } from './module';

test('purchases, refunds, and resume keep ratings and customization points together', () => {
  const initial = startSession(module);
  const bought = selectAction(initial.state, 'customize:strength:3', module);
  expect(bought.state.moduleState).toMatchObject({
    character: { fields: { strength: 3, unspentPoints: 43 } },
  });
  const lowBalance = ['customize:skill:blades:5', 'customize:skill:dodge:5']
    .reduce((result, action) => selectAction(result.state, action, module), bought);
  expect(() => selectAction(lowBalance.state, 'customize:skill:notice:5', module)).toThrow('Not enough');
  expect(() => selectAction(bought.state, 'customize:strength:0', module)).toThrow();
  expect(bought.state.moduleState).toMatchObject({
    character: { fields: { strength: 3, skills: [], unspentPoints: 43 } },
  });

  const resumed = restoreSession(JSON.parse(JSON.stringify(bought)), module);
  const refunded = selectAction(resumed.state, 'customize:strength:1', module);
  expect(refunded.state.moduleState).toMatchObject({
    character: { fields: { strength: 1, unspentPoints: 50 } },
  });
  const trained = selectAction(refunded.state, 'customize:skill:notice:3', module);
  expect(trained.state.moduleState).toMatchObject({
    character: { fields: { skills: [{ id: 'notice', rating: 3 }], unspentPoints: 41 } },
  });
  const untrained = selectAction(trained.state, 'customize:skill:notice:0', module);
  expect(untrained.state.moduleState).toMatchObject({ character: { fields: { skills: [], unspentPoints: 50 } } });

  const character = submitForm(trained.state, 'create-character', { name: 'Rating Tester' }, module);
  expect(() => selectAction(character.state, 'customize:skill:notice:2', module)).toThrow('cannot be lowered');
  const final = restoreSession(JSON.parse(JSON.stringify(character)), module);
  expect(final.state.moduleState).toMatchObject({
    character: { fields: { strength: 1, skills: [{ id: 'notice', rating: 3 }], unspentPoints: 41 } },
  });
});

test('finalized characters can purchase affordable increases', () => {
  const character = submitForm(startSession(module).state, 'create-character', { name: 'Tester' }, module);
  const upgraded = selectAction(character.state, 'customize:sanitySave:2', module);
  expect(upgraded.state.moduleState).toMatchObject({
    character: { fields: { sanitySave: 2, unspentPoints: 47 } },
  });
  expect(() => selectAction(upgraded.state, 'customize:sanitySave:1', module)).toThrow('cannot be lowered');
});
