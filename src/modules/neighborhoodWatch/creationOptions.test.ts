import { withCreationPoints } from './creationTestFixtures';
import { expect, test } from 'vitest';
import { restoreSession, selectAction, startSession, submitForm } from '../../engine/session';
import { neighborhoodWatchModule as module } from './module';
import type { NeighborhoodWatchState } from './state';

test('pool maximums cost two points per step, refund, and cannot exceed 15', () => {
  const initial = startSession(module);
  const raised = selectAction(initial.state, 'creation:pool:health:15', module);
  expect(raised.state.moduleState).toMatchObject({
    character: { fields: { health: 10, healthMax: 15, unspentPoints: 40 } },
  });
  expect(() => selectAction(raised.state, 'creation:pool:health:16', module)).toThrow('10 to 15');
  const lowered = selectAction(raised.state, 'creation:pool:health:13', module);
  expect(lowered.state.moduleState).toMatchObject({
    character: { fields: { health: 10, healthMax: 13, unspentPoints: 44 } },
  });
});

test('obsolete damage-trait actions leave player choices and points unchanged', () => {
  const initial = startSession(module);
  for (const action of ['creation:add:immunity:fire', 'creation:add:vulnerability:blunt']) {
    expect(() => selectAction(initial.state, action, module)).toThrow('unavailable');
  }
  expect(initial.state.moduleState).toMatchObject({
    character: { fields: { boons: [], banes: [], unspentPoints: 50 } },
  });
});

test('finalized pool maximums and points survive reload', () => {
  const initial = startSession(module);
  const draft = selectAction(initial.state, 'creation:pool:health:13', module);
  const finished = submitForm(withCreationPoints(draft.state), 'create-character', { name: 'Tester' }, module);
  const restored = restoreSession(JSON.parse(JSON.stringify(finished)), module);
  expect(module.gameViews?.character(restored.state)?.fields).toContainEqual(
    expect.objectContaining({ label: 'Health Pool', value: '13/13' }),
  );
  expect(restored.state.moduleState).toMatchObject({ character: { fields: { unspentPoints: 0 } } });
  expect(() => selectAction(restored.state, 'creation:pool:health:12', module)).toThrow('locked');
});

test('a legacy draft retains its own point balance on reload', () => {
  const initial = startSession(module);
  const session = initial.state.moduleState as NeighborhoodWatchState;
  const legacy = { ...initial, state: { ...initial.state, moduleState: { ...session,
    character: { ...session.character, fields: { ...session.character.fields, unspentPoints: 7 } },
  } } };
  expect(restoreSession(legacy, module).state.moduleState).toMatchObject({
    character: { fields: { unspentPoints: 7 } },
  });
});
