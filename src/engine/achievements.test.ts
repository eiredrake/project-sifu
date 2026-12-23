import { expect, test } from 'vitest';
import { achievementKey } from './achievements';
import type { GameModule } from './gameModule';
import { restoreSession, selectAction, startSession } from './session';

test('awards once after three distinct actions and ignores restore-time effects', () => {
  const catalog = { scope: 'test', entries: [
    { id: 'help', name: 'Help', description: 'Help three times.', target: 3 },
    { id: 'hidden', name: 'Hidden', description: 'Secret.', hidden: true },
  ] };
  const module: GameModule = {
    roomIds: [], achievements: catalog,
    handleRequest(request) {
      if (request.type === 'sessionRestored') return [
        { type: 'updateAchievement', id: 'help', eventId: 'restore', change: { kind: 'increment', value: 1 } },
        { type: 'playSound', playbackId: 'restore', track: 'Effects', mode: 'once', asset: '/example.wav' },
      ];
      if (request.type !== 'actionSelected') return [];
      if (request.actionId === 'show') return [{ type: 'requestAchievements' }];
      if (request.actionId === 'award') return [
        { type: 'updateAchievement', id: 'hidden', eventId: 'award', change: { kind: 'award' } },
      ];
      return [{ type: 'updateAchievement', id: 'help', eventId: request.actionId,
        change: request.actionId === 'first' ? { kind: 'set', value: 1 } : { kind: 'increment', value: 1 } }];
    },
  };
  const first = selectAction(startSession(module).state, 'first', module);
  const second = selectAction(first.state, 'second', module);
  const restored = restoreSession(JSON.parse(JSON.stringify(second)), module);
  const key = achievementKey(catalog, 'help');
  expect(restored.state.achievements?.[key].progress).toBe(2);
  expect(restored.events).toEqual([]);
  expect(selectAction(restored.state, 'second', module).state).toEqual(restored.state);
  const third = selectAction(restored.state, 'third', module);
  expect(third.state.achievements?.[key]).toMatchObject({ progress: 3, unlockDate: expect.any(String) });
  expect(third.events).toEqual([{ type: 'achievementUnlocked', achievement: catalog.entries[0] }]);
  expect(restoreSession(JSON.parse(JSON.stringify(third)), module).events).toEqual([]);
  expect(selectAction(third.state, 'fourth', module).events).toEqual([]);
  expect(selectAction(third.state, 'award', module).events).toHaveLength(1);
  expect(selectAction(third.state, 'show', module).events).toEqual([{ type: 'achievementsRequested' }]);
  const other = { ...module, achievements: { ...catalog, scope: 'other' } };
  const independent = selectAction(third.state, 'first', other);
  expect(independent.state.achievements?.[achievementKey(other.achievements, 'help')].progress).toBe(1);
});
