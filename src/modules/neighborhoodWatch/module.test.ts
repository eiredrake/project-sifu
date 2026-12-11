import { expect, test, vi } from 'vitest';
import { enterRoom } from '../../engine/enterRoom';
import { selectAction, startSession, submitForm } from '../../engine/session';
import { submitRoll } from '../../engine/submitRoll';
import { neighborhoodWatchModule } from './module';
import { createNeighborhoodWatchSession } from './state';

test('entering AA requests a d10 and a roll of 4 discovers a Store', () => {
  const session = createNeighborhoodWatchSession();
  const command = { type: 'enterRoom', roomId: 'AA' } as const;
  const entry = enterRoom(session, command, neighborhoodWatchModule);

  expect(entry.state.pendingRoll).toEqual({
    actionId: 'discover-location',
    diceExpression: '1d10',
  });

  const result = submitRoll(entry.state, [4], neighborhoodWatchModule);

  expect(result.state.pendingRoll).toBeNull();
  expect(result.state.moduleState).toMatchObject({ discoveredLocations: { AA: 'Store' } });
  expect(result.events).toContainEqual(expect.objectContaining({
    type: 'textOutput',
    target: 'narration',
    text: 'Location AA: Store.',
  }));
});
test('creates one default name and keeps the draft when the name is rejected', () => {
  const random = vi.spyOn(Math, 'random').mockReturnValue(0);
  try {
    const opened = startSession(neighborhoodWatchModule);
    const formEvent = opened.events.find((event) => event.type === 'formRequested');
    expect(formEvent?.form.fields.map((field) => field.kind === 'file' ? undefined : field.value)).toEqual(['Alex Reed', 10, 1, 10, 10]);
    expect(() => submitForm(opened.state, 'create-character', { name: '   ' }, neighborhoodWatchModule))
      .toThrow('Enter a character name.');
    expect(opened.state.moduleState).toMatchObject({
      isCharacterCreated: false, character: { name: 'Alex Reed' },
    });
    const created = submitForm(opened.state, 'create-character', {
      name: '  Riley Chen  ', health: '99',
    }, neighborhoodWatchModule);
    expect(created.state.moduleState).toMatchObject({
      isCharacterCreated: true,
      character: { name: 'Riley Chen', fields: { health: 10, power: 1, sanity: 10, unspentPoints: 10 } },
    });
    expect(created.events).toContainEqual(expect.objectContaining({
      type: 'actionOffered', actionId: 'choose-start',
    }));
    expect(random).toHaveBeenCalledTimes(1);
  } finally {
    random.mockRestore();
  }
});

test('renames a character during play without changing stats, inventory, or discoveries', () => {
  const opened = startSession(neighborhoodWatchModule);
  const created = submitForm(opened.state, 'create-character', { name: 'Riley' }, neighborhoodWatchModule);
  const entered = selectAction(created.state, 'choose-start', neighborhoodWatchModule);
  const played = submitRoll(entered.state, [4], neighborhoodWatchModule);
  expect(played.events).toContainEqual(expect.objectContaining({
    type: 'actionOffered', actionId: 'rename-character',
  }));
  const rename = selectAction(played.state, 'rename-character', neighborhoodWatchModule);
  expect(rename.events).toContainEqual(expect.objectContaining({
    type: 'formRequested', form: expect.objectContaining({
      id: 'rename-character',
      fields: [expect.objectContaining({ id: 'name', value: 'Riley' })],
    }),
  }));
  expect(() => submitForm(rename.state, 'rename-character', { name: ' ' }, neighborhoodWatchModule))
    .toThrow('Enter a character name.');
  const renamed = submitForm(rename.state, 'rename-character', { name: '  Rowan  ' }, neighborhoodWatchModule);
  const expected = structuredClone(played.state) as {
    moduleState: { character: { name: string } };
  };
  expected.moduleState.character.name = 'Rowan';
  expect(renamed.state).toEqual(expected);
});
