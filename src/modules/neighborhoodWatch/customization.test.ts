import { withCreationPoints } from './creationTestFixtures';
import { expect, test } from 'vitest';
import { restoreSession, selectAction, startSession, submitForm } from '../../engine/session';
import { neighborhoodWatchModule as module } from './module';
import type { NeighborhoodWatchState } from './state';

test('purchases, refunds, and resume keep ratings and customization points together', () => {
  const initial = startSession(module);
  const bought = selectAction(initial.state, 'customize:strength:3', module);
  expect(bought.state.moduleState).toMatchObject({
    character: { fields: { strength: 3, unspentPoints: 43 } },
  });
  const lowBalance = ['customize:skill:blades:5', 'customize:skill:dodge:5']
    .reduce((result, action) => selectAction(result.state, action, module), bought);
  const rejected = selectAction(lowBalance.state, 'customize:skill:notice:5', module);
  expect(rejected.state).toEqual(lowBalance.state);
  expect(rejected.events.filter(({ type }) => type === 'toastRequested')).toHaveLength(1);
  expect(rejected.events).toContainEqual({ type: 'toastRequested',
    toast: { kind: 'error', message: 'Not enough customization points. Notice 0 → 5 costs 15 points.' } });
  expect(lowBalance.state.moduleState).toMatchObject({
    character: { fields: { skills: [{ id: 'blades', rating: 5 }, { id: 'dodge', rating: 5 }], unspentPoints: 13 } },
  });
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
    character: { fields: { skills: [{ id: 'notice', rating: 3 }], unspentPoints: 44 } },
  });
  const untrained = selectAction(trained.state, 'customize:skill:notice:0', module);
  expect(untrained.state.moduleState).toMatchObject({ character: { fields: { skills: [], unspentPoints: 50 } } });

  const character = submitForm(withCreationPoints(trained.state), 'create-character', { name: 'Rating Tester' }, module);
  expect(() => selectAction(character.state, 'customize:skill:notice:2', module)).toThrow('cannot be lowered');
  const final = restoreSession(JSON.parse(JSON.stringify(character)), module);
  expect(final.state.moduleState).toMatchObject({
    character: { fields: { strength: 1, skills: [{ id: 'notice', rating: 3 }], unspentPoints: 0 } },
  });
});

test('finalized characters can purchase affordable increases', () => {
  const character = submitForm(withCreationPoints(startSession(module).state), 'create-character', { name: 'Tester' }, module);
  const initial = withCreationPoints(character.state, 50);
  const session = initial.moduleState as NeighborhoodWatchState;
  const legacy = { ...initial, moduleState: { ...session, character: { ...session.character,
    fields: { ...session.character.fields, xp: 4, xpSpent: undefined },
  } } };
  const upgraded = selectAction(legacy, 'customize:sanitySave:2', module);
  expect(upgraded.state.moduleState).toMatchObject({
    character: { fields: { sanitySave: 2, unspentPoints: 50, xp: 4, xpSpent: 3 } },
  });
  expect(() => selectAction(upgraded.state, 'customize:sanitySave:1', module)).toThrow('cannot be lowered');
});

test('rank four costs ten, with a seven-point refund to rank two', () => {
  const initial = startSession(module);
  const trained = selectAction(initial.state, 'customize:skill:notice:4', module);
  expect(trained.state.moduleState).toMatchObject({
    character: { fields: { skills: [{ id: 'notice', rating: 4 }], unspentPoints: 40 } },
  });
  const refunded = selectAction(trained.state, 'customize:skill:notice:2', module);
  expect(refunded.state.moduleState).toMatchObject({
    character: { fields: { skills: [{ id: 'notice', rating: 2 }], unspentPoints: 47 } },
  });
});

test('legacy draft ranks retain their old refunds while new ranks use the new price', () => {
  const session = startSession(module);
  const state = session.state.moduleState as NeighborhoodWatchState;
  const legacy = { ...session, state: { ...session.state, moduleState: {
    ...state, ratingFloors: { 'skill:notice': 0 }, character: { ...state.character,
      fields: { ...state.character.fields, skills: [{ id: 'notice', rating: 2 }], unspentPoints: 45 },
    },
  } } };
  const resumed = restoreSession(legacy, module);
  expect(resumed.state.moduleState).toEqual(legacy.state.moduleState);
  const trained = selectAction(resumed.state, 'customize:skill:notice:4', module);
  expect(trained.state.moduleState).toMatchObject({ character: { fields: { unspentPoints: 38 } } });
  const roundTrip = restoreSession(JSON.parse(JSON.stringify(trained)), module);
  const refunded = selectAction(roundTrip.state, 'customize:skill:notice:1', module);
  expect(refunded.state.moduleState).toMatchObject({
    character: { fields: { skills: [{ id: 'notice', rating: 1 }], unspentPoints: 48 } },
  });
});
