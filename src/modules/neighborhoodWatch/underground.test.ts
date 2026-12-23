import { lightSourceIds } from './lightSources';
import { carryingCapacity } from './capacity';
import { rollCatalogItem } from './itemTables';
import { rollSearchLoot } from './searchLoot';
import { expect, test, vi } from 'vitest';
import { restoreSession, selectAction } from '../../engine/session';
import { submitRoll } from '../../engine/submitRoll';
import type { EngineResult } from '../../engine/applyModuleRequests';
import { validateSnapshot } from '../../ui/gameSaves';
import { neighborhoodWatchModule as module } from './module';
import { createInitialState, type NeighborhoodWatchState } from './state';
import { generateScene } from './sceneTables';
import { sceneAdversary } from './melee';
import { undergroundRanges } from './locationTypes';

function start(): EngineResult {
  const session = { ...createInitialState('Barry'), isCharacterCreated: true };
  return { state: { currentRoomId: 'AA', pendingRoll: { actionId: 'reveal-location', diceExpression: '1d100' },
    moduleState: session }, events: [] };
}

function action(result: EngineResult, id: string) {
  return selectAction(result.state, id, module);
}

function roll(result: EngineResult, face: number) {
  return submitRoll(result.state, [face], module);
}

function reload(result: EngineResult) {
  const snapshot: unknown = JSON.parse(JSON.stringify(result));
  validateSnapshot(snapshot, module);
  return restoreSession(snapshot, module);
}

function offered(result: EngineResult, actionId: string, direction?: string) {
  return result.events.some((event) => event.type === 'actionOffered' && event.actionId === actionId &&
    (!direction || event.direction === direction));
}

test('a second entrance connects an explored tunnel across reload without changing its contents', () => {
  const random = vi.spyOn(Math, 'random').mockReturnValue(.99);
  try {
    const street = roll(start(), 70);
    expect(offered(street, 'travel:AA-u', 'Down')).toBe(true);
    expect(module.gameViews?.map(street.state).mapLevels).toBeUndefined();
    const down = roll(action(street, 'travel:AA-u'), 1);
    expect(offered(down, 'travel:AA', 'Up')).toBe(true);
    const map = module.gameViews!.map(down.state);
    expect(map.currentMapLevel).toBe('underground');
    expect(map.mapLevels?.map(({ label }) => label)).toEqual(['Street Level', 'Underground']);
    const dark = roll(action(down, 'travel:BA-u'), 1);
    expect(offered(dark, 'travel:BA', 'Up')).toBe(false);
    const tunnel = (dark.state.moduleState as NeighborhoodWatchState).scenes!['BA-u']!;
    const backUp = action(action(dark, 'travel:AA-u'), 'travel:AA');
    const second = reload(roll(action(backUp, 'travel:BA'), 70));
    expect(offered(second, 'travel:BA-u', 'Down')).toBe(true);
    expect(module.gameViews!.map(second.state).mapLevels?.[1].map.cells.find(({ id }) => id === 'BA-u')?.tooltip)
      .toContain('Up to Street Level');
    const arrived = action(second, 'travel:BA-u');
    expect(arrived.state.pendingRoll).toBeNull();
    expect(offered(arrived, 'travel:BA', 'Up')).toBe(true);
    const saved = (arrived.state.moduleState as NeighborhoodWatchState).scenes!['BA-u']!;
    expect(saved).toMatchObject({ locationType: tunnel.locationType, discoveryId: tunnel.discoveryId,
      visibleGear: tunnel.visibleGear, searched: tunnel.searched });
    expect(action(arrived, 'travel:BA').state.currentRoomId).toBe('BA');
  } finally {
    random.mockRestore();
  }
});

