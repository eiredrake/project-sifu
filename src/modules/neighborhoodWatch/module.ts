import type { ModuleRequest } from '../../engine/moduleRequests';
import type { GameModule } from '../../engine/gameModule';
import { gameViews, validateName } from './gameViews';
import { locationIds, mapLabels, type LocationId } from './map';
import { discoverLocation } from './discoverLocation';
import { createInitialState, type NeighborhoodWatchScene, type NeighborhoodWatchState, type TravelObstruction } from './state';
import type { ModulePreferences } from '../../engine/modulePreferences';

const renameAction = { type: 'offerAction', actionId: 'rename-character', label: 'Rename Character' } as const;
type Direction = 'North' | 'East' | 'South' | 'West';

/** Returns the canonical key shared by both sides of a connection. */
function connectionKey(first: LocationId, second: LocationId): string {
  return [first, second].sort().join(':');
}

/** Builds legal cardinal exits for a coordinate within the configured grid. */
function exitsFor(location: LocationId): readonly { direction: Direction; target: LocationId }[] {
  const column = mapLabels.indexOf(location[0] as typeof mapLabels[number]);
  const row = mapLabels.indexOf(location[1] as typeof mapLabels[number]);
  return ([
    ['North', mapLabels[column] + String.fromCharCode(65 + row - 1)],
    ['East', String.fromCharCode(65 + column + 1) + mapLabels[row]],
    ['South', mapLabels[column] + String.fromCharCode(65 + row + 1)],
    ['West', String.fromCharCode(65 + column - 1) + mapLabels[row]],
  ] as const).filter((item): item is readonly [Direction, string] =>
    mapLabels.includes(item[1][0] as typeof mapLabels[number]) &&
    mapLabels.includes(item[1][1] as typeof mapLabels[number]))
    .map(([direction, target]) => ({ direction, target: target as LocationId }));
}

/** Ensures a tentative obstacle preserves at least one route through the map. */
function preservesConnectivity(exits: Readonly<Record<string, TravelObstruction | null>>, key: string): boolean {
  const neighbors = new Map<string, string[]>();
  for (const id of locationIds) neighbors.set(id, []);
  for (const id of locationIds) for (const exit of exitsFor(id)) {
    const edge = connectionKey(id, exit.target);
    if (edge === key || exits[edge]?.cleared === false) continue;
    neighbors.get(id)?.push(exit.target);
  }
  const reached = new Set<string>(['AA']);
  const queue = ['AA'];
  while (queue.length) for (const target of neighbors.get(queue.shift()!) ?? []) {
    if (!reached.has(target)) { reached.add(target); queue.push(target); }
  }
  return reached.size === locationIds.length;
}

/**
 * Describes the character form for the current phase.
 * @param session - The current Neighborhood Watch session.
 * @param isRename - Whether the player is editing a finished character.
 * @returns The module form request.
 */
function characterForm(session: NeighborhoodWatchState, isRename: boolean): ModuleRequest {
  const { health, power, sanity, unspentPoints } = session.character.fields;
  return {
    type: 'requestForm',
    form: {
      id: isRename ? 'rename-character' : 'create-character',
      title: isRename ? 'Rename Character' : 'Create Character',
      submitLabel: isRename ? 'Save name' : 'Create Character',
      fields: [
        { id: 'name', label: 'Name', kind: 'text', value: session.character.name ?? '' },
        ...(isRename ? [] : [
          { id: 'health', label: 'Health', kind: 'display' as const, value: health },
          { id: 'power', label: 'Power', kind: 'display' as const, value: power },
          { id: 'sanity', label: 'Sanity', kind: 'display' as const, value: sanity },
          { id: 'points', label: 'Unspent customization points', kind: 'display' as const, value: unspentPoints },
        ]),
      ],
    },
  };
}

/**
 * Presents the starting grid and the actions available before confirmation.
 * @param selected - The selected coordinate, when the player has one.
 * @returns The map, setup prompt, and available actions.
 */
