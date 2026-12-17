import { withCreationPoints } from '../modules/neighborhoodWatch/creationTestFixtures';
import { expect, test } from 'vitest';
import type { GameModule } from './gameModule';
import { neighborhoodWatchModule } from '../modules/neighborhoodWatch/module';
import { selectAction, startSession, submitForm } from './session';
import { submitRoll } from './submitRoll';

/** Verifies that a module supplies its own initial choice. */
function opensModuleWithActions(): void {
  const gameModule: GameModule = {
    roomIds: ['test-room'],
    handleRequest(request) {
      if (request.type === 'sessionStarted') {
        return [{ type: 'offerAction', actionId: 'enter', label: 'Enter test room' }];
      }
      if (request.type === 'actionSelected' && request.actionId === 'enter') {
        return [{ type: 'enterRoom', roomId: 'test-room' }];
      }
      return [];
    },
  };
  const opened = startSession(gameModule);
  expect(opened.state.currentRoomId).toBeNull();
  expect(opened.events).toContainEqual({
    type: 'actionOffered', actionId: 'enter', label: 'Enter test room',
  });
  const entered = selectAction(opened.state, 'enter', gameModule);
  expect(entered.state.currentRoomId).toBe('test-room');
}

/** Verifies that Neighborhood Watch installs initial data before entering its first room. */
function opensNeighborhoodWatch(): void {
  const opened = startSession(neighborhoodWatchModule);
  expect(opened.state.currentRoomId).toBeNull();
  const created = submitForm(withCreationPoints(opened.state), 'create-character', { name: 'Riley' }, neighborhoodWatchModule);
  const entered = selectAction(selectAction(created.state, 'AA', neighborhoodWatchModule).state, 'begin', neighborhoodWatchModule);
  expect(entered.state.currentRoomId).toBe('AA');
  expect(entered.events).toContainEqual(expect.objectContaining({
    type: 'rollRequested', label: 'Reveal Location', diceExpression: '1d100',
  }));
  expect(() => selectAction(entered.state, 'move', neighborhoodWatchModule))
    .toThrow('Finish the pending roll');
  const completed = submitRoll(entered.state, [53], neighborhoodWatchModule);
  expect(completed.state.moduleState).toMatchObject({ discoveredLocations: { AA: 'Store' } });
}

test('sends a module-authored action back to its module', opensModuleWithActions);
test('Neighborhood Watch supplies its state, starting room, and required roll', opensNeighborhoodWatch);

test('Neighborhood Watch offers only Create Character and enables it for valid drafts', () => {
  const opened = startSession(neighborhoodWatchModule);
  const formControls = neighborhoodWatchModule.formControls!;
  const blank = formControls('create-character', { name: '   ' }, opened.state);
  expect(blank.primary).toMatchObject({
    label: 'Create Character', icon: 'gold-exclamation', disabled: false,
  });
  expect(blank.back).toBeUndefined();
  expect(() => submitForm(opened.state, 'create-character', { name: ' ' },
    neighborhoodWatchModule, 'create-character')).toThrow('This form action is unavailable.');

  const ready = formControls('create-character', { name: 'Morgan' }, withCreationPoints(opened.state));
  expect(ready.primary?.disabled).toBe(false);
  const created = submitForm(withCreationPoints(opened.state), 'create-character', { name: 'Morgan' },
    neighborhoodWatchModule, 'create-character');
  expect(created.events).toContainEqual(expect.objectContaining({
    type: 'rollOffered', actionId: 'random-start',
  }));
  expect(formControls('create-character', { name: 'Morgan' }, created.state)).toEqual({});
});