test('lighting exposes the saved scene and a dark stumble can persist and injure', () => {
  const random = vi.spyOn(Math, 'random').mockReturnValue(.99);
  try {
    const begun = start();
    const session = begun.state.moduleState as NeighborhoodWatchState;
    const equipped = { ...begun, state: { ...begun.state, moduleState: {
      ...session, inventory: [...session.inventory, { itemId: 'flashlight', quantity: 1 }],
    } } };
    const down = roll(action(roll(equipped, 70), 'travel:AA-u'), 1);
    const dark = roll(action(down, 'travel:BA-u'), 1);
    expect(offered(dark, 'search-scene')).toBe(false);
    expect(action(dark, 'search-scene').state.pendingRoll).toBeNull();
    expect(dark.events).toContainEqual(expect.objectContaining({ type: 'textOutput', text: expect.stringContaining('pitch black') }));
    const scene = (dark.state.moduleState as NeighborhoodWatchState).scenes?.['BA-u'];
    const lit = action(dark, 'underground:light');
    expect((lit.state.moduleState as NeighborhoodWatchState).scenes?.['BA-u']).toEqual(scene);
    expect(offered(lit, 'search-scene')).toBe(true);
    const off = action(lit, 'underground:light');
    expect(offered(off, 'travel:AA-u', 'W')).toBe(true);
    const landing = action(off, 'travel:AA-u');
    random.mockReturnValue(0);
    const stumble = reload(action(landing, 'travel:BA-u'));
    expect(stumble.state.pendingRoll?.actionId).toBe('underground:stumble');
    expect(module.scenePrompt?.(stumble.state)?.title).toContain('boot catches');
    const failed = roll(stumble, 1);
    expect(failed.state.moduleState).toMatchObject({ character: { fields: { health: 9,
      traumas: [expect.objectContaining({ source: 'Dark tunnel fall' })] } } });
  } finally {
    random.mockRestore();
  }
});

test('underground discovery covers the full percentile range and Sewer Gators can fight', () => {
  for (let face = 1; face <= 100; face++) {
    expect(undergroundRanges.filter(([from, to]) => face >= from && face <= to)).toHaveLength(1);
  }
  const rolls = [.7, .99];
  const gator = generateScene('AA-u', 'Sewer Tunnel', () => rolls.shift() ?? 0);
  expect(gator.encounter?.id).toBe('road-gator');
  expect(sceneAdversary(gator.encounter)?.name).toBe('Sewer Gator');
  expect(generateScene('AA', 'Road', () => .65).encounter?.id).not.toBe('road-gator');
});

test.each(lightSourceIds)('%s occupies one slot and lights the same saved underground scene', (itemId) => {
  const random = vi.spyOn(Math, 'random').mockReturnValue(.99);
  try {
    const down = roll(action(roll(start(), 70), 'travel:AA-u'), 1);
    const dark = roll(action(down, 'travel:BA-u'), 1);
    const session = dark.state.moduleState as NeighborhoodWatchState;
    const supplied = { ...session, inventory: [...session.inventory, { itemId, quantity: 1 }] };
    expect(carryingCapacity(supplied).used - carryingCapacity(session).used).toBe(1);
    const lit = action({ ...dark, state: { ...dark.state, moduleState: supplied } }, 'underground:light');
    expect(offered(lit, 'search-scene')).toBe(true);
    expect((lit.state.moduleState as NeighborhoodWatchState).scenes?.['BA-u']).toEqual(session.scenes?.['BA-u']);
    const draws = [24, lightSourceIds.indexOf(itemId) * 20 + 1];
    expect(rollCatalogItem('equipment', () => draws.shift() ?? 1)?.id).toBe(itemId);
    for (const [type, site] of [['Garage', 'abandoned'], ['Store', 'hardware'], ['Utility Passage', undefined]] as const) {
      const loot = [.99, lightSourceIds.indexOf(itemId) / 5 + .01];
      expect(rollSearchLoot(type, false, 0, () => loot.shift() ?? 0, site).gearId).toBe(itemId);
    }
  } finally {
    random.mockRestore();
  }
});