function startingPicker(selected?: LocationId): readonly ModuleRequest[] {
  return [
    {
      type: 'showText', target: 'narration', format: 'plain', display: 'replace',
      text: selected ? 'Current region: ' + selected : 'Where do you want to start?',
    },
    {
      type: 'requestMap',
      map: {
        name: 'Starting location map', kind: 'grid', shape: 'square',
        columns: mapLabels.length, rows: mapLabels.length,
        rowLabels: mapLabels, columnLabels: mapLabels,
        cells: locationIds.map((id) => ({
          id, name: id, selected: id === selected, highlighted: id === selected,
          ...(id === selected ? { text: id } : {}),
        })),
      },
    },
    { type: 'requestRoll', actionId: 'random-start', label: 'Random Start',
      diceExpression: '2d10', mode: 'optional', allowManual: false },
    ...(selected ? [{ type: 'offerAction' as const, actionId: 'begin', label: 'Begin' }] : []),
  ];
}

/**
 * Saves a proposed starting cell and redisplays setup.
 * @param session - The current Neighborhood Watch state.
 * @param selectedStartId - A valid column-first coordinate.
 * @returns The persisted selection and refreshed picker.
 */
function selectStart(
  session: NeighborhoodWatchState, selectedStartId: LocationId,
): readonly ModuleRequest[] {
  return [
    { type: 'replaceModuleState', moduleState: { ...session, selectedStartId } },
    ...startingPicker(selectedStartId),
  ];
}

function roadScene(locationId: LocationId): NeighborhoodWatchScene {
  return {
    locationId, locationType: 'Road',
    description: 'Ice glitters across the road. A car skids sideways toward you, while three snowmen watch from the bank.',
    visibleLoot: 'A shovel sticks out of the snowbank.',
    hiddenLoot: 'A sealed emergency kit is buried beneath the snow.',
    hiddenThreat: 'The buried snow shifts under the snowmen.',
    searched: false, revealed: false, dodgeResolved: false,
    temperatureFahrenheit: 18, snowDepthInches: 8, weather: 'Clear',
  };
}

function sceneDescription(scene: NeighborhoodWatchScene, preferences: ModulePreferences): string {
  const temperature = preferences.temperature === 'celsius'
    ? `${Math.round((scene.temperatureFahrenheit - 32) * 5 / 9)}°C`
    : `${scene.temperatureFahrenheit}°F`;
  const depth = preferences.measurements === 'metric'
    ? `${Math.round(scene.snowDepthInches * 2.54)} cm`
    : `${scene.snowDepthInches} inches`;
  return [
    `Current Location: ${scene.locationType}, location ${scene.locationId[0]}:${scene.locationId[1]}\nTemperature: ${temperature.replace('°', ' °')}\nWeather: ${scene.weather ?? 'Clear'}`,
    `Ice glitters across the road. Snow lies ${depth} deep, and three snowmen watch from the bank.`,
    scene.visibleLoot && (scene.shovelInspected
      ? 'The [snow shovel](action:inspect-shovel) is half buried, with its handle exposed.'
      : 'A [snow shovel](action:inspect-shovel) sticks out of the snowbank.'),
    scene.dodgeResolved ? scene.dodgeOutcome ?? 'The car has passed.' : 'A car skids sideways toward you.',
    scene.revealed && [scene.hiddenLoot, scene.hiddenThreat].filter(Boolean).join(' '),
    scene.searched && !scene.revealed && 'You find nothing concealed.',
    scene.dodgeResolved && 'You can travel:',
  ].filter(Boolean).join('\n\n');
}

function sceneText(scene: NeighborhoodWatchScene, preferences: ModulePreferences): ModuleRequest {
  return { type: 'showText', target: 'narration', format: 'markdown', display: 'replace',
    text: sceneDescription(scene, preferences) };
}

function sceneRequests(scene: NeighborhoodWatchScene, preferences: ModulePreferences = { measurements: 'us', temperature: 'fahrenheit' }): readonly ModuleRequest[] {
  return [
    sceneText(scene, preferences),
    ...(scene.searched ? [] : [{ type: 'offerAction' as const, actionId: 'search-scene', label: 'Search' }]),
    ...(scene.dodgeResolved ? [] : [{ type: 'requestRoll' as const, actionId: 'dodge-car',
      label: 'Roll 1d10 to Dodge', diceExpression: '1d10', mode: 'required' as const }]),
  ];
}

/** Builds the current location heading and module-defined travel actions. */
function locationRequests(session: NeighborhoodWatchState): readonly ModuleRequest[] {
  const location = session.currentLocationId;
  const type = session.discoveredLocations[location] ?? 'Unknown area';
  const exits = exitsFor(location);
  const scene = session.scenes?.[location];
  return [
    ...(scene ? sceneRequests(scene) : [{ type: 'showText' as const, target: 'narration' as const, format: 'plain' as const, display: 'replace' as const,
      text: [
        `Current Location: ${type}, ${location[0]}:${location[1]}.`,
        'You can travel:',
      ].filter(Boolean).join('\n') }]),
    ...(scene && !scene.dodgeResolved ? [] : exits.map(({ direction, target }) => {
      const obstruction = session.exits?.[connectionKey(location, target)];
      const blocked = obstruction && !obstruction.cleared;
      const label = blocked ? `${direction} — ${obstruction.reason}` : `${direction} to ${target[0]}:${target[1]}`;
      return { type: 'offerAction' as const, actionId: `travel:${target}`, label: direction,
        ...(blocked ? { icon: 'lock' as const,
          description: label } : {}) };
    })),
  ];
}

/** Generates a sparse door obstruction only when the full map remains connected. */
function generateObstruction(session: NeighborhoodWatchState, key: string): TravelObstruction | undefined {
  const existingCount = Object.values(session.exits ?? {}).filter((exit) => exit && !exit.cleared).length;
  const limit = Math.floor(locationIds.length / 10);
  if (existingCount >= limit || Math.random() >= 0.1) return undefined;
  const candidates: TravelObstruction[] = [
    { kind: 'locked-door', reason: 'Locked door', requiredTool: 'key', cleared: false },
    { kind: 'roadblock', reason: 'Blocked by a crash', requiredTool: 'extinguisher', cleared: false },
  ];
  for (const candidate of candidates) {
    if (preservesConnectivity({ ...session.exits, [key]: candidate }, key)) return candidate;
  }
  return undefined;
}

/** Neighborhood Watch's entry point for the Sifu engine. */
export const neighborhoodWatchModule: GameModule = {
  canActDuringRoll: (actionId, state) =>
    actionId === 'inspect-shovel' && state.pendingRoll?.actionId === 'dodge-car',
  roomIds: locationIds,
  gameViews,
  setupStatus(state) {
    const session = state.moduleState as NeighborhoodWatchState | undefined;
    if (!session?.isCharacterCreated) return 'Character creation is incomplete.';
    return state.currentRoomId === null ? 'Starting location has not been confirmed.' : null;
  },
  formControls(formId, values, state) {
    const session = state.moduleState as NeighborhoodWatchState | undefined;
    const hasName = Boolean(values.name?.trim());
    if (formId === 'create-character' && session && !session.isCharacterCreated) {
      return {
        primary: {
          id: 'create-character', label: 'Create Character',
          disabled: !hasName, icon: 'gold-exclamation',
        },
      };
    }
    if (formId === 'rename-character' && session?.isCharacterCreated) {
      return { primary: { id: 'save-name', label: 'Save name', disabled: !hasName } };
    }
    return {};
  },

  handleRequest(request) {
    if (request.type === 'actionSelected' && request.actionId === 'inspect-shovel') {
      const session = request.state.moduleState as NeighborhoodWatchState | undefined;
      const scene = session?.scenes?.[session.currentLocationId];
      if (!session || !scene?.visibleLoot) return [];
      const inspected = { ...scene, shovelInspected: true };
      const updated = { ...session, scenes: { ...session.scenes, [scene.locationId]: inspected } };
      return [{ type: 'replaceModuleState', moduleState: updated },
        ...(request.state.pendingRoll ? [] : locationRequests(updated))];
    }
    if (request.type === 'preferencesChanged') {
      const session = request.state?.moduleState as NeighborhoodWatchState | undefined;
      const locationId = request.state?.currentRoomId as LocationId | null | undefined;
      const scene = locationId ? session?.scenes?.[locationId] : undefined;
      return scene ? [sceneText(scene, request.preferences)] : [];
    }

    if (request.type === 'sessionStarted') {
      const moduleState = createInitialState();
      return [
        { type: 'replaceModuleState', moduleState },
        characterForm(moduleState, false),
      ];
    }

    if (request.type === 'sessionRestored') {
      const session = request.state.moduleState as NeighborhoodWatchState | undefined;
      if (!session?.isCharacterCreated) return [];
      return request.state.currentRoomId === null
        ? startingPicker(session.selectedStartId)
        : !request.state.pendingRoll && session.discoveredLocations[session.currentLocationId]
          ? locationRequests(session)
          : [];
    }

    if (request.type === 'rollCompleted' && request.actionId === 'random-start') {
      const session = request.state.moduleState as NeighborhoodWatchState | undefined;
      if (!session?.isCharacterCreated || request.state.currentRoomId !== null) return [];
      const [column, row] = request.faces.map((face) => mapLabels[face - 1]);
      if (!column || !row) throw new RangeError('Random Start needs a column and row from 1 to 10.');
      return selectStart(session, `${column}${row}`);
    }

    if (request.type === 'actionSelected' && request.actionId === 'search-scene') {
      const session = request.state.moduleState as NeighborhoodWatchState | undefined;
      const locationId = locationIds.find((id) => id === request.state.currentRoomId);
      const scene = locationId ? session?.scenes?.[locationId] : undefined;
      if (!session || !scene || scene.searched) return [];
      return [{ type: 'requestRoll', actionId: 'search-scene', label: 'Roll 1d10 to Search',
        diceExpression: '1d10', mode: 'required' }];
    }

    if (request.type === 'actionSelected' || request.type === 'formSubmitted') {
      const session = request.state.moduleState as NeighborhoodWatchState | undefined;
      if (!session) {
        throw new Error('Character creation requires an active session.');
      }

      if (request.type === 'actionSelected') {
        if (!session.isCharacterCreated) {
          return [];
        }
        if (request.state.currentRoomId === null) {
          const { selectedStartId } = session;
          if (request.actionId === 'begin' && selectedStartId) {
            return [
              { type: 'replaceModuleState', moduleState: {
                ...session, selectedStartId: undefined, currentLocationId: selectedStartId,
              } },
              { type: 'requestMap', map: null },
              { type: 'enterRoom', roomId: selectedStartId },
            ];
          }
          const coordinate = locationIds.find((id) => id === request.actionId);
          return coordinate ? selectStart(session, coordinate) : [];
        }
        if (request.actionId.startsWith('travel:')) {
          const target = request.actionId.slice('travel:'.length) as LocationId;
          const exit = exitsFor(session.currentLocationId).find((item) => item.target === target);
          if (!exit) return [];
          const key = connectionKey(session.currentLocationId, target);
          const obstruction = session.exits?.[key];
          if (obstruction && !obstruction.cleared) return locationRequests(session);
          const generated = Object.hasOwn(session.exits ?? {}, key)
            ? obstruction : generateObstruction(session, key);
          if (generated && !generated.cleared) {
            const updated = { ...session, exits: { ...session.exits, [key]: generated } };
            return [{ type: 'replaceModuleState', moduleState: updated }, ...locationRequests(updated)];
          }
          return [
            { type: 'replaceModuleState', moduleState: { ...session, currentLocationId: target } },
            { type: 'enterRoom', roomId: target },
          ];
        }
        return request.actionId === renameAction.actionId && request.state.currentRoomId !== null
          ? [characterForm(session, true)] : [];
      }

      const isCreating = !session.isCharacterCreated && request.formId === 'create-character';
      const isRenaming = session.isCharacterCreated && request.formId === 'rename-character' &&
        request.state.currentRoomId !== null;
      if (!isCreating && !isRenaming) {
        throw new Error('This character form is unavailable.');
      }

      const name = validateName(request.values.name);
      return [
        {
          type: 'replaceModuleState',
          moduleState: { ...session, isCharacterCreated: true, character: { ...session.character, name } },
        },
        ...(isCreating ? startingPicker() : []),
      ];
    }

    if (request.type === 'rollCompleted' && request.actionId === 'discover-location') {
      const session = request.state.moduleState as NeighborhoodWatchState | undefined;
      const locationId = locationIds.find((id) => id === request.state.currentRoomId);
      const [face] = request.faces;
    
      if (!session || locationId === undefined || face === undefined) {
        throw new Error('Location discovery needs a session, a valid square, and a die result.');
      }
    
      const nextSession = discoverLocation({ ...session, currentLocationId: locationId }, face);
      const locationType = nextSession.discoveredLocations[locationId];
      const scene = locationType === 'Road' ? roadScene(locationId) : undefined;
    
      const updated = scene
          ? { ...nextSession, scenes: { ...nextSession.scenes, [locationId]: scene } }
          : nextSession;
      return [
        { type: 'replaceModuleState', moduleState: updated },
        {
          type: 'showText',
          target: 'narration',
          text: `Location ${locationId}: ${locationType}.`,
          format: 'plain',
          display: 'append',
        },
        ...locationRequests(updated),
      ];
    }
        
    if (request.type === 'rollCompleted' &&
        (request.actionId === 'dodge-car' || request.actionId === 'search-scene')) {
      const session = request.state.moduleState as NeighborhoodWatchState | undefined;
      const locationId = locationIds.find((id) => id === request.state.currentRoomId);
      const scene = locationId ? session?.scenes?.[locationId] : undefined;
      const face = request.faces[0];
      if (!session || !locationId || !scene || face === undefined) return [];
      if (request.actionId === 'search-scene' && !scene.searched) {
        const nextScene = { ...scene, searched: true, revealed: face >= 4 };
        return [
          { type: 'replaceModuleState', moduleState: { ...session, scenes: { ...session.scenes, [locationId]: nextScene } } },
          { type: 'showText', target: 'narration', format: 'plain', display: 'append',
            text: nextScene.revealed ? `${scene.hiddenLoot} ${scene.hiddenThreat}` : 'You find nothing concealed.' },
          ...locationRequests({ ...session, scenes: { ...session.scenes, [locationId]: nextScene } }),
        ];
      }
      if (request.actionId === 'dodge-car' && !scene.dodgeResolved) {
        const fields = session.character.fields;
        const severe = face <= 3;
        const minor = face <= 6;
        const nextFields = { ...fields, wounds: (fields.wounds ?? 0) + (severe ? 2 : minor ? 1 : 0),
          flaws: severe ? [...(fields.flaws ?? []), 'Broken limb'] : fields.flaws };
        const outcome = severe ? 'The car hits you. You suffer a major wound and a broken limb.'
          : minor ? 'You are clipped by the car and suffer a minor wound.' : 'You dodge cleanly.';
        const nextScene = { ...scene, dodgeResolved: true, dodgeOutcome: outcome };
        const updated = { ...session, character: { ...session.character, fields: nextFields },
          scenes: { ...session.scenes, [locationId]: nextScene } };
        return [
          { type: 'replaceModuleState', moduleState: updated },
          ...locationRequests(updated),
        ];
      }
      return [];
    }

    if (request.type === 'roomEntered') {
      const session = request.state.moduleState as NeighborhoodWatchState | undefined;
      if (!session || request.roomId !== session.currentLocationId) return [];
      if (session.discoveredLocations[session.currentLocationId]) return locationRequests(session);
    }

    if (request.type !== 'roomEntered') {
      return [];
    }

    const session = request.state.moduleState;
    if (typeof session !== 'object' || session === null || !('discoveredLocations' in session)) {
      throw new Error('Neighborhood Watch session is missing its location data.');
    }

    const { discoveredLocations } = session as NeighborhoodWatchState;
    if (typeof discoveredLocations !== 'object' || discoveredLocations === null) {
      throw new Error('Neighborhood Watch location data is invalid.');
    }

    if (Object.hasOwn(discoveredLocations, request.roomId)) {
      const scene = (session as NeighborhoodWatchState).scenes?.[request.roomId as LocationId];
      return scene ? sceneRequests(scene) : [];
    }

    const locationId = request.roomId as LocationId;
    const neighborhoodState = session as NeighborhoodWatchState;
    const exits: Record<string, TravelObstruction | null> = { ...neighborhoodState.exits };
    for (const exit of exitsFor(locationId)) {
      const key = connectionKey(locationId, exit.target);
      if (!Object.hasOwn(exits, key)) exits[key] = null;
    }
    return [{ type: 'replaceModuleState', moduleState: { ...neighborhoodState, exits } }, {
      type: 'requestRoll',
      mode: 'required',
      actionId: 'discover-location',
      label: 'Roll 1d10 to discover this location',
      diceExpression: '1d10',
    }];
  },
};
export default neighborhoodWatchModule;
