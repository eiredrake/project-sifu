import { modernHumanName, registerHumanNames } from './humanNames';
import tenBlocksArtwork from './ten-blocks.webp';
import { activeTraumas, addTrauma, treatTrauma, traumaSupplies, traumaDefinition, traumaMessage, traumaRestricts,
  type TraumaKind } from './traumas';
import { milestoneChanges, revisedMilestones } from './milestones';
import { acquiredPhobia, phobiaAgainst } from './phobias';
import { availableClue, canFileReport, clueAction, fileReport, recoverClue, reportAction,
  stageMessage, storyBalance, storyJournal, updateStory } from './story';
import { abandonSafehouse, canClaimBuilding, safehouseCount, safehouseEstablished, changeMission, claimBuilding, establishHome, journal, moveStash, settleEscort, visitWorld, residentMissions, isBuilding, enterBuilding, withdrawSafehouseSupplies } from './world';
import { buyStoreItem, buyFoodAction, buyMaterialsAction, buySleepingPrefix, isSleepingItem, isHardwareStore, openStoreAction, shopPrompt, storeAtPlayer } from './store';
import { currentOccupant, occupantItem, occupantProfile, populateOccupants, settleOccupantControl, startingSafehouse } from './occupants';
import { adversaryInteraction } from './adversaryActions';
import { percentileValues } from './percentileTables';
import { examineExtraGear, examineExtraGearPrefix, extraGearActionPrefix, extraGearField, selectExtraGear, grantStarterKit, previewStarterKit, selectStarterKit, starterKitActionPrefix, starterKitFields } from './starterKits';
import { equippedWeapon, migrateEquippedWeapon, renameWeapon, weaponEquipChoices, weaponEquipPrefix, weaponRenamePrefix, weaponRenamePrompt } from './weaponEquipment';
import { advanceTurn } from './melee';
import { discardInventory, discardInventoryPrefix, examineInventoryPrefix, inventoryPrompt,
  useInventoryItem, useInventoryPrefix } from './inventoryRows';
import { carryingCapacity, changeInventory, inventoryActionPrefix, stackReference } from './capacity';
import { equipmentRollId } from './itemTables';
export { itemTables, rollCatalogItem } from './itemTables';
import { traitCatalog } from './traitCatalog';
import { traitCheckBonus } from './traitChecks';
import { chooseInteraction, escortBrief, escortItem, finishEscort, interactionPrompt,
  isProtectedChild } from './encounterInteractions';
import { collectSearchSupplies, rollSearchLoot, searchTarget } from './searchLoot';
import { advanceSurvival, logSurvival, survivalBalance, travelTo } from './survival';
import type { SceneLogEntry } from './state';
import { carWarning, readGameLog, recordLogOrder, sceneHistory } from './sceneHistory';
import { changeTrait, traitActionPrefix, traitLists, unspentPointsMessage,
  validateCreationTraits, type CreationTrait } from './creationTraits';
import { randomizeCharacter, randomizeCharacterAction } from './randomCharacter';
import { changeCreationOption, creationActionPrefix, finalizePools, poolField, poolMaximum } from './creationOptions';
import { changeRating, customizationRatings, InsufficientCustomizationPoints, ratingActionPrefix } from './customization';
import type { ModuleRequest } from '../../engine/moduleRequests';
import type { GameModule } from '../../engine/gameModule';
import { characterDetails, gameViews, validateName } from './gameViews';
import { allLocationIds, connectionKey, exitsFor, locationIds, mapLabels, underground, interiorId, isInterior, streetId, type LocationId } from './map';
import { discoverLocation } from './discoverLocation';
import { hasCarriedLight, toggleCarriedLight } from './lightSources';
import { inDarkness, stumbleAction, stumbleWarning, undergroundBalance, worldExits } from './underground';
import { locationRanges } from './locationTypes';
import { noRespawnMessage, resolvePoolOutcome, respawn, respawnAction, respawnDestination } from './poolOutcomes';
import { characterFields, createInitialState, type NeighborhoodWatchScene, type NeighborhoodWatchState, type TravelObstruction } from './state';
import { resolveCheck, type Check } from './savingThrows';
import { alleyChecks, alleyEventNarration, type AlleyEvent } from './alleyEvents';
import type { ModulePreferences } from '../../engine/modulePreferences';
import { findGear, gearTable, type GearInstance } from './gear';
import { locationEdit, locationName } from './locationNames';
import { generateScene, locations } from './sceneTables';
import { clockText, changeWeather, startTime, type NeighborhoodTime } from './weather';
import { brokenVehicle, roadChecks, roadEventNarration, workingVehicle } from './roadEvents';
import { scarecrow, sceneAdversary } from './melee';
import { encounterLoot, inMelee, isDefeated, meleeControls, meleeScenePrompt, openingAnnouncement, meleeStep, migrateSavedMelee } from './meleeFlow';

/** Reads visible gear, including the shovel in saves from before instance IDs. */
function visibleGear(scene: NeighborhoodWatchScene): readonly GearInstance[] {
  return scene.visibleGear ?? (scene.visibleLoot
    ? [{ id: `${scene.locationId}:snow-shovel`, gearId: 'snow-shovel' }] : []);
}

const renameAction = { type: 'offerAction', actionId: 'rename-character', label: 'Rename Character' } as const;

const carSave: Check = { ability: { kind: 'save', id: 'avoid' }, tn: 9 };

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
const rerollNameAction = 'creation:reroll-name';

function characterForm(session: NeighborhoodWatchState, isRename: boolean, catalog: readonly CreationTrait[] = [],
  replaceName = false): ModuleRequest {
  const ratings = isRename ? [] : customizationRatings(session);
  const kits = isRename ? [] : starterKitFields(session);
  return {
    type: 'requestForm',
    form: {
      id: isRename ? 'rename-character' : 'create-character',
      title: isRename ? 'Rename Character' : 'Neighborhood Watch - Character Generation',
      submitLabel: isRename ? 'Save name' : 'Create Character',
      ...(isRename ? {} : { header: { titleField: 'name', counterField: 'points',
        nameAction: { id: rerollNameAction, label: 'Reroll name' } }, primaryPlacement: 'tabs' as const, panels: [
        { title: 'Statistics', rows: [
          ['health', 'power', 'sanity'], ['avoid', 'toughness', 'sanity-save'],
          ['strength', 'dexterity', 'reaction'],
        ] },
        { title: 'Skills', layout: 'rating-list' as const, rows: ratings.filter(({ skill }) => skill).map(({ id }) => [id]) },
        { title: 'Boons and Banes', layout: 'split' as const, rows: [['boons', 'banes']] },
        { title: 'Inventory', rows: [['starter-kit'], ['extra-starting-gear']] },
        { title: 'Images', layout: 'character-images' as const, rows: [] },
      ] }),
      fields: [
        ...(isRename ? [] : [{ id: 'points', label: 'Points Left',
          kind: 'display' as const, value: session.character.fields.unspentPoints }]),
        { id: 'name', label: 'Name', kind: 'text', value: session.character.name ?? '', ...(replaceName ? { replaceDraft: true } : {}) },
        ...(isRename ? [] : [
          ...characterDetails(previewStarterKit(session)).filter(({ id }) =>
            !['points', 'conditions', 'skills', 'boons', 'banes', 'xp', 'inventory'].includes(id))
            .map((field) => {
              const { id, label } = field;
              return id === 'health' || id === 'power' || id === 'sanity'
                ? poolField(session.character.fields, id, label)
                : { ...field, kind: 'display' as const, rating: ratings.find((rating) => rating.id === id)?.rating };
            }),
          ...traitLists(session, catalog),
          { id: 'starter-kit', label: 'Starter Kit', kind: 'choice-select' as const,
            selected: starterKitActionPrefix + (session.starterKitId ?? 'scavenger'),
            options: kits.map(({ label, description, preview, action }) =>
              ({ label, description, preview, actionId: action.id })) },
          extraGearField(session),
          ...ratings.filter(({ skill }) => skill).map((field) => ({ ...field, kind: 'display' as const })),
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

/** Delivers a gameplay message through the shared timed notification queue. */
function gameplayNotice(message: string, kind: 'info' | 'success' | 'error',
  channel?: import('../../engine/missions').Communication['channel']): ModuleRequest {
  const portrait = message.includes(scarecrow.name) && scarecrow.image
    ? { name: scarecrow.name, source: scarecrow.image } : undefined;
  return { type: 'showToast', toast: { presentation: 'gameplay', message, kind, ...(channel ? { channel } : {}),
    ...(portrait ? { portrait } : {}) } };
}

/** Sends a module message to the Scene Log. */
function logText(entry: SceneLogEntry, display: 'replace' | 'append' = 'append',
  logDivider = false): ModuleRequest {
  const content = typeof entry === 'string' ? { text: entry } : entry;
  return { type: 'showText', target: 'sceneLog', format: 'plain', display, logDivider, ...content };
}

/** Restores the saved log for this scene, replacing the previous location's log. */
function showSceneLog(
  scene?: NeighborhoodWatchScene, earlier: readonly (readonly SceneLogEntry[])[] = [],
  arrival: readonly SceneLogEntry[] = [],
): readonly ModuleRequest[] {
  return [...earlier, scene ? sceneHistory(scene) : arrival].flatMap((messages, index) => [
    logText(`Visit ${index + 1}`, index === 0 ? 'replace' : 'append', true),
    ...messages.map((message) => logText(message)),
  ]);
}

function sceneDescription(
  scene: NeighborhoodWatchScene, preferences: ModulePreferences, name: string,
  time: NeighborhoodTime | undefined, description = encounterDescription(scene),
): string {
  const weather = scene.indoors ? { label: 'Sheltered indoors', fahrenheit: scene.temperatureFahrenheit }
    : time?.weather ?? { label: scene.weather ?? 'Clear', fahrenheit: scene.temperatureFahrenheit,
      snowInches: scene.snowDepthInches };
  const snowInches = 'snowInches' in weather ? weather.snowInches : undefined;
  const temperature = preferences.temperature === 'celsius'
    ? `${Math.round((weather.fahrenheit - 32) * 5 / 9)} °C`
    : `${weather.fahrenheit} °F`;
  const depth = preferences.measurements === 'metric'
    ? `${Math.round((snowInches ?? 0) * 2.54)} cm` : `${snowInches ?? 0} inches`;
  return [
    `Current Location: ${name} Rename location\nTemperature: ${temperature}\nWeather: ${weather.label}\n${clockText(time)}`,
    description,
    snowInches ? `Snow lies ${depth} deep.` : '',
    scene.vehicle === brokenVehicle.id ? brokenVehicle.description :
      scene.vehicle === workingVehicle.id ? workingVehicle.description : '',
    ...visibleGear(scene).map(({ gearId }) => gearId === 'snow-shovel' && snowInches
      ? 'A snow shovel sticks out of the snowbank.' : `You can see a ${gearTable[gearId].name} nearby.`),
  ].filter(Boolean).join('\n\n');
}

/** Reads the current scene description without replaying a resolved NPC's opening. */
function encounterDescription(scene: NeighborhoodWatchScene): string {
  if (scene.interaction === 'custody') return 'The mugger is in custody.';
  if (isProtectedChild(scene)) {
    if (scene.interaction === 'reassured') return 'The lost child is calmer now.';
    if (scene.interaction === 'escorting') return 'The child is ready to follow you.';
    if (scene.interaction === 'rescued') return 'The curb where you found the child is empty.';
    if (scene.interaction === 'left') return 'You left the child by the curb.';
  }
  if (scene.encounter && !scene.encounterNotice && scene.discoveryId === scene.encounter.id) {
    return locations[scene.locationType].base;
  }
  return scene.discoveryId ? scene.description : 'The road curves past a low embankment.';
}

const powerRecoveryDescription = 'You can replenish your Power Pool here.';

/** Checks whether the current holy place offers character Power recovery. */
function offersPowerRecovery(session: NeighborhoodWatchState): boolean {
  const place = session.world?.locations[session.currentLocationId];
  const scene = session.scenes?.[session.currentLocationId];
  return place?.type === 'Holy Place' && place.condition === 'active' && !place.safehouse &&
    !place.danger && !inMelee(scene) && (!scene?.encounter || Boolean(scene.melee));
}

const defaultUnits: ModulePreferences = { measurements: 'us', temperature: 'fahrenheit' };

/** Describes ongoing scene hazards and the exits that are still obstructed. */
function visibleHazards(scene: NeighborhoodWatchScene, session: NeighborhoodWatchState): readonly string[] {
  const road = scene.roadEvent;
  const alley = scene.alleyEvent;
  const eventText = road?.id === 'plumbing-problems' ? roadEventNarration(road.id)
    : road && !road.resolved && road.id !== 'vehicle-breakdown' ? roadEventNarration(road.id)
      : alley && !alley.resolved ? alleyEventNarration(alley.id) : undefined;
  const blockedExits = exitsFor(scene.locationId).flatMap(({ direction, target }) => {
    const obstruction = session.exits?.[connectionKey(scene.locationId, target)];
    return obstruction && !obstruction.cleared
      ? [direction + ' exit blocked: ' + obstruction.reason + '.'] : [];
  });
  return [...(!scene.dodgeResolved ? [carWarning] : []), ...(eventText ? [eventText] : []), ...blockedExits];
}

function darkBrief(id: LocationId, time?: NeighborhoodTime): ModuleRequest {
  return { type: 'showText', target: 'locationDescription', format: 'plain', display: 'replace',
    text: 'Underground, location ' + id[0] + ':' + id[1] + '\n' + clockText(time) +
      '\n\nIt is pitch black. You can feel the passage walls and hear echoes ahead. You need a light to look around or search.' };
}

const stumbleCheck: Check = { ability: { kind: 'save', id: 'avoid' }, tn: undergroundBalance.stumbleTarget };

/** Saves the hazard before offering its ordinary exploding Avoid check. */
function maybeStumble(session: NeighborhoodWatchState): NeighborhoodWatchState {
  const id = session.currentLocationId;
  const scene = session.scenes?.[id];
  if (!scene || !session.previousLocationId || !underground(session.previousLocationId) || !inDarkness(session) ||
      scene.darkStumbleDice || Math.random() >= undergroundBalance.stumbleChance) return session;
  return { ...session, scenes: { ...session.scenes, [id]: { ...scene, darkStumbleDice: [],
    log: [...sceneHistory(scene), stumbleWarning] } } };
}

/** Gets the owned rooms for a location pencil, including a home's exterior. */
function ownedSafehouse(session: NeighborhoodWatchState, id: LocationId): LocationId | undefined {
  if (underground(id)) return undefined;
  const interior = interiorId(id);
  if (session.world?.locations[interior]?.safehouse === 'open') return interior;
  return session.world?.locations[id]?.safehouse === 'open' ? id : undefined;
}

/** Reads the editable paragraph separately from live safehouse information. */
function defaultSafehouseDescription(scene: NeighborhoodWatchScene): string {
  return encounterDescription(scene).replace(/ The entrance (could use repairs|has been secured)\./, '');
}

function sceneText(scene: NeighborhoodWatchScene, preferences: ModulePreferences, name: string,
  session: NeighborhoodWatchState): ModuleRequest {
  if (inDarkness(session)) return darkBrief(scene.locationId, session.time);
  const objective = escortBrief(session);
  const endEscort = escortItem(session);
  const encounter = interactionPrompt(scene, session)?.actionableItem;
  const occupant = currentOccupant(session);
  const person = occupantItem(session, Boolean(storeAtPlayer(session)));
  const lock = !session.world?.locations[scene.locationId]?.safehouse && searchOutstanding(scene)
    ? searchRestriction(session, scene) : undefined;
  const place = session.world?.locations[scene.locationId];
  const condition = place?.condition;
  const storeDescription = scene.locationType !== 'Store' ? undefined
    : condition === 'active' ? (occupant ? 'Stocked shelves line the aisles.'
      : 'Stocked shelves line the aisles. The counter is unattended.')
      : condition === 'ruined' ? 'Fire has gutted the store. Charred shelving lies across the floor.'
        : 'The store is abandoned. A display has collapsed beside the checkout.';
  return { type: 'showText', target: 'locationDescription', format: 'plain', display: 'replace',
    text: [sceneDescription(scene, preferences, name, session.time, place?.safehouse === 'open'
      ? session.safehouseDescriptions?.[streetId(scene.locationId)] ?? defaultSafehouseDescription(scene)
      : storeDescription),
      place?.safehouse === 'open' ? 'Established safehouse. ' + safehouseCount(session)
        : place?.safehouse === 'claimed' ? 'Safehouse construction is underway.' : undefined,
      place?.safehouse === 'open'
        ? (place.repaired ? 'The entrance has been secured.' : 'The entrance could use repairs.') : undefined,
      isHardwareStore(session) && condition !== 'ruined' ? 'This hardware store carries tools and building supplies.' : undefined,
      ...visibleHazards(scene, session),
      session.world?.locations[scene.locationId]?.survivors?.length
        ? 'Sheltering: ' + session.world.locations[scene.locationId]?.survivors?.join(', ') : undefined,
      scene.locationType !== 'Store' && condition ? 'Status: ' + condition : undefined, objective,
      occupant ? occupant.person.name + ', the ' + occupant.profile.role +
        (occupant.profile.role === 'shopkeeper' ? ', waits behind the counter.' : ', is here.') : undefined,
      offersPowerRecovery(session) ? powerRecoveryDescription : undefined,
      lock,
      encounter?.phrase].filter(Boolean).join('\n\n'),
    actionableItems: [locationEdit(scene.locationId), ...(person ? [person] : []), ...(encounter ? [encounter] : []), ...(endEscort ? [endEscort] : []), ...visibleGear(scene).map(({ id, gearId }) => ({
      id, phrase: gearTable[gearId].name,
      actions: gearTable[gearId].isPortable ? ['examine', 'pick-up',
        ...(!inMelee(scene) && gearTable[gearId].capacity ? ['pick-up-and-equip'] as const : []),
      ] as const : ['examine'] as const,
    } as const))] };
}

function sceneRequests(scene: NeighborhoodWatchScene, session: NeighborhoodWatchState): readonly ModuleRequest[] {
  return [
    sceneText(scene, defaultUnits, locationName(session, scene.locationId), session),
    ...(!canSearch(session, scene) ? [] :
      [{ type: 'offerAction' as const, actionId: 'search-scene', label: 'Search', dashboardIcon: '⌕' }]),
    ...(scene.dodgeResolved ? [] : [{ type: 'requestRoll' as const, actionId: 'dodge-car',
      label: 'Dodge', diceExpression: '1d10', mode: 'required' as const }]),
  ];
}

/** Checks whether any loot remains eligible for a first search. */
function searchOutstanding(scene: NeighborhoodWatchScene): boolean {
  return !scene.searched && !scene.supplySearch;
}

/** Explains why the current location cannot be searched. */
function searchRestriction(session: NeighborhoodWatchState, scene: NeighborhoodWatchScene): string | undefined {
  const place = session.world?.locations[scene.locationId];
  const profile = occupantProfile(scene.locationType);
  if (place?.condition !== 'active' || !profile) return undefined;
  if (place.danger) return 'The location is still under threat. You cannot search it safely.';
  if (!place.occupant?.searchAllowed && !place.safehouse) {
    return profile.role === 'shopkeeper' ? 'The shopkeeper asks, “Are you planning to buy something?”'
      : profile.role === 'resident' ? 'The resident says, “I don’t trust you to look through my home.”'
        : 'The ' + profile.role + ' says, “The supplies are for emergencies. Please leave them alone.”';
  }
  return undefined;
}

/** Uses the same access rule for both the Dashboard and dispatched Search actions. */
function canSearch(session: NeighborhoodWatchState, scene: NeighborhoodWatchScene): boolean {
  return !buildingExterior(session) && !session.world?.locations[scene.locationId]?.safehouse &&
    !inDarkness(session) && scene.locationId !== startingSafehouse(session) && searchOutstanding(scene) &&
    !searchRestriction(session, scene) &&
    (scene.locationType === 'Store' || session.world?.locations[scene.locationId]?.condition !== 'ruined');
}

/** Explains why Search was refused without changing the scene or drawing loot. */
function blockedSearch(session: NeighborhoodWatchState, scene: NeighborhoodWatchScene): readonly ModuleRequest[] {
  const message = inDarkness(session) ? 'You need a light to search here.'
    : buildingExterior(session) ? 'Enter the building to look inside.'
    : session.world?.locations[scene.locationId]?.safehouse ? 'Search is unavailable at your safehouse.'
    : searchOutstanding(scene) ? searchRestriction(session, scene) : undefined;
  return message ? [...locationRequests(session, false),
    { type: 'showToast', toast: { kind: 'warning', message } }] : [];
}

/** Lists currently open cardinal exits and identifies a usable arrival route. */
function escapeRoutes(session: NeighborhoodWatchState) {
  if (isInterior(session.currentLocationId)) {
    const exit = { direction: 'Outside', target: streetId(session.currentLocationId) };
    return { open: [exit], arrival: exit };
  }
  const open = worldExits(session).filter(({ target }) => {
    const obstruction = session.exits?.[connectionKey(session.currentLocationId, target)];
    return !obstruction || obstruction.cleared;
  });
  return { open, arrival: open.find(({ target }) => target === session.previousLocationId) };
}

/** Offers a non-mutating escape menu alongside the player's attack action. */
function combatControls(session: NeighborhoodWatchState, scene?: NeighborhoodWatchScene,
  continuation = false): readonly ModuleRequest[] {
  const forced = mustFleePhobia(session, scene);
  const offered = meleeControls(session, scene, continuation);
  const controls = offered.filter((control) =>
    !forced || control.type !== 'offerAction' || !['melee:start', 'melee:attack'].includes(control.actionId));
  if (openingAnnouncement(scene) && forced) return [fleeAction(session, true)];
  if (openingAnnouncement(scene)) return [
    { type: 'offerAction', actionId: 'melee:start', label: 'Roll Initiative', startsRoll: true,
      placement: 'encounter', actionSymbol: 'combat' },
    fleeAction(session, true),
    { type: 'offerAction', actionId: 'melee:opening-stealth', label: 'Stealth', startsRoll: true,
      placement: 'encounter' },
  ];
  if (scene?.hiddenFromEncounter || isProtectedChild(scene)) return [];
  if (scene?.melee?.phase !== 'turn' || scene.melee.acting !== 'player') {
    const loot = scene ? encounterLoot(scene) : [];
    return [...controls,
      ...(offersCombat(offered) ? [fleeAction(session, true)] : []),
      ...(loot.length ? [{ type: 'offerAction' as const, actionId: 'loot-encounter', label: 'Loot',
        placement: 'encounter' as const, actionSymbol: 'loot' as const,
        choices: loot.flatMap(({ id, gearId, quantity }) => [
          { actionId: 'loot:' + id, label: gearTable[gearId].name + (quantity && quantity > 1 ? ' ×' + quantity : '') },
          ...(gearTable[gearId].capacity ? [{ actionId: 'loot-equip:' + id,
            label: 'Pick Up and Equip ' + gearTable[gearId].name }] : []),
        ]) }] : []),
    ];
  }
  return [...controls, {
    type: 'offerAction', actionId: 'melee:equip', label: 'Equip Weapon',
    description: 'Equipped: ' + equippedWeapon(session).name,
    choices: weaponEquipChoices(session),
  }, {
    type: 'offerAction', actionId: 'melee:inventory', label: 'Inventory',
    opens: 'inventory',
  }, fleeAction(session)];
}

/** Tests whether a matching Major Phobia currently requires the player to escape. */
function mustFleePhobia(session: NeighborhoodWatchState, scene?: NeighborhoodWatchScene): boolean {
  return !isDefeated(scene) && !scene?.hiddenFromEncounter && !scene?.surrendered &&
    phobiaAgainst(session, scene?.melee?.fighters.enemy ?? sceneAdversary(scene?.encounter)) === 'Major' &&
    escapeRoutes(session).open.length > 0;
}

/** Checks whether the module offered a fight before initiative. */
function offersCombat(controls: readonly ModuleRequest[]): boolean {
  return controls.some((action) => action.type === 'offerAction' && action.actionId === 'melee:start');
}

/** Offers the same escape routes before and during combat. */
function fleeAction(session: NeighborhoodWatchState, encounter = false): ModuleRequest {
  const { open, arrival } = escapeRoutes(session);
  return {
    type: 'offerAction', actionId: 'melee:flee', label: 'Flee', actionSymbol: 'flee',
    ...(encounter ? { placement: 'encounter' as const } : {}),
    description: arrival ? 'Return the way you came.'
      : open.length ? 'Open exits: ' + open.map(({ direction }) => direction).join(', ') + '.'
        : 'Escape is blocked. There are no usable exits.',
    choices: arrival ? [{ actionId: 'melee:flee:return', label: arrival.direction }]
      : open.length ? [
        ...open.map(({ direction, target }) => ({ actionId: 'melee:flee:' + target, label: direction })),
        { actionId: 'melee:flee:random', label: 'Random Direction' },
      ] : [],
  };
}

const legacyFleeTn = 9;
const fleeRollId = 'melee:flee:roll';
const openingStealthRollId = 'melee:opening-stealth:roll';

/** Starts initiative after logging the failed attempt to avoid the encounter. */
function failedOpening(session: NeighborhoodWatchState, scene: NeighborhoodWatchScene,
  message: string): readonly ModuleRequest[] {
  const updatedScene = { ...scene, fleeAttempt: undefined, openingStealth: undefined,
    log: [...sceneHistory(scene), message] };
  const step = meleeStep(session, updatedScene, 'melee:start');
  if (!step) return [];
  return [{ type: 'replaceModuleState', moduleState: step.session },
    ...[message, ...step.lines].map((line) => logText(line)),
    ...combatControls(step.session, step.session.scenes?.[scene.locationId])];
}

/** Requests or continues the opening Stealth check with its persisted target. */
function openingStealthRoll(tn: number, continuation = false): ModuleRequest {
  return { type: 'requestRoll', actionId: openingStealthRollId, mode: 'required', continuation,
    diceExpression: '1d10', label: 'Stealth (TN ' + tn + ')' };
}

/** Resolves Stealth against the adversary's Notice for this visit only. */
function openingStealth(session: NeighborhoodWatchState, scene: NeighborhoodWatchScene,
  face?: number): readonly ModuleRequest[] {
  if (!openingAnnouncement(scene)) return [];
  const enemy = scene.melee?.fighters.enemy ?? sceneAdversary(scene.encounter);
  if (!enemy) return [];
  const saved = scene.openingStealth;
  const tn = saved?.tn ?? 5 + (enemy.skills.notice ?? 0);
  const dice = face === undefined ? [] : [...(saved?.dice ?? []), face];
  if (face !== undefined && !saved) return [];
  const fields = characterFields(session.character.fields);
  const check = { ability: { kind: 'skill', id: 'stealth' }, tn } as const;
  const result = face === undefined ? null : resolveCheck(dice, fields, check);
  if (result && result.total < tn) return failedOpening(session, scene, 'You fail to hide. Roll initiative.');
  const message = 'You slip out of sight and can explore without interference this visit.';
  const updatedScene = result ? { ...scene, openingStealth: undefined, hiddenFromEncounter: true,
    log: [...sceneHistory(scene), message] } : { ...scene, openingStealth: { tn, dice } };
  const updated = { ...session, scenes: { ...session.scenes, [scene.locationId]: updatedScene } };
  return [{ type: 'replaceModuleState', moduleState: updated }, ...(result
    ? [logText(message), ...locationRequests(updated, false)] : [openingStealthRoll(tn, face !== undefined)])];
}

/** Formats the target for a new or restored flee prompt. */
function fleeRollLabel(tn: number): string {
  return 'Flee (TN ' + tn + ')';
}

/** Requests the next die for a saved escape check. */
function fleeRoll(tn: number, continuation = false): ModuleRequest {
  return { type: 'requestRoll', actionId: fleeRollId, mode: 'required', continuation,
    diceExpression: '1d10', label: fleeRollLabel(tn) };
}

/** Locks in the escape route before requesting the first die. */
function flee(session: NeighborhoodWatchState, scene: NeighborhoodWatchScene,
  actionId: string): readonly ModuleRequest[] {
  const fight = scene.melee;
  const opening = Boolean(openingAnnouncement(scene)) ||
    (!scene.hiddenFromEncounter && offersCombat(meleeControls(session, scene)));
  if (!opening && (fight?.phase !== 'turn' || fight.acting !== 'player')) {
    throw new Error('You can only flee when you can act.');
  }
  const { open, arrival } = escapeRoutes(session);
  const exit = arrival
    ? actionId === 'melee:flee:return' ? arrival : undefined
    : actionId === 'melee:flee:random' && open.length ? open[Math.floor(Math.random() * open.length)]
      : open.find(({ target }) => actionId === 'melee:flee:' + target);
  if (!exit) throw new Error('That escape route is no longer available.');
  const enemy = fight?.fighters.enemy ?? sceneAdversary(scene.encounter);
  if (!enemy) return [];
  const tn = 5 + enemy.dexterity + (enemy.skills.chase ?? 0);
  const updated = { ...session, scenes: { ...session.scenes, [scene.locationId]: {
    ...scene, fleeAttempt: { target: exit.target, tn, dice: [] },
  } } };
  return [{ type: 'replaceModuleState', moduleState: updated }, fleeRoll(tn)];
}

/** Resolves one die of the persisted flee check and spends the turn on failure. */
function resolveFlee(session: NeighborhoodWatchState, scene: NeighborhoodWatchScene,
  face: number): readonly ModuleRequest[] {
  const fight = scene.melee;
  const attempt = scene.fleeAttempt;
  const opening = Boolean(openingAnnouncement(scene)) ||
    (!scene.hiddenFromEncounter && offersCombat(meleeControls(session, scene)));
  if (!attempt || (!opening && (fight?.phase !== 'turn' || fight.acting !== 'player'))) return [];
  const dice = [...attempt.dice, face];
  const fields = characterFields(session.character.fields);
  const dodge = fields.skills.find((skill) => typeof skill !== 'string' && skill.id === 'dodge');
  const tn = attempt.tn ?? legacyFleeTn;
  const check: Check = { ability: { kind: 'save', id: 'avoid' }, tn };
  const result = resolveCheck(dice, fields, check,
    (typeof dodge === 'object' ? dodge.rating : 0) + traitCheckBonus(session, check));
  if (!result) {
    return [{ type: 'replaceModuleState', moduleState: { ...session, scenes: {
      ...session.scenes, [scene.locationId]: { ...scene, fleeAttempt: { ...attempt, tn, dice } },
    } } }, fleeRoll(tn, true)];
  }
  const exit = escapeRoutes(session).open.find(({ target }) => target === attempt.target);
  if (result.total < tn || !exit) {
    if (opening) return failedOpening(session, scene, 'You fail to escape. Roll initiative.');
    if (!fight) return [];
    const message = 'You fail to escape and lose your turn.';
    const step = advanceTurn(fight, [message]);
    const failed = { ...scene, fleeAttempt: undefined, melee: step.fight,
      log: [...sceneHistory(scene), ...step.lines] };
    const updated = { ...session, scenes: { ...session.scenes, [scene.locationId]: failed } };
    return [{ type: 'replaceModuleState', moduleState: updated },
      ...step.lines.map((line) => logText(line)),
      ...combatControls(updated, failed)];
  }
  const escaped: NeighborhoodWatchScene = {
    ...scene, fleeAttempt: undefined,
    melee: fight ? { ...fight, phase: 'finished', dice: [], escaped: true } : undefined,
    log: [...sceneHistory(scene), 'You flee ' + exit.direction.toLowerCase() +
      (opening ? ' before combat.' : ' from combat.')],
  };
  const updated = { ...session, scenes: { ...session.scenes, [scene.locationId]: escaped } };
  return isInterior(scene.locationId) ? buildingTransition(updated, false) : travelTo(updated, exit.target);
}

/** Surfaces a newly delivered call or transmission once. */
function communicationNotices(before: NeighborhoodWatchState, after: NeighborhoodWatchState): readonly ModuleRequest[] {
  return journal(after).filter(({ id, communication }) => communication && !before.world?.missions[id])
    .map(({ communication }) => gameplayNotice(communication!.sender + ': ' + communication!.message, 'info', communication!.channel));
}

/** Offers services and safehouse actions for the current discovered location. */
function worldControls(session: NeighborhoodWatchState): readonly ModuleRequest[] {
  const place = session.world?.locations[session.currentLocationId];
  const scene = session.scenes?.[session.currentLocationId];
  if (!place || buildingExterior(session) || place.danger || (scene?.encounter && !scene.melee)) return [];
  const canRestAwayFromSafehouse = scene?.indoors && place.condition === 'abandoned' &&
    !place.safehouse && session.inventory.some(({ itemId }) => findGear(itemId)?.sleepingGear);
  const worldIcons: Readonly<Record<string, string>> = { rest: '🛏', claim: '🏠', abandon: '🚪', treat: '⚕', restore: '⚡' };
  const offer = (id: string, label: string): Extract<ModuleRequest, { type: 'offerAction' }> =>
    ({ type: 'offerAction', actionId: 'world:' + id, label, dashboardIcon: worldIcons[id] });
  if (place.safehouse === 'open') return [offer('abandon', 'Abandon Safehouse'), offer('rest', 'Rest'),
    { type: 'offerAction', actionId: 'stash', label: 'Stash', dashboardIcon: '📦', choices: [
      ...session.inventory.map((stack, index) => ({ actionId: 'world:store:' + index,
        label: 'Store ' + (findGear(stack.itemId)?.name ?? stack.itemId) + ' ×' + stack.quantity })),
      ...(place.stash ?? []).map((stack, index) => ({ actionId: 'world:take:' + index,
        label: 'Take ' + (findGear(stack.itemId)?.name ?? stack.itemId) + ' ×' + stack.quantity })),
    ] }];
  if (place.safehouse === 'claimed') return [{ type: 'offerAction',
    actionId: 'mission:complete:claim:' + session.currentLocationId, label: 'Finish Construction', dashboardIcon: '🏠' }];
  const restAction = canRestAwayFromSafehouse ? [offer('rest', 'Rest')] : [];
  if (canClaimBuilding(place)) {
    return [offer('claim', 'Claim building'), ...restAction];
  }
  if (place.condition !== 'active') return restAction;
  return place.type === 'Hospital' ? [offer('treat', 'Get treatment')]
    : offersPowerRecovery(session) ? [{ ...offer('restore', 'Replenish Power Pool'),
        description: 'Replenish your personal Power Pool' }]
      : storeAtPlayer(session) ? [{ type: 'offerAction', actionId: openStoreAction, label: 'Buy',
        description: 'Buy Supplies', dashboardIcon: 'cart' }] : [];
}

/** Identifies a revealed building viewed from its street block. */
function buildingExterior(session: NeighborhoodWatchState): boolean {
  const id = session.currentLocationId;
  return !isInterior(id) && !underground(id) && Boolean(session.discoveredLocations[id]) &&
    isBuilding(session.world?.locations[id]);
}

/** Presents the building facade and its shared entry action. */
function exteriorBrief(session: NeighborhoodWatchState): ModuleRequest {
  const id = session.currentLocationId;
  const place = session.world!.locations[id]!;
  const name = locationName(session, id);
  const time = session.time ?? startTime();
  const active = place.condition === 'active';
  const custom = ownedSafehouse(session, id) ? session.safehouseDescriptions?.[streetId(id)] : undefined;
  return { type: 'showText', target: 'locationDescription', format: 'plain', display: 'replace',
    text: ['Current Location: ' + name + ' Rename location', clockText(time),
      'Temperature: ' + time.weather.fahrenheit + ' °F',
      'Weather: ' + time.weather.label, 'Status: ' + (active ? 'Active' : 'Abandoned'),
      custom ? '\n' + custom : active ? 'The building appears occupied.' : 'The building appears abandoned.'].join('\n'),
    actionableItems: [{ id: 'building:' + id, phrase: name, actions: ['enter-building'] }, locationEdit(id)] };
}

/** Moves between a building and its block without counting it as block travel. */
function buildingTransition(session: NeighborhoodWatchState, entering: boolean): readonly ModuleRequest[] {
  const next = entering ? enterBuilding(session) : isInterior(session.currentLocationId)
    ? { ...session, currentLocationId: streetId(session.currentLocationId) } : undefined;
  if (!next) return [];
  const origin = session.currentLocationId;
  const archived = { ...next, arrivalLog: undefined,
    ...(session.arrivalLog?.length ? { earlierVisits: { ...next.earlierVisits,
      [origin]: [...(next.earlierVisits?.[origin] ?? []), session.arrivalLog],
    } } : {}) };
  const supplied = entering ? withdrawSafehouseSupplies(archived) : archived;
  const message = 'You receive 1 Food and 1 Water from the safehouse stock.';
  return [{ type: 'replaceModuleState', moduleState: supplied === archived ? archived : {
    ...supplied, arrivalLog: [...(supplied.arrivalLog ?? []), message],
  } }, { type: 'enterRoom', roomId: next.currentLocationId },
  ...(supplied === archived ? [] : [eventResult(message, true)])];
}

/** Builds the current location heading and module-defined travel actions. */
function locationRequests(session: NeighborhoodWatchState, restoreLog = true): readonly ModuleRequest[] {
  const location = session.currentLocationId;
  const exits = worldExits(session);
  const scene = session.scenes?.[location];
  if (inMelee(scene)) return [
    ...(scene ? [sceneText(scene, defaultUnits, locationName(session, location), session)] : []),
    ...(restoreLog ? showSceneLog(scene, session.earlierVisits?.[location], session.arrivalLog) : []),
    ...combatControls(session, scene),
  ];
  if (scene?.darkStumbleDice) return [
    darkBrief(location, session.time), ...showSceneLog(scene, session.earlierVisits?.[location], session.arrivalLog),
    { type: 'requestRoll', actionId: stumbleAction, mode: 'required',
      diceExpression: '1d10', label: 'Avoid' },
  ];
  const exterior = buildingExterior(session);
  const dark = inDarkness(session);
  if (!exterior && !dark && scene && (openingAnnouncement(scene) || interactionPrompt(scene))) return [
    sceneText(scene, defaultUnits, locationName(session, location), session),
    ...(restoreLog ? showSceneLog(scene, session.earlierVisits?.[location], session.arrivalLog) : []),
    ...(interactionPrompt(scene) ? [] : combatControls(session, scene)),
  ];
  return [
    ...(dark ? [darkBrief(location, session.time)] : exterior ? [exteriorBrief(session)] : scene ? sceneRequests(scene, session) : [locationHeading(session, location)]),
    ...(underground(location) && hasCarriedLight(session) ? [{ type: 'offerAction' as const, actionId: 'underground:light',
      label: session.flashlightOn ? 'Turn Off Light' : 'Turn On Light', dashboardIcon: '🔦' }] : []),
    ...(exterior ? [{ type: 'offerAction' as const, actionId: 'building:enter',
      label: 'Enter Building', dashboardIcon: 'door-open' }] : []),
    ...(isInterior(location) ? [{ type: 'offerAction' as const, actionId: 'building:exit',
      label: 'Exit Building', dashboardIcon: 'door-closed' }] : []),
    ...(!dark ? worldControls(session) : []),
    ...(!dark && availableClue(session, 'scene') ? [{ type: 'offerAction' as const,
      actionId: clueAction, label: 'Investigate Evidence', dashboardIcon: '⌕' }] : []),
    ...(!dark && canFileReport(session) ? [{ type: 'offerAction' as const, actionId: reportAction,
      label: 'Explore Tunnels', dashboardIcon: '⌕' }] : []),
    ...(scene && activeTraumas(session.character.fields).length ? [{ type: 'offerAction' as const,
      actionId: 'world:trauma', label: 'Treat Trauma', dashboardIcon: '⚕' }] : []),
    ...(scene || session.discoveredLocations[location] ? [{ type: 'offerAction' as const, actionId: 'world:wait',
      label: 'Wait', dashboardIcon: '⌛' }] : []),
    ...(restoreLog ? showSceneLog(exterior ? undefined : scene, session.earlierVisits?.[location], session.arrivalLog) : []),
    ...alleyControls(session, scene?.alleyEvent),
    ...roadControls(session, scene),
    ...(!dark && !exterior ? combatControls(session, scene) : []),
    ...(scene && !scene.dodgeResolved ? [] : exits.map(({ direction, target }) => {
      const obstruction = session.exits?.[connectionKey(location, target)];
      const blocked = obstruction && !obstruction.cleared;
      const label = blocked ? `${direction} — ${obstruction.reason}` : `${direction} to ${target[0]}:${target[1]}`;
      const canReopen = blocked && obstruction.reason === 'Service gate latched' &&
        obstruction.eventOrigin !== undefined && obstruction.eventOrigin !== location;
      const serviceDoor = scene?.alleyEvent?.id === 'motion-light' && scene.alleyEvent.target === target;
      return { type: 'offerAction' as const, actionId: `travel:${target}`,
        label: direction, direction: direction === 'Up' || direction === 'Down' ? direction : direction[0] as 'N' | 'E' | 'S' | 'W',
        dashboardIcon: { North: '↑', South: '↓', East: '→', West: '←', Up: '↑', Down: '↓' }[direction],
        ...(!blocked && serviceDoor ? { description: 'Service door' } : {}),
        ...(blocked ? { directionUnavailable: !canReopen, icon: obstruction.kind === 'locked-door' ? 'lock' as const : 'barrier' as const,
          description: canReopen ? 'Reopen gate (' + direction + ')' : label } : {}) };
    })),
  ];
}

type RoadCheckId = keyof typeof roadChecks;

const roadRollLabels = { dash: 'Avoid', wade: 'Wade', push: 'Push Through', sinkhole: 'Avoid', notice: 'Listen' };

/** Requests an exploding check for a Road event using the shared dice UI. */
function roadRoll(id: RoadCheckId, continuation = false): ModuleRequest {
  const label = roadRollLabels[id];
  return { type: 'requestRoll', actionId: `road:${id}`, mode: 'required', continuation,
    diceExpression: '1d10', label };
}

/** Lists the choices available in the current Road scene. */
function roadControls(session: NeighborhoodWatchState, scene?: NeighborhoodWatchScene): readonly ModuleRequest[] {
  if (!scene) return [];
  const offer = (id: string, label: string): ModuleRequest =>
    ({ type: 'offerAction', actionId: `road:${id}`, label, dashboardIcon: eventIcons[id] });
  const event = scene.roadEvent;
  const vehicle = scene.vehicle ? [offer('examine-vehicle', 'Examine vehicle')] : [];
  if (!event || event.resolved || event.choice) return vehicle;
  switch (event.id) {
    case 'electrical-disturbance':
      return [offer('detour', 'Take another route'), offer('dash', 'Dash past the cable')];
    case 'plumbing-problems':
      return [offer('detour', 'Take a detour'), offer('wade', 'Wade Through')];
    case 'vehicle-breakdown': return [...vehicle, offer('continue', 'Continue')];
    case 'road-fire':
      return [offer('detour', 'Take another route'), offer('push', 'Push through flames'),
        ...(session.inventory.some(({ itemId }) => ['extinguisher', 'fire-extinguisher'].includes(itemId))
          ? [offer('extinguish', 'Use fire extinguisher')] : [])];
    case 'sinkhole': return [roadRoll('sinkhole')];
    case 'distant-blast': return [offer('notice', 'Identify the direction')];
    default: return vehicle;
  }
}

/** Prepares a Road result once, including shared weather and connected exit changes. */
function prepareRoad(session: NeighborhoodWatchState, scene: NeighborhoodWatchScene): NeighborhoodWatchState {
  const event = scene.roadEvent;
  if (!event) return session;
  const id = scene.locationId;
  const blockers = {
    'electrical-disturbance': 'Sparking cable', 'blocked-by-debris': 'Rubble',
    'road-fire': 'Roadside fire', sinkhole: 'Sinkhole',
  } as const;
  const reason = Object.hasOwn(blockers, event.id) ? blockers[event.id as keyof typeof blockers] : undefined;
  const target = reason ? exitsFor(id).find(({ target }) => {
    const key = connectionKey(id, target);
    const edge = session.exits?.[key];
    return target !== session.previousLocationId && (!edge || edge.cleared) && preservesConnectivity(session.exits ?? {}, key);
  })?.target : undefined;
  const time = event.id === 'weather-change' && session.time ? changeWeather(session.time) : session.time;
  const icyCar = event.id === 'car-passes' && time?.weather.label === 'Clear and icy';
  const affected = event.id === 'weather-change' ? [`The weather changes to ${time?.weather.label ?? 'clear skies'}.`]
    : event.id === 'car-passes' ? [icyCar ? carWarning : 'A car drives by and continues down the road.']
    : reason && !target ? [...sceneHistory(scene), 'The usual routes remain open.'] : sceneHistory(scene);
  const updated = { ...scene, log: affected, roadEvent: { ...event, target,
    resolved: event.resolved || ['blocked-by-debris', 'weather-change', 'car-passes'].includes(event.id) ||
      (Boolean(reason) && !target && event.id !== 'sinkhole'),
  }, ...(event.id === 'vehicle-breakdown' ? { vehicle: brokenVehicle.id } : {}),
  ...(icyCar ? { dodgeResolved: false,
    visibleGear: [{ id: `${id}:snow-shovel`, gearId: 'snow-shovel' as const }],
    hiddenLoot: 'A sealed emergency kit is buried beside the road.',
    hiddenThreat: 'Something shifts beneath the debris.',
  } : {}) };
  const exits = reason && target ? { ...session.exits, [connectionKey(id, target)]: {
    kind: 'roadblock' as const, reason, cleared: false, eventOrigin: id,
    ...(event.id === 'road-fire' ? { requiredTool: 'extinguisher' as const } : {}),
  } } : session.exits;
  return { ...session, time, exits, scenes: { ...session.scenes, [id]: updated } };
}

/** Seeds a cleared outdoor surface block when three repeat visits have accrued. */
function seedRevisit(session: NeighborhoodWatchState): NeighborhoodWatchState {
  const id = session.currentLocationId;
  const scene = session.scenes?.[id];
  const place = session.world?.locations[id];
  if ((session.surfaceRevisits ?? 0) < 3 || !scene || !locationIds.some((block) => block === id) ||
      !locationIds.some((block) => block === session.previousLocationId) ||
      scene.indoors || buildingExterior(session) || place?.safehouse || place?.danger ||
      inMelee(scene) || !scene.dodgeResolved || scene.fleeAttempt || scene.openingStealth ||
      (scene.encounter && !isDefeated(scene) && !['left', 'custody', 'rescued'].includes(scene.interaction ?? '')) ||
      (scene.roadEvent && !scene.roadEvent.resolved) || (scene.alleyEvent && !scene.alleyEvent.resolved)) return session;

  const next = { ...session, surfaceRevisits: 0 };
  const rolled = generateScene(id, scene.locationType, Math.random, session.story?.stage);
  if (!rolled.encounter && (!rolled.roadEvent || rolled.roadEvent.id === 'no-event') &&
      (!rolled.alleyEvent || rolled.alleyEvent.id === 'no-event')) return next;
  const fresh = { ...scene, encounter: rolled.encounter, encounterNotice: rolled.encounterNotice,
    melee: undefined, interaction: undefined, surrendered: undefined, hiddenFromEncounter: undefined,
    roadEvent: rolled.roadEvent, alleyEvent: rolled.alleyEvent,
    dodgeDice: undefined, dodgeOutcome: undefined,
    spawnSequence: (scene.spawnSequence ?? 0) + 1, log: rolled.log };

  const prepared = rolled.roadEvent ? prepareRoad(next, fresh)
    : rolled.alleyEvent ? prepareAlley(next, fresh)
      : { ...next, scenes: { ...next.scenes, [id]: fresh } };
  const result = prepared.scenes![id]!;
  const oldGear = visibleGear(scene);
  const gear = [...oldGear, ...visibleGear(result).filter(({ id: itemId }) =>
    !oldGear.some((item) => item.id === itemId))];
  return { ...prepared, scenes: { ...prepared.scenes, [id]: { ...result, visibleGear: gear,
    log: [...sceneHistory(scene), ...sceneHistory(result)],
  } } };
}

/** Presents a resolved location check in the Scene Prompt without persisting a notification. */
function eventResult(message: string, success: boolean): ModuleRequest {
  return { type: 'showToast', toast: { kind: success ? 'success' : 'error',
    presentation: 'scene-result', message } };
}

/** Saves a Road outcome and optionally crosses its cleared obstruction. */
function finishRoad(session: NeighborhoodWatchState, scene: NeighborhoodWatchScene,
  message: string, destination?: LocationId): readonly ModuleRequest[] {
  const updated = { ...session, scenes: { ...session.scenes, [scene.locationId]: {
    ...scene, log: [...sceneHistory(scene), message],
  } } };
  if (destination) return travelTo(updated, destination);
  return [{ type: 'replaceModuleState', moduleState: updated },
    ...locationRequests(updated, false), logText(message)];
}

/** Resolves a Road choice or the next die of its persisted check. */
function handleRoad(session: NeighborhoodWatchState, actionId: string, face?: number): readonly ModuleRequest[] {
  const scene = session.scenes?.[session.currentLocationId];
  if (!scene) return [];
  const event = scene.roadEvent;
  const choice = actionId.slice('road:'.length);
  const choices = roadControls(session, scene);
  const key = event?.target ? connectionKey(scene.locationId, event.target) : undefined;
  const edge = key ? session.exits?.[key] : undefined;
  const cleared = key && edge ? { ...session, exits: { ...session.exits, [key]: { ...edge, cleared: true } } }
    : session;
  const resolved = event ? { ...event, resolved: true, choice: undefined, dice: undefined } : undefined;
  if (face === undefined) {
    if (!choices.some((control) => control.type === 'offerAction' && control.actionId === actionId)) return [];
    if (choice === 'examine-vehicle') return finishRoad(session, { ...scene, roadEvent: resolved },
      scene.vehicle === workingVehicle.id ? workingVehicle.examination : brokenVehicle.examination);
    if (!event) return [];
    if (choice === 'continue') return finishRoad(session, { ...scene, roadEvent: resolved }, 'You leave the vehicle alone.');
    if (choice === 'detour') return finishRoad(session, { ...scene, roadEvent: resolved }, 'You decide to take another route.');
    if (choice === 'extinguish' && !session.inventory.some(({ itemId }) =>
      ['extinguisher', 'fire-extinguisher'].includes(itemId))) return [];
    if (choice === 'extinguish') return finishRoad(cleared, { ...scene, roadEvent: resolved }, 'You put out the roadside fire.');
    if (!Object.hasOwn(roadChecks, choice)) return [];
  } else if (!event || event.resolved || !Object.hasOwn(roadChecks, choice) ||
      (event.choice !== choice && !choices.some((control) =>
        control.type === 'requestRoll' && control.actionId === actionId))) return [];
  if (!event) return [];
  const id = choice as RoadCheckId;
  const fields = characterFields(session.character.fields);
  const dice = face === undefined ? [] : [...(event.dice ?? []), face];
  const result = face === undefined ? null : resolveCheck(dice, fields, roadChecks[id],
    traitCheckBonus(session, roadChecks[id], id === 'wade' ? 'dirty-water' : undefined));
  if (!result) return [{ type: 'replaceModuleState', moduleState: { ...session, scenes: {
    ...session.scenes, [scene.locationId]: { ...scene, roadEvent: { ...event, choice, dice } },
  } } }, roadRoll(id, face !== undefined)];
  const success = result.success;
  const outcomes = {
    dash: ['You dash past the cable.', 'The cable shocks you. Take a 1-point wound and lose 1 Health.'],
    wade: ['You wade through without getting sick.', 'You wade through and become diseased.'],
    push: ['You get through the flames.', 'The flames drive you back. Lose 1 Health.'],
    sinkhole: ['You leap clear of the collapsing pavement.', 'The collapsing pavement injures you. Take a 1-point wound and lose 1 Health.'],
    notice: ['The sound came from the north.', 'You cannot tell where the sound came from.'],
  } as const;
  const crossed = success && (id === 'dash' || id === 'push');
  let next = success ? crossed ? cleared : session : { ...session, character: {
    ...session.character, fields: { ...fields,
      ...(id === 'dash' || id === 'push' || id === 'sinkhole'
        ? { health: Math.max(0, fields.health - 1) } : {}),

    },
  } };
  const trauma = { dash: 'shock', push: 'burn', sinkhole: 'bruise', wade: 'infection', notice: undefined } as const;
  const kind = trauma[id];
  if (!success && kind) next = addTrauma(next, kind, 'Road · ' + id);
  const message = outcomes[id][success ? 0 : 1];
  return [...finishRoad(next, { ...scene, roadEvent: resolved }, message, crossed ? event.target : undefined),
    eventResult(message, success)];
}

type AlleyCheckId = keyof typeof alleyChecks;

/** Offers a named Alley choice through ordinary module actions. */
const eventIcons: Readonly<Record<string, string>> = {
  'examine-vehicle': '🔍', detour: '↪', dash: '🏃', wade: '🌊', continue: '→', push: '🔥',
  extinguish: '🧯', notice: '🧭', lockpick: '🔑', 'turn-back': '↩', listen: '👂',
  examine: '🔍', 'walk-away': '🚶',
};

function alleyChoice(id: string, label: string): ModuleRequest {
  return { type: 'offerAction', actionId: `alley:${id}`, label, dashboardIcon: eventIcons[id] };
}

const alleyRollLabels = { avoid: 'Avoid', wade: 'Wade', notice: 'Notice', lockpick: 'Lockpick',
  push: 'Push Through', sanity: 'Sanity Save' };

/** Requests one die for an Alley check, including an exploding continuation. */
function alleyRoll(id: AlleyCheckId, continuation = false): ModuleRequest {
  const label = alleyRollLabels[id];
  return { type: 'requestRoll', actionId: `alley:${id}`, mode: 'required', continuation,
    diceExpression: '1d10', label };
}

/** Lists the active event choices without replacing normal exploration. */
function alleyControls(session: NeighborhoodWatchState, event?: AlleyEvent): readonly ModuleRequest[] {
  if (!event) return [];
  const blocked = event.target && session.exits?.[connectionKey(session.currentLocationId, event.target)];
  if (event.id === 'gate-slams-shut') {
    return blocked && !blocked.cleared ? [alleyChoice('lockpick', 'Lockpick gate')] : [];
  }
  if (event.id === 'dumpster-fire') {
    if (!blocked || blocked.cleared) return [];
    return [
      ...(!event.resolved ? [alleyChoice('push', 'Push through smoke')] : []),
      ...(session.inventory.some(({ itemId }) => itemId === 'extinguisher')
        ? [alleyChoice('extinguish', 'Use extinguisher')] : []),
    ];
  }
  if (event.resolved || event.choice) return [];
  switch (event.id) {
    case 'falling-fire-escape': return [alleyRoll('avoid')];
    case 'fresh-trail': return [alleyRoll('notice')];
    case 'wrong-shadow': return [alleyRoll('sanity')];
    case 'flooded-drain': return [alleyChoice('turn-back', 'Turn Back'), alleyChoice('wade', 'Wade Through')];
    case 'something-in-the-drain': return [
      alleyChoice('listen', 'Listen'), alleyChoice('examine', 'Examine'), alleyChoice('walk-away', 'Walk Away'),
    ];
    default: return [];
  }
}

/** Sets the event's shared edge only where the neighborhood stays connected. */
function prepareAlley(session: NeighborhoodWatchState, scene: NeighborhoodWatchScene): NeighborhoodWatchState {
  const event = scene.alleyEvent;
  const id = scene.locationId;
  if (!event) return session;
  const gate = event.id === 'gate-slams-shut';
  const fire = event.id === 'dumpster-fire';
  const door = event.id === 'motion-light';
  const target = gate || fire || door ? exitsFor(id).find(({ target }) => {
    const key = connectionKey(id, target);
    const existing = session.exits?.[key];
    return (door || target !== session.previousLocationId) && (!existing || existing.cleared) && (door || preservesConnectivity(session.exits ?? {}, key));
  })?.target : undefined;
  const edge = (gate || fire) && target ? {
    [connectionKey(id, target)]: {
      kind: gate ? 'locked-door' as const : 'roadblock' as const,
      reason: gate ? 'Service gate latched' : 'Dumpster fire', cleared: false, eventOrigin: id,
      requiredTool: gate ? 'lockpick' as const : 'extinguisher' as const,
    },
  } : undefined;
  const log = [...sceneHistory(scene)];
  if ((gate || fire || door) && !target) log.push('The usual routes remain open.');
  const alerted = event.id === 'giveaway-noise' && scene.encounter;
  if (alerted) {
    log.push('The encounter notices the noise.');
  }
  return { ...session, ...(edge ? { exits: { ...session.exits, ...edge } } : {}),
    scenes: { ...session.scenes, [id]: { ...scene, log,
      ...(alerted ? { encounter: { ...alerted, alerted: true } } : {}), alleyEvent: {
      ...event, target, resolved: event.resolved || door || event.id === 'giveaway-noise' ||
        ((gate || fire) && !target),
    } } } };
}

/** Saves Alley outcomes alongside any character or exit changes, then restores exploration. */
function finishAlley(
  session: NeighborhoodWatchState, scene: NeighborhoodWatchScene, event: AlleyEvent, message: string,
): readonly ModuleRequest[] {
  const updated = { ...session, scenes: { ...session.scenes, [scene.locationId]: {
    ...scene, alleyEvent: event, log: [...sceneHistory(scene), message],
  } } };
  return [{ type: 'replaceModuleState', moduleState: updated },
    ...locationRequests(updated, false), logText(message)];
}

/** Handles a currently offered Alley action or the next die for its check. */
function handleAlley(
  session: NeighborhoodWatchState, actionId: string, face?: number,
): readonly ModuleRequest[] {
  const scene = session.scenes?.[session.currentLocationId];
  const event = scene?.alleyEvent;
  if (!scene || !event) return [];
  const choice = actionId.slice('alley:'.length);
  const controls = alleyControls(session, event);
  const edgeKey = event.target ? connectionKey(scene.locationId, event.target) : undefined;
  const edge = edgeKey ? session.exits?.[edgeKey] : undefined;
  const cleared = edge && edgeKey ? { ...session,
    exits: { ...session.exits, [edgeKey]: { ...edge, cleared: true } } } : session;
  const resolved = { ...event, resolved: true, choice: undefined, dice: undefined };
  if (face === undefined) {
    if (!controls.some((control) => control.type === 'offerAction' && control.actionId === actionId)) return [];
    if (choice === 'extinguish' && !session.inventory.some(({ itemId }) => itemId === 'extinguisher')) return [];
    if (choice === 'extinguish') return finishAlley(cleared, scene, resolved, 'You put out the dumpster fire.');
    if (choice === 'turn-back') return finishAlley(session, scene, resolved, 'You turn back from the flooded grate.');
    if (choice === 'walk-away') return finishAlley(session, scene, resolved, 'You walk away from the grate.');
    if (choice === 'listen' || choice === 'examine') {
      return finishAlley(session, { ...scene, encounter: {
        kind: 'monster', id: 'drain-voice', statBlockId: 'drain-voice',
      } }, resolved, 'A pale figure rises beneath the grate, meets your gaze, then retreats into the drain.');
    }
    if (!Object.hasOwn(alleyChecks, choice)) return [];
    return [{ type: 'replaceModuleState', moduleState: { ...session, scenes: {
      ...session.scenes, [scene.locationId]: { ...scene, alleyEvent: { ...event, choice } },
    } } }, alleyRoll(choice as AlleyCheckId)];
  }

  if (event.resolved || !Object.hasOwn(alleyChecks, choice) ||
      (event.choice !== choice && !controls.some((control) =>
        control.type === 'requestRoll' && control.actionId === actionId))) return [];
  const checkId = choice as AlleyCheckId;
  const fields = characterFields(session.character.fields);
  const dice = [...(event.dice ?? []), face];
  const context = checkId === 'wade' ? 'dirty-water' : checkId === 'sanity' && event.id === 'wrong-shadow'
    ? 'supernatural' : undefined;
  const traitBonus = traitCheckBonus(session, alleyChecks[checkId], context);
  const result = resolveCheck(dice, fields, alleyChecks[checkId], traitBonus);
  if (!result) return [{ type: 'replaceModuleState', moduleState: { ...session, scenes: {
    ...session.scenes, [scene.locationId]: { ...scene, alleyEvent: { ...event, choice, dice } },
  } } }, alleyRoll(checkId, true)];

  const success = result.success;
  const saveFields = (nextFields: typeof fields): NeighborhoodWatchState => ({
    ...session, character: { ...session.character, fields: nextFields },
  });
  const wounded = (kind: TraumaKind, source: string, bodyPart?: string) =>
    addTrauma(saveFields({ ...fields, health: Math.max(0, fields.health - 1) }), kind, source, bodyPart);
  /** Saves the Alley check outcome and presents the same message to the player. */
  const finishCheck = (updated: NeighborhoodWatchState, outcome: AlleyEvent, message: string) =>
    [...finishAlley(updated, scene, outcome, message), eventResult(message, success)];
  switch (checkId) {
    case 'avoid': return finishCheck(success ? session : wounded('concussion', 'Falling Fire Escape', 'head'), resolved,
      success ? 'You dodge the falling ladder.' : 'The ladder hits you. Take a 1-point wound and lose 1 Health.');
    case 'wade': return finishCheck(success ? session : addTrauma(session, 'infection', 'Flooded Drain'), resolved, success ? 'You wade through without getting sick.' : 'You wade through and become diseased.');
    case 'notice': return finishCheck(session, resolved,
      success ? 'You spot a clue: a brass key tag marked “Laundry 3” beside the last print.' : 'You find nothing further.');
    case 'lockpick': return finishCheck(success ? cleared : session,
      success ? resolved : { ...resolved, resolved: false },
      success ? 'You pick the lock and reopen the service gate.' : 'The service gate stays shut.');
    case 'push': {
      if (!success || !event.target) return finishCheck(wounded('burn', 'Dumpster Fire'), resolved,
        'The fire drives you back. Take a 1-point wound and lose 1 Health.');
      const message = 'You get past the smoke. The route is usable.';
      const [saved] = finishAlley(cleared, scene, resolved, message);
      if (saved.type !== 'replaceModuleState') return [];
      const updated = saved.moduleState as NeighborhoodWatchState;
      return [...travelTo(updated, event.target), eventResult(message, success)];
    }
    case 'sanity': {
      const updated = success ? session : saveFields({ ...fields, sanity: Math.max(0, fields.sanity - 1) });
      const witnessed = context === 'supernatural' && traitBonus
        ? { ...updated, seenWorseDay: session.time?.day ?? 1 } : updated;
      return finishCheck(witnessed, resolved, success ? 'You steady yourself as the shadow fades.'
        : 'The wrong shadow rattles you. You lose 1 Sanity.');
    }
  }
}

/** Displays the header for a location without authored scene content. */
function locationHeading(session: NeighborhoodWatchState, id: LocationId): ModuleRequest {
  const endEscort = escortItem(session);
  return { type: 'showText', target: 'locationDescription', format: 'plain', display: 'replace',
    text: [session.discoveredLocations[id] ? 'Current Location: ' + locationName(session, id) +
      ' Rename location' : undefined, clockText(session.time), escortBrief(session)].filter(Boolean).join('\n\n'),
    actionableItems: [...(session.discoveredLocations[id] ? [locationEdit(id)] : []),
      ...(endEscort ? [endEscort] : [])] };
}

export const obstructionTable = percentileValues('exit-obstruction', [[10, 'obstructed', true], [90, 'open', false]]);

/** Generates a sparse door obstruction only when the full map remains connected. */
function generateObstruction(session: NeighborhoodWatchState, key: string): TravelObstruction | undefined {
  const existingCount = Object.values(session.exits ?? {}).filter((exit) => exit && !exit.cleared).length;
  const limit = Math.floor(locationIds.length / 10);
  if (existingCount >= limit || !obstructionTable.roll(Math.random)) return undefined;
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
const moduleDefinition = {
  registerNames: registerHumanNames,
  achievements: { scope: 'neighborhood-watch', title: 'Milestones', unlockTitle: 'Milestone Unlocked',
    unlockStyle: 'banner', entries: [{
    id: 'explore-ten-blocks', name: 'Explorer',
    description: 'Explore ten different blocks beyond your starting location.', target: 10,
    shortDescription: "You've explored ten location blocks! Your neighborhood is safer already.",
    artwork: { src: tenBlocksArtwork, alt: 'Ten gold route markers along a neighborhood street grid' },
    celebration: { text: "You've explored ten location blocks! Your neighborhood is safer already." },
  }, {
    id: 'help-the-neighborhood', name: 'Help the Neighborhood',
    description: 'Complete three jobs for safehouse residents.', target: 3,
    celebration: { text: 'You completed three jobs for safehouse residents.' },
  }, ...revisedMilestones] },
  introduction: {
    title: 'INTRODUCTION',
    mode: 'scroll',
    blocks: [
      { kind: 'text', text: 'You live in the neighborhood, just like everyone else. One morning, ' +
        'something happened. Nobody knows what.' },
      { kind: 'text', text: 'Every road out ends at a wall nobody can get through. Phone calls and ' +
        'radio signals can’t reach anyone outside. Deliveries of food, water, and fuel have stopped.' },
      { kind: 'text', text: 'Riots broke out. First responders answered the calls. Then people ' +
        'started disappearing. Now there are rumors about things moving in the shadows.' },
      { kind: 'text', text: 'You’re on your own.' },
    ],
  },
  roomIds: allLocationIds,
  pendingRollOwner(state) {
    if (state.pendingRoll?.actionId !== 'melee:roll') return;
    const session = state.moduleState as NeighborhoodWatchState | undefined;
    const fight = session?.scenes?.[session.currentLocationId]?.melee;
    if (fight && (fight.phase === 'absorb' ? fight.acting === 'player' : fight.acting === 'enemy')) {
      return 'adversary';
    }
  },
  gameViews,
  missions: (state) => {
    const session = state.moduleState as NeighborhoodWatchState | undefined;
    return session ? [...journal(session), ...storyJournal(session)] : [];
  },
  gameLog: (state) => readGameLog(state.moduleState as NeighborhoodWatchState | undefined),
  setupStatus(state) {
    const session = state.moduleState as NeighborhoodWatchState | undefined;
    if (!session?.isCharacterCreated) return 'Character creation is incomplete.';
    return state.currentRoomId === null ? 'Starting location has not been confirmed.' : null;
  },
  formControls(formId, values, state) {
    const session = state.moduleState as NeighborhoodWatchState | undefined;
    const hasName = Boolean(values.name?.trim());
    if (formId === 'create-character' && session && !session.isCharacterCreated) {
      const points = session.character.fields.unspentPoints;
      return {
        message: points < 0 ? unspentPointsMessage(points) : undefined,
        auxiliary: { id: randomizeCharacterAction, label: 'Randomize Character' },
        primary: {
          id: points > 0 ? 'create-anyway' : 'create-character', label: 'Create Character',
          disabled: points < 0, icon: 'gold-exclamation',
          ...(points > 0 ? { confirmation: {
            message: 'You still have ' + points + ' customization points. Create anyway?',
            accept: 'Create Anyway', cancel: 'Keep Editing',
          } } : {}),
        },
      };
    }
    if (formId === 'rename-character' && session?.isCharacterCreated) {
      return { primary: { id: 'save-name', label: 'Save name', disabled: !hasName } };
    }
    return {};
  },

  scenePrompt(state) {
    const session = state.moduleState as NeighborhoodWatchState | undefined;
    if (!session || session.gameOver) return undefined;
    const scene = session.scenes?.[session.currentLocationId];
    const pendingAction = state.pendingRoll?.actionId;
    if (pendingAction === stumbleAction) return { title: stumbleWarning, narratesRoll: true };
    if (inDarkness(session) && !inMelee(scene)) return undefined;
    const eventText = scene && pendingAction === 'dodge-car' && !scene.dodgeResolved ? carWarning
      : pendingAction?.startsWith('road:') && scene?.roadEvent && !scene.roadEvent.resolved
        ? roadEventNarration(scene.roadEvent.id)
        : pendingAction?.startsWith('alley:') && scene?.alleyEvent && !scene.alleyEvent.resolved
          ? alleyEventNarration(scene.alleyEvent.id) : undefined;
    if (eventText) return { title: eventText, narratesRoll: true };
    if (buildingExterior(session) && !inMelee(scene)) return undefined;
    const opening = openingAnnouncement(scene);
    const prompt = (!state.pendingRoll ? interactionPrompt(scene, session) : undefined) ??
      (opening ? { title: opening, placement: 'encounter' as const } : meleeScenePrompt(scene));
    return prompt && !pendingAction && mustFleePhobia(session, scene) &&
      (opening || (scene?.melee?.phase === 'turn' && scene.melee.acting === 'player'))
      ? { ...prompt, detail: 'Your phobia forces you to flee while an exit is open.' } : prompt;
  },

  gameOver(state) {
    const session = state.moduleState as NeighborhoodWatchState | undefined;
    if (!session?.gameOver) return undefined;
    return { message: session.gameOver.reason, recoveryAction: respawnAction,
      unavailable: respawnDestination(session) ? undefined : noRespawnMessage };
  },

  handleRequest(request: Parameters<NonNullable<GameModule['handleRequest']>>[0],
    catalog: readonly CreationTrait[] = []): readonly ModuleRequest[] {
    const combatSession = 'state' in request ? request.state.moduleState as NeighborhoodWatchState | undefined
      : undefined;
    const activeScene = combatSession?.scenes?.[combatSession.currentLocationId];
    if (combatSession && 'state' in request && request.state.currentRoomId === combatSession.currentLocationId) {
      if (request.type === 'actionSelected' && request.actionId === 'underground:light') {
        if (!hasCarriedLight(combatSession) || request.state.pendingRoll || inMelee(activeScene)) {
          throw new Error('You need a carried light source and a moment to use it.');
        }
        const updated = toggleCarriedLight(combatSession);
        return [{ type: 'replaceModuleState', moduleState: updated }, ...locationRequests(updated)];
      }
      if (request.type === 'rollCompleted' && request.actionId === stumbleAction && activeScene?.darkStumbleDice) {
        const dice = [...activeScene.darkStumbleDice, request.faces[0]];
        const fields = characterFields(combatSession.character.fields);
        const check = resolveCheck(dice, fields, stumbleCheck, traitCheckBonus(combatSession, stumbleCheck));
        if (!check) return [{ type: 'replaceModuleState', moduleState: { ...combatSession,
          scenes: { ...combatSession.scenes, [activeScene.locationId]: { ...activeScene, darkStumbleDice: dice } } } },
          { type: 'requestRoll', actionId: stumbleAction, mode: 'required', continuation: true,
            diceExpression: '1d10', label: 'Avoid' }];
        const message = check.success ? 'You catch yourself before you fall.' : 'You fall and lose 1 Health.';
        const saved = { ...combatSession, scenes: { ...combatSession.scenes, [activeScene.locationId]: {
          ...activeScene, darkStumbleDice: undefined, log: [...sceneHistory(activeScene), message],
        } } };
        const updated = check.success ? saved : addTrauma({ ...saved, character: { ...saved.character,
          fields: { ...fields, health: Math.max(0, fields.health - 1) },
        } }, 'bruise', 'Dark tunnel fall');
        return [{ type: 'replaceModuleState', moduleState: updated }, ...locationRequests(updated), eventResult(message, check.success)];
      }
    }
    if (combatSession && inDarkness(combatSession) &&
        ((request.type === 'performAction' && request.actionType !== 'edit') ||
          (request.type === 'actionSelected' && !inMelee(activeScene) &&
            (request.actionId === 'melee:start' || request.actionId.startsWith('loot:'))))) {
      throw new Error('You need a light to interact with this scene.');
    }
    if (request.type === 'actionSelected' && combatSession &&
        (request.actionId === clueAction || request.actionId === reportAction)) {
      if (request.state.currentRoomId !== combatSession.currentLocationId || request.state.pendingRoll ||
          !locationRequests(combatSession, false).some((entry) =>
            entry.type === 'offerAction' && entry.actionId === request.actionId)) return [];
      if (request.actionId === clueAction) {
        const found = recoverClue(combatSession, 'scene');
        return found ? storyResult(found.session, found.message, clueNotification(found)) : [];
      }
      const reported = fileReport(combatSession);
      return reported !== combatSession
        ? storyResult(reported, 'You explore the tunnels and gain ' + storyBalance.reportXp + ' XP.') : [];
    }
    const buildingAction = request.type === 'actionSelected' ? request.actionId
      : request.type === 'performAction' && request.actionType === 'enter-building' &&
        request.itemId === 'building:' + combatSession?.currentLocationId ? 'building:enter' : undefined;
    if ((request.type === 'actionSelected' || request.type === 'performAction') &&
        (buildingAction === 'building:enter' || buildingAction === 'building:exit')) {
      if (!combatSession || request.state.currentRoomId !== combatSession.currentLocationId ||
          request.state.pendingRoll || inMelee(activeScene) ||
          (buildingAction === 'building:enter' && !buildingExterior(combatSession)) ||
          (buildingAction === 'building:exit' &&
            (openingAnnouncement(activeScene) || interactionPrompt(activeScene)))) return [];
      return buildingTransition(combatSession, buildingAction === 'building:enter');
    }
    if (request.type === 'performAction' &&
        (request.actionType === 'buy-supplies' || request.itemId.startsWith('occupant:'))) {
      const occupant = combatSession && currentOccupant(combatSession);
      const canShop = combatSession && Boolean(storeAtPlayer(combatSession));
      const offered = combatSession && occupantItem(combatSession, Boolean(canShop));
      if (!combatSession || buildingExterior(combatSession) || !occupant || request.state.pendingRoll ||
          request.state.currentRoomId !== combatSession.currentLocationId ||
          inMelee(activeScene) || openingAnnouncement(activeScene) || interactionPrompt(activeScene) ||
          offered?.id !== request.itemId || !offered.actions.includes(request.actionType)) {
        throw new Error('That occupant action is unavailable.');
      }
      if (request.actionType === 'ask-about-crisis') {
        if (traumaRestricts(combatSession.character.fields, 'talk')) {
          return [eventResult('You can’t talk. Seek medical attention at a hospital.', false)];
        }
        const found = recoverClue(combatSession, 'npc');
        return found ? storyResult(found.session, occupant.person.name + ' shares a clue. ' + found.message,
          clueNotification(found, occupant.person.name + ' shares a clue.')) : [];
      }
      if (request.actionType === 'authorize-search') {
        const world = combatSession.world!;
        const id = combatSession.currentLocationId;
        const place = world.locations[id]!;
        const message = occupant.person.name + ' gives you permission to search ' + occupant.profile.area + '.';
        const updated = logSurvival({ ...combatSession, world: { ...world, locations: {
          ...world.locations, [id]: { ...place, occupant: { ...occupant.person, searchAllowed: true } },
        } } }, [message]);
        return [{ type: 'replaceModuleState', moduleState: updated }, ...locationRequests(updated), eventResult(message, true)];
      }
      if (request.actionType === 'buy-supplies') {
        return [{ type: 'requestForm', form: shopPrompt(combatSession) }];
      }
      if (traumaRestricts(combatSession.character.fields, 'talk')) {
        return [eventResult('You can’t talk. Seek medical attention at a hospital.', false)];
      }
      const atSafehouse = Boolean(combatSession.world?.locations[combatSession.currentLocationId]?.safehouse);
      const tasks = atSafehouse ? residentMissions(combatSession) : [];
      const mission = atSafehouse ? undefined
        : journal(combatSession).find(({ id }) => id === 'access:' + streetId(combatSession.currentLocationId) || id === 'access:' + combatSession.currentLocationId);
      const { person, profile } = occupant;
      const message = atSafehouse ? (tasks.length
        ? person.name + ' asks you for help taking care of the safehouse and the people inside.'
        : person.name + ' says the safehouse is all set for now.')
        : person.searchAllowed ? 'You have permission to search ' + profile.area + '.'
        : (profile.role === 'shopkeeper' ? 'Are you planning to buy something? '
          : profile.role === 'resident' ? 'I don’t know you well enough to let you look around. ' : '') +
          'Bring me a battery for the emergency radio and you can search ' + profile.area + '.';
      return [{ type: 'requestForm', form: { id: person.id, title: person.name, promptIcon: 'speech',
        presentation: 'prompt', submitLabel: '', fields: [
          ...(profile.role === 'caretaker' && offersPowerRecovery(combatSession)
            ? [{ kind: 'display' as const, id: 'power-recovery', label: '', value: powerRecoveryDescription }] : []),
          ...(message ? [{ kind: 'display' as const, id: 'request', label: '', value: message }] : []),
          ...tasks.flatMap((task) => [
            { kind: 'display' as const, id: task.id, label: task.title, value: task.description },
            ...(task.actions ?? []).map((action) => ({ id: action.id, label: action.label,
              kind: 'choice' as const, description: '', preview: '',
              action })),
          ]),
          ...(mission?.actions ?? []).map((action) => ({ id: action.id, label: action.label,
            kind: 'choice' as const, description: '', preview: '', action })),
        ] } }];
    }
    if (request.type === 'performAction' && request.itemId.startsWith('adversary:')) {
      if (combatSession && buildingExterior(combatSession) && !inMelee(activeScene)) return [];
      const offered = combatSession && activeScene && request.state.currentRoomId === activeScene.locationId
        ? adversaryInteraction(combatSession, activeScene, request.state.pendingRoll !== null)?.item : undefined;
      if (!combatSession || !activeScene || offered?.id !== request.itemId ||
          !offered.actions.includes(request.actionType)) throw new Error('That encounter action is no longer available.');
      if (request.actionType === 'examine') {
        const target = sceneAdversary(activeScene.encounter);
        if (!target) return [];
        return [{ type: 'requestForm', form: { id: 'examine:' + offered.id, title: target.name,
          presentation: 'prompt', submitLabel: '', fields: [
            { id: 'description', label: '', kind: 'display', value: target.description },
          ], ...(target.image ? { image: { source: target.image, alt: target.name + ' portrait' } } : {}) } }];
      }
      if (request.actionType === 'flee') {
        const route = fleeAction(combatSession);
        if (route.type !== 'offerAction') return [];
        return [{ type: 'requestForm', form: { id: 'flee:' + offered.id, title: 'Flee',
          presentation: 'prompt', submitLabel: '', fields: [
            { id: 'routes', label: '', kind: 'display', value: route.description ?? '' },
            ...(route.choices ?? []).map(({ actionId, label }) => ({ id: actionId,
              kind: 'choice' as const, label, description: '', preview: '', action: { id: actionId, label } })),
          ] } }];
      }
      return moduleDefinition.handleRequest({ type: 'actionSelected', state: request.state,
        actionId: request.actionType === 'stealth' ? 'melee:opening-stealth' : 'melee:start' }, catalog);
    }
    if (combatSession && request.type === 'actionSelected' &&
        (request.actionId.startsWith(examineInventoryPrefix) || request.actionId.startsWith(discardInventoryPrefix))) {
      if (inMelee(activeScene) && request.actionId.startsWith(discardInventoryPrefix)) {
        throw new Error('Finish the fight before discarding equipment.');
      }
      return [{ type: 'requestForm', form: inventoryPrompt(combatSession, request.actionId) }];
    }
    if (combatSession && request.type === 'formSubmitted' && request.formId.startsWith(discardInventoryPrefix)) {
      if (inMelee(activeScene) || request.state.pendingRoll) {
        throw new Error('Finish the current action before discarding equipment.');
      }
      return [{ type: 'replaceModuleState',
        moduleState: discardInventory(combatSession, request.formId, request.values.quantity) }];
    }
    if (combatSession && !buildingExterior(combatSession) && activeScene && interactionPrompt(activeScene) && request.type === 'actionSelected' &&
        !request.state.pendingRoll) return [];
    if (request.type === 'actionSelected' && combatSession && !buildingExterior(combatSession) && openingAnnouncement(activeScene) &&
        !['melee:start', 'melee:opening-stealth'].includes(request.actionId) &&
        !request.actionId.startsWith('melee:flee:')) return [];
    if ((request.type === 'actionSelected' || request.type === 'rollCompleted') &&
        (request.actionId.startsWith('melee:') ||
          (request.type === 'actionSelected' && request.actionId.startsWith(weaponEquipPrefix) &&
            inMelee(activeScene)))) {
      const scene = activeScene;
      if (!combatSession || !scene || request.state.currentRoomId !== scene.locationId) return [];
      if (isProtectedChild(scene) || (request.type === 'actionSelected' &&
          buildingExterior(combatSession) && !inMelee(scene))) return [];
      if (request.type === 'actionSelected' &&
          ['melee:start', 'melee:attack', 'melee:opening-stealth'].includes(request.actionId) &&
          mustFleePhobia(combatSession, scene)) {
        const action = escapeRoutes(combatSession).arrival ? 'melee:flee:return' : 'melee:flee:random';
        return [...flee(combatSession, scene, action), eventResult('Your phobia forces you to flee.', false)];
      }
      if ((request.type === 'actionSelected' && request.actionId === 'melee:opening-stealth') ||
          (request.type === 'rollCompleted' && request.actionId === openingStealthRollId)) {
        return openingStealth(combatSession, scene,
          request.type === 'rollCompleted' ? request.faces[0] : undefined);
      }
      if (request.type === 'rollCompleted' && request.actionId === fleeRollId) {
        return resolveFlee(combatSession, scene, request.faces[0]);
      }
      if (request.type === 'actionSelected' && request.actionId.startsWith('melee:flee:')) {
        return flee(combatSession, scene, request.actionId);
      }
      const step = meleeStep(combatSession, scene, request.actionId,
        request.type === 'rollCompleted' ? request.faces[0] : undefined);
      if (!step) return [];
      const settled = settleOccupantControl(step.session);
      const current = settled.scenes?.[scene.locationId];
      return [{ type: 'replaceModuleState', moduleState: settled },
        ...step.lines.map((line) => logText(line)),
        ...(step.result ? [{ type: 'showToast' as const,
          toast: { kind: 'info' as const, presentation: 'scene-result' as const,
            message: step.result.title, detail: step.result.detail } }] : []),
        ...(step.highlight ? [logText(step.highlight)] : []),
        ...(step.feedback ? [{ type: 'showToast' as const,
          toast: { kind: 'warning' as const, message: step.feedback } }] : []),
        ...(inMelee(current) ? combatControls(settled, current, step.continuation)
          : locationRequests(settled, false)),
        ...(step.immunityMessage ? [{ type: 'showToast' as const,
          toast: { kind: 'error' as const, message: step.immunityMessage } }] : [])];
    }
    if (combatSession && request.type === 'actionSelected' && request.actionId.startsWith(weaponRenamePrefix)) {
      return [{ type: 'requestForm', form: weaponRenamePrompt(combatSession, request.actionId) }];
    }
    if (combatSession && request.type === 'formSubmitted' && request.formId.startsWith(weaponRenamePrefix)) {
      let updated = renameWeapon(combatSession, request.formId, request.values.name);
      if (activeScene?.melee && inMelee(activeScene) && updated.equippedWeaponStack !== combatSession.equippedWeaponStack) {
        const fight = activeScene.melee;
        const scene = { ...activeScene, melee: { ...fight, fighters: { ...fight.fighters,
          player: { ...fight.fighters.player, weapon: { ...fight.fighters.player.weapon,
            name: equippedWeapon(updated).name } },
        } } };
        updated = { ...updated, scenes: { ...updated.scenes, [scene.locationId]: scene } };
        return [{ type: 'replaceModuleState', moduleState: updated },
          ...(!request.state.pendingRoll ? combatControls(updated, scene) : [])];
      }
      return [{ type: 'replaceModuleState', moduleState: updated }];
    }
    if (request.type === 'actionSelected' || request.type === 'performAction') {
      const session = request.state.moduleState as NeighborhoodWatchState | undefined;
      if (session && inMelee(session.scenes?.[session.currentLocationId]) &&
          !(request.type === 'performAction' && request.actionType === 'edit')) {
        throw new Error('Finish the fight before exploring.');
      }
    }
    if (request.type === 'actionSelected' && request.actionId.startsWith(useInventoryPrefix)) {
      if (!combatSession || request.state.currentRoomId === null || combatSession.gameOver) {
        throw new Error('Enter a location before using supplies.');
      }
      const updated = useInventoryItem(combatSession, request.actionId);
      const entry = updated.scenes?.[updated.currentLocationId]?.log?.at(-1) ?? updated.arrivalLog?.at(-1);
      return [{ type: 'replaceModuleState', moduleState: updated },
        ...(updated.flashlightOn !== combatSession.flashlightOn ? locationRequests(updated) : entry ? [logText(entry)] : [])];
    }
    if (request.type === 'actionSelected' && request.actionId.startsWith(inventoryActionPrefix)) {
      const session = request.state.moduleState as NeighborhoodWatchState | undefined;
      if (!session) throw new Error('Open a character before changing inventory.');
      return [{ type: 'replaceModuleState', moduleState: changeInventory(session, request.actionId) }];
    }
    if (request.type === 'actionSelected' && request.actionId.startsWith(examineExtraGearPrefix)) {
      const session = request.state.moduleState as NeighborhoodWatchState | undefined;
      if (!session) throw new Error('Open a character before examining gear.');
      return [{ type: 'requestForm', form: examineExtraGear(session, request.actionId) }];
    }
    if (request.type === 'actionSelected' && (request.actionId.startsWith(ratingActionPrefix) ||
        request.actionId.startsWith(creationActionPrefix))) {
      const session = request.state.moduleState as NeighborhoodWatchState | undefined;
      if (!session) throw new Error('Open a character before changing ratings.');
      if (request.actionId === rerollNameAction) {
        if (session.isCharacterCreated) throw new Error('Character creation choices are locked.');
        const name = modernHumanName(new Set([(session.character.name ?? '').normalize('NFC').toLocaleLowerCase()]));
        const updated = { ...session, character: { ...session.character, name } };
        return [{ type: 'replaceModuleState', moduleState: updated }, characterForm(updated, false, catalog, true)];
      }
      try {
        const updated = request.actionId === randomizeCharacterAction
          ? randomizeCharacter(session, catalog)
          : request.actionId.startsWith(traitActionPrefix)
            ? changeTrait(session, request.actionId, catalog)
          : request.actionId.startsWith(starterKitActionPrefix) ? selectStarterKit(session, request.actionId)
            : request.actionId.startsWith(extraGearActionPrefix) ? selectExtraGear(session, request.actionId)
            : request.actionId.startsWith(creationActionPrefix)
              ? changeCreationOption(session, request.actionId) : changeRating(session, request.actionId);
        const progressed = updateStory(updated);
        return [{ type: 'replaceModuleState', moduleState: updated },
          ...(!updated.isCharacterCreated ? [characterForm(updated, false, catalog)]
            : !request.state.pendingRoll && progressed.story?.stage !== updated.story?.stage
              ? locationRequests(progressed, false) : [])];
      } catch (error) {
        const isRating = request.actionId.startsWith(ratingActionPrefix) ||
          request.actionId.startsWith(creationActionPrefix + 'pool:');
        const isCreationChoice = !session.isCharacterCreated &&
          (request.actionId.startsWith(traitActionPrefix) || request.actionId.startsWith(starterKitActionPrefix) ||
            request.actionId.startsWith(extraGearActionPrefix));
        if (!(isRating && error instanceof InsufficientCustomizationPoints) &&
            !(isCreationChoice && error instanceof RangeError)) throw error;
        return [...(session.isCharacterCreated ? [] : [characterForm(session, false, catalog)]),
          { type: 'showToast', toast: { kind: 'error', message: error.message } }];
      }
    }
    if ((request.type === 'actionSelected' || request.type === 'rollCompleted') &&
        request.actionId.startsWith('road:')) {
      const session = request.state.moduleState as NeighborhoodWatchState | undefined;
      if (!session || request.state.currentRoomId !== session.currentLocationId) return [];
      return handleRoad(session, request.actionId,
        request.type === 'rollCompleted' ? request.faces[0] : undefined);
    }
    if ((request.type === 'actionSelected' || request.type === 'rollCompleted') &&
        request.actionId.startsWith('alley:')) {
      const session = request.state.moduleState as NeighborhoodWatchState | undefined;
      if (!session || request.state.currentRoomId !== session.currentLocationId) return [];
      return handleAlley(session, request.actionId,
        request.type === 'rollCompleted' ? request.faces[0] : undefined);
    }
    if (request.type === 'performAction' && request.actionType === 'edit') {
      const session = request.state.moduleState as NeighborhoodWatchState;
      const id = allLocationIds.find((id) => id === request.itemId);
      if (!id || !session?.discoveredLocations[id]) throw new Error('Discover this location first.');
      const safehouse = ownedSafehouse(session, id);
      const scene = safehouse && session.scenes?.[safehouse];
      return [{ type: 'requestForm', form: {
        id: `rename-location:${id}`, presentation: 'prompt',
        title: safehouse ? 'Edit Safehouse' : 'Rename Location', submitLabel: 'Save',
        fields: [{ id: 'name', kind: 'text', label: 'Location name', value: locationName(session, id) },
          ...(safehouse ? [{ id: 'description', kind: 'text' as const, label: 'Description',
            multiline: true, optional: true, value: session.safehouseDescriptions?.[streetId(id)] ??
              (scene ? defaultSafehouseDescription(scene) : ''),
          }] : [])],
      } }];
    }
    if (request.type === 'formSubmitted' && request.formId.startsWith('rename-location:')) {
      const session = request.state.moduleState as NeighborhoodWatchState;
      const id = allLocationIds.find((id) => `rename-location:${id}` === request.formId);
      if (!id || !session?.discoveredLocations[id]) throw new Error('Discover this location first.');
      const name = request.values.name?.trim();
      if (!name || name.length > 100 || /[\r\n]/.test(name)) {
        throw new Error('Enter a location name of 1 to 100 characters on one line.');
      }
      const linked = isInterior(id) ? streetId(id) : interiorId(id);
      const locationNames = { ...session.locationNames, [id]: name,
        ...(session.discoveredLocations[linked] ? { [linked]: name } : {}) };
      const description = request.values.description?.trim().replace(/\r\n?/g, '\n');
      if (description !== undefined && !ownedSafehouse(session, id)) {
        throw new Error('You can only edit the description of an established safehouse you own.');
      }
      if ((description?.length ?? 0) > 2000) throw new Error('Keep the description within 2,000 characters.');
      const updated = { ...session, locationNames };
      if (description !== undefined) {
        const safehouseDescriptions = { ...session.safehouseDescriptions };
        if (description) safehouseDescriptions[streetId(id)] = description;
        else delete safehouseDescriptions[streetId(id)];
        return [{ type: 'replaceModuleState', moduleState: { ...updated, safehouseDescriptions } }];
      }
      return [{ type: 'replaceModuleState', moduleState: updated }];
    }
    if (request.type === 'performAction' &&
        ['help', 'rescue', 'arrest', 'restrain', 'leave'].includes(request.actionType)) {
      if (!combatSession || request.state.currentRoomId !== combatSession.currentLocationId ||
          request.state.pendingRoll || inMelee(activeScene)) {
        throw new Error('That encounter action is no longer available.');
      }
      const choice = chooseInteraction(combatSession, activeScene, request.itemId, request.actionType);
      const notice = { type: 'showToast' as const, toast: { kind: 'info' as const,
        presentation: 'scene-result' as const, message: choice.message } };
      if (choice.session === combatSession) return [notice];
      return [{ type: 'replaceModuleState', moduleState: choice.session },
        ...locationRequests(choice.session), notice];
    }
    if (request.type === 'performAction' ||
        (request.type === 'actionSelected' && /^(loot|loot-equip):/.test(request.actionId))) {
      const session = request.state.moduleState as NeighborhoodWatchState | undefined;
      const scene = session?.scenes?.[session.currentLocationId];
      const directEquip = request.type === 'performAction' ? request.actionType === 'pick-up-and-equip'
        : request.actionId.startsWith('loot-equip:');
      const action = request.type === 'performAction' ? request.actionType : 'pick-up';
      const item = scene && (request.type === 'performAction'
        ? visibleGear(scene).find(({ id }) => id === request.itemId)
        : encounterLoot(scene).find(({ id }) => (directEquip ? 'loot-equip:' : 'loot:') + id === request.actionId));
      if (!session || !scene || request.state.currentRoomId !== scene.locationId || !item ||
          buildingExterior(session) || !['examine', 'pick-up', 'pick-up-and-equip'].includes(action) ||
          session.inventory.some(({ instanceId }) => instanceId === item.id) ||
          session.equippedWeaponStack?.instanceId === item.id ||
          Object.values(session.capacityGear ?? {}).some(({ instanceId }) => instanceId === item.id)) {
        throw new Error('That item action is no longer available.');
      }
      const pickedUp = directEquip || action === 'pick-up';
      const definition = findGear(item.gearId);
      if (!definition || (pickedUp && !definition.isPortable)) {
        throw new Error('That item action is no longer available.');
      }
      const inventory = pickedUp ? [...session.inventory,
        { itemId: item.gearId, instanceId: item.id, quantity: item.quantity ?? 1 }] : session.inventory;
      let equipped = { ...session, inventory };
      if (directEquip) {
        if (!definition.capacity || inMelee(scene) || request.state.pendingRoll) {
          return [eventResult('You can’t equip that item right now.', false)];
        }
        const index = inventory.length - 1;
        try {
          equipped = changeInventory(equipped,
            inventoryActionPrefix + 'equip:' + index + ':' + stackReference(inventory[index]));
        } catch (error) {
          if (!(error instanceof RangeError)) throw error;
          return [{ type: 'showToast', toast: { kind: 'error',
            message: 'No room to equip ' + definition.name + '. ' + error.message } }];
        }
      } else if (pickedUp) {
        const { excess } = carryingCapacity({ inventory, capacityGear: session.capacityGear });
        if (excess) {
          const slots = excess === 1 ? ' slot' : ' slots';
          return [{ type: 'showToast', toast: { kind: 'error',
            message: 'No room for ' + definition.name + '. Free up ' + excess + slots + '.' } }];
        }
      }
      const bonus = definition.capacity;
      const message = directEquip && bonus ? 'You equip the ' + definition.name + '. It adds ' +
        bonus.bonus + (bonus.smallOnly ? ' small-item' : ' inventory') + ' slots.'
        : pickedUp ? `You pick up ${item.quantity && item.quantity > 1 ? item.quantity + ' × ' : 'the '}${definition.name}.`
          : definition.examination + (bonus ? ' Adds ' + bonus.bonus +
            (bonus.smallOnly ? ' small-item' : ' inventory') + ' slots when equipped.' : '');
      const updatedScene = { ...scene,
        visibleGear: visibleGear(scene).filter(({ id }) => !pickedUp || id !== item.id),
        log: [...sceneHistory(scene), message] };
      const updated = { ...equipped, scenes: { ...equipped.scenes, [scene.locationId]: updatedScene } };
      return [{ type: 'replaceModuleState', moduleState: updated },
        ...(request.state.pendingRoll
          ? pickedUp ? [sceneText(updatedScene, defaultUnits, locationName(updated, scene.locationId), updated)] : []
          : locationRequests(updated, false).filter((request) => pickedUp || request.type !== 'showText')),
        ...(scene.log ? [logText(message)] : showSceneLog(updatedScene))];
    }
    if (request.type === 'preferencesChanged') {
      const session = request.state?.moduleState as NeighborhoodWatchState | undefined;
      const locationId = request.state?.currentRoomId as LocationId | null | undefined;
      const scene = locationId ? session?.scenes?.[locationId] : undefined;
      const actionId = request.state.pendingRoll?.actionId;
      const [group, check] = actionId?.split(':') ?? [];
      const rollLabel = actionId === openingStealthRollId && scene?.openingStealth
        ? 'Stealth (TN ' + scene.openingStealth.tn + ')'
        : (actionId === 'reveal-location' || actionId === 'discover-location') ? 'Reveal Location'
        : actionId === 'dodge-car' ? 'Dodge' : actionId === 'search-scene' ? 'Search'
          : actionId === fleeRollId ? fleeRollLabel(scene?.fleeAttempt?.tn ?? legacyFleeTn)
            : group === 'road' && Object.hasOwn(roadRollLabels, check) ? roadRollLabels[check as RoadCheckId]
              : group === 'alley' && Object.hasOwn(alleyRollLabels, check) ? alleyRollLabels[check as AlleyCheckId]
                : actionId === 'melee:roll' && session && scene
                  ? meleeControls(session, scene).find((control) => control.type === 'requestRoll')?.label
                  : undefined;
      const prompt: ModuleRequest[] = rollLabel ? [{ type: 'showText', target: 'dicePrompt',
        format: 'plain', display: 'replace', text: rollLabel }] : [];
      if (session && buildingExterior(session) && !inMelee(scene) && !actionId) return [exteriorBrief(session)];
      return scene && session ? [sceneText(scene, request.preferences, locationName(session, scene.locationId), session),
        ...prompt,
        ...(scene.log ? [] : showSceneLog(scene))] : session && locationId && (session.discoveredLocations[locationId] || session.escort)
          ? [locationHeading(session, locationId), ...prompt] : prompt;
    }

    if (request.type === 'sessionStarted') {
      const moduleState = createInitialState();
      return [
        { type: 'replaceModuleState', moduleState },
        characterForm(moduleState, false, catalog),
      ];
    }

    if (request.type === 'sessionRestored') {
      const existing = request.state.moduleState as NeighborhoodWatchState | undefined;
      if (!existing) return [];
      const { ratingScale, strength, dexterity, reaction } = existing.character.fields;
      const migrated = ratingScale !== 2 || strength === undefined || dexterity === undefined ||
        reaction === undefined;
      const migratedSession = migrateSavedMelee(migrateEquippedWeapon(migrated ? { ...existing, character: {
        ...existing.character, fields: characterFields(existing.character.fields) } } : existing));
      const session = populateOccupants(settleOccupantControl(migratedSession));
      const pendingAction = request.state.pendingRoll?.actionId;
      const current = session.scenes?.[session.currentLocationId];
      const canceledRoll = pendingAction === equipmentRollId ||
        (pendingAction === 'search-scene' && current && !canSearch(session, current)) ||
        (pendingAction?.startsWith('melee:') && isProtectedChild(current)) ? pendingAction : undefined;
      return [
        ...(canceledRoll ? [{ type: 'cancelRoll' as const, actionId: canceledRoll }] : []),
        ...(session !== existing ? [{ type: 'replaceModuleState' as const, moduleState: session }] : []),
        ...(!session.isCharacterCreated ? [characterForm(session, false, catalog)]
          : request.state.currentRoomId === null ? startingPicker(session.selectedStartId)
          : (!request.state.pendingRoll || canceledRoll) && session.discoveredLocations[session.currentLocationId]
            ? locationRequests(session) : []),
      ];
    }

    if (request.type === 'rollCompleted' && request.actionId === 'random-start') {
      const session = request.state.moduleState as NeighborhoodWatchState | undefined;
      if (!session?.isCharacterCreated || request.state.currentRoomId !== null) return [];
      const [column, row] = request.faces.map((face) => mapLabels[face - 1]);
      if (!column || !row) throw new RangeError('Random Start needs a column and row from 1 to 10.');
      return selectStart(session, `${column}${row}`);
    }

    if (combatSession && 'state' in request && request.state.currentRoomId === combatSession.currentLocationId) {
      if (request.type === 'actionSelected' && request.actionId === openStoreAction) {
        return [{ type: 'requestForm', form: shopPrompt(combatSession) }];
      }
      if (request.type === 'actionSelected' &&
          (request.actionId === buyFoodAction || request.actionId === buyMaterialsAction ||
            request.actionId.startsWith(buySleepingPrefix))) {
        const food = request.actionId === buyFoodAction;
        const sleeping = request.actionId.slice(buySleepingPrefix.length);
        const item = isSleepingItem(sleeping) ? sleeping : food ? 'food' : 'building-materials';
        if (request.actionId.startsWith(buySleepingPrefix) && !isSleepingItem(sleeping)) return [];
        try {
          const updated = buyStoreItem(combatSession, item);
          return [{ type: 'replaceModuleState', moduleState: updated }, ...locationRequests(updated, false),
            { type: 'showToast', toast: { kind: 'success', message: 'You buy 1 ' + gearTable[item].name + '.' } }];
        } catch (error) {
          if (!(error instanceof Error)) throw error;
          return [...locationRequests(combatSession, false),
            { type: 'showToast', toast: { kind: 'error', message: error.message } }];
        }
      }
    }
    if (request.type === 'actionSelected' && combatSession &&
        (request.actionId.startsWith('mission:') || request.actionId.startsWith('world:'))) {
      const [verb, index] = request.actionId.slice('world:'.length).split(':');
      if (verb === 'trauma' || verb === 'treat-trauma') {
        if (!activeScene || request.state.pendingRoll || request.state.currentRoomId !== combatSession.currentLocationId) {
          throw new Error('Finish the current action before treating a trauma.');
        }
        const atHospital = activeScene.locationType === 'Hospital' &&
          (combatSession.world?.locations[combatSession.currentLocationId]?.condition !== 'ruined') &&
          !combatSession.world?.locations[combatSession.currentLocationId]?.danger;
        if (verb === 'trauma') {
          const fields = activeTraumas(combatSession.character.fields).flatMap((trauma) => {
            const { name } = traumaDefinition(trauma.kind);
            const allowed = atHospital || combatSession.inventory.some(({ itemId, quantity }) =>
              traumaSupplies(trauma).includes(itemId) && quantity > 0);
            return [{ kind: 'display' as const, id: 'detail:' + trauma.id, label: '', value: traumaMessage(trauma) },
              ...(allowed ? [{ kind: 'choice' as const, id: 'treat:' + trauma.id, label: 'Treat ' + name,
                description: '', preview: '', action: { id: 'world:treat-trauma:' + trauma.id, label: 'Treat ' + name },
              }] : [])];
          });
          return [{ type: 'requestForm', form: { id: 'treat-trauma', title: 'Treat Trauma',
            presentation: 'prompt', submitLabel: '', fields } }];
        }
        const id = Number(index);
        const trauma = activeTraumas(combatSession.character.fields).find((entry) => entry.id === id);
        if (!trauma) throw new Error('That trauma is no longer active.');
        const treated = treatTrauma(combatSession, id, atHospital);
        const message = traumaDefinition(trauma.kind).name + ' has been treated.';
        const updated = logSurvival(treated, [message]);
        return [{ type: 'replaceModuleState', moduleState: updated }, ...locationRequests(updated), eventResult(message, true)];
      }
      let next: NeighborhoodWatchState;
      const construction = request.actionId.startsWith('mission:complete:claim:');
      if (construction || ['claim', 'abandon', 'confirm-abandon'].includes(verb)) {
        if (request.state.pendingRoll || inMelee(activeScene) || request.state.currentRoomId !== combatSession.currentLocationId) {
          throw new Error('That safehouse action is currently unavailable.');
        }
      }
      if (verb === 'abandon') {
        if (!worldControls(combatSession).some((control) =>
          control.type === 'offerAction' && control.actionId === request.actionId)) {
          throw new Error('There is no established safehouse here.');
        }
        const id = combatSession.currentLocationId;
        return [{ type: 'requestForm', form: { id: 'abandon:' + id,
          title: 'Abandon ' + locationName(combatSession, id) + '?', presentation: 'prompt', submitLabel: '', fields: [
            { kind: 'display', id: 'consequences', label: '', value: 'This frees a safehouse slot. Occupants, supplies, and quest progress stay here. The stash is available again if you reestablish the safehouse. Spent materials will not be refunded.' },
            { kind: 'choice', id: 'confirm', label: 'Abandon Safehouse', description: '', preview: '',
              action: { id: 'world:confirm-abandon:' + id, label: 'Abandon Safehouse' } },
            { kind: 'choice', id: 'cancel', label: 'Cancel', description: '', preview: '',
              action: { id: 'world:cancel-abandon', label: 'Cancel' } },
          ] } }];
      }
      if (verb === 'cancel-abandon') return [];
      if (verb === 'confirm-abandon') {
        if (index !== combatSession.currentLocationId) throw new Error('That safehouse is no longer here.');
        next = abandonSafehouse(combatSession);
        const message = 'You abandon ' + locationName(combatSession, combatSession.currentLocationId) +
          '. ' + safehouseCount(next);
        next = logSurvival(next, [message]);
        return [{ type: 'replaceModuleState', moduleState: next }, ...locationRequests(next),
          { type: 'showToast', toast: { kind: 'info', presentation: 'scene-result', message } }];
      }
      if (request.actionId.startsWith('mission:')) {
        next = changeMission(combatSession, request.actionId);
        const questId = request.actionId.slice('mission:complete:'.length);
        if (request.actionId.startsWith('mission:complete:') && /^(food|water|repair):/.test(questId) &&
            combatSession.world?.locations[combatSession.currentLocationId]?.safehouse === 'open') {
          return [{ type: 'replaceModuleState', moduleState: next }, ...locationRequests(next), {
            type: 'updateAchievement', id: 'help-the-neighborhood', eventId: questId,
            change: { kind: 'increment', value: 1 },
          }];
        }
        if (construction) {
          const message = safehouseEstablished + ' ' + safehouseCount(next);
          next = logSurvival(next, [message]);
          return [{ type: 'replaceModuleState', moduleState: next }, ...locationRequests(next),
            { type: 'showToast', toast: { kind: 'success', presentation: 'scene-result', message } }];
        }
        const resident = currentOccupant(combatSession);
        if (resident && request.actionId.startsWith('mission:accept:') &&
            residentMissions(combatSession).some((mission) =>
              mission.actions?.some(({ id }) => id === request.actionId))) {
          const message = resident.person.name + ' says, “Thank you for taking this on. It means a lot to us.”';
          next = logSurvival(next, [message]);
          return [{ type: 'replaceModuleState', moduleState: next }, ...locationRequests(next),
            { type: 'showToast', toast: { kind: 'success', presentation: 'scene-result', message } }];
        }
      } else if (verb === 'claim') {
        if (!worldControls(combatSession).some((control) => control.type === 'offerAction' &&
            control.actionId === request.actionId)) throw new Error('This building cannot be claimed.');
        next = claimBuilding(combatSession);
        const quest = journal(next).find(({ id }) => id === 'claim:' + next.currentLocationId);
        const message = 'Construction started. ' + safehouseCount(next);
        next = logSurvival(next, [message]);
        return [{ type: 'replaceModuleState', moduleState: next }, ...locationRequests(next),
          { type: 'showToast', toast: { kind: 'info', presentation: 'scene-result', message, detail: quest?.description } }];
      } else if (verb === 'store' || verb === 'take') next = moveStash(combatSession, verb, Number(index));
      else {
        const controls = verb === 'wait' ? locationRequests(combatSession, false) : worldControls(combatSession);
        if (!controls.some((control) => control.type === 'offerAction' &&
            control.actionId === request.actionId)) throw new Error('That service is currently unavailable.');
        const fields = combatSession.character.fields;
        if (verb === 'restore') {
          const maximum = poolMaximum(fields, 'power');
          const restored = fields.power < maximum;
          const updated = restored ? { ...combatSession, character: { ...combatSession.character,
            fields: { ...fields, power: maximum } } } : combatSession;
          const message = restored ? 'Your Power Pool is replenished (' + maximum + '/' + maximum + ').'
            : 'Your Power Pool is already full (' + fields.power + '/' + maximum + ').';
          return [...(restored ? [{ type: 'replaceModuleState' as const, moduleState: updated }] : []),
            ...locationRequests(updated, false),
            { type: 'showToast', toast: { kind: 'info', presentation: 'scene-result', message } }];
        }
        if (verb === 'rest' || verb === 'wait') {
          const resting = verb === 'rest';
          const sleeping = resting &&
            combatSession.world?.locations[combatSession.currentLocationId]?.safehouse !== 'open';
          const advanced = advanceSurvival(combatSession, resting ? survivalBalance.restTicks : survivalBalance.waitTicks, resting);
          const advancedFields = advanced.session.character.fields;
          const healed = sleeping && advancedFields.health > 0
            ? Math.max(0, Math.min(2, poolMaximum(advancedFields, 'health') - advancedFields.health)) : 0;
          const entries = [sleeping ? (advancedFields.health > 0 ? 'You sleep and recover ' + healed + ' Health.'
            : 'Your sleep is interrupted.') : resting ? (advancedFields.health > 0 ? 'You rest in the safehouse.' : 'Your rest is interrupted.')
            : 'You wait for a while.', ...advanced.entries];
          const recovered = resting && advancedFields.health > 0 ? { ...advanced.session,
            character: { ...advanced.session.character,
              fields: { ...advancedFields, health: advancedFields.health + healed,
              power: sleeping ? advancedFields.power : poolMaximum(advancedFields, 'power') } },
          } : advanced.session;
          next = logSurvival(recovered, entries);
          return [{ type: 'replaceModuleState', moduleState: next }, ...locationRequests(next, false),
            ...entries.map((entry) => logText(entry)), ...(advanced.notice ? [advanced.notice] : [])];
        }
        next = { ...combatSession, character: { ...combatSession.character,
          fields: { ...fields, health: poolMaximum(fields, 'health') },
        } };
      }
      return [{ type: 'replaceModuleState', moduleState: next }, ...locationRequests(next)];
    }

    if (request.type === 'actionSelected' && request.actionId === 'search-scene') {
      const session = request.state.moduleState as NeighborhoodWatchState | undefined;
      const locationId = allLocationIds.find((id) => id === request.state.currentRoomId);
      const scene = locationId ? session?.scenes?.[locationId] : undefined;
      if (!session || !scene) return [];
      if (!canSearch(session, scene)) return blockedSearch(session, scene);
      return [{ type: 'requestRoll', actionId: 'search-scene', label: 'Search',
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
              { type: 'replaceModuleState', moduleState: establishHome({
                ...session, selectedStartId: undefined, currentLocationId: selectedStartId, blocksTraveled: 0,
                previousLocationId: undefined,
                time: session.time ?? startTime(),
              }) },
              { type: 'requestMap', map: null },
              { type: 'enterRoom', roomId: selectedStartId },
            ];
          }
          const coordinate = locationIds.find((id) => id === request.actionId);
          return coordinate ? selectStart(session, coordinate) : [];
        }
        if (request.actionId.startsWith('travel:')) {
          const target = request.actionId.slice('travel:'.length) as LocationId;
          const exit = worldExits(session).find((item) => item.target === target);
          if (!exit) return [];
          const key = connectionKey(session.currentLocationId, target);
          const obstruction = session.exits?.[key];
          if (obstruction && !obstruction.cleared && obstruction.reason === 'Service gate latched' &&
              obstruction.eventOrigin && obstruction.eventOrigin !== session.currentLocationId) {
            const updated = { ...session, exits: { ...session.exits, [key]: { ...obstruction, cleared: true } } };
            const scene = updated.scenes?.[updated.currentLocationId];
            const message = 'You unlatch the service gate from this side.';
            if (scene?.alleyEvent) return finishAlley(updated, scene, scene.alleyEvent, message);
            const next = scene ? { ...updated, scenes: { ...updated.scenes,
              [scene.locationId]: { ...scene, log: [...sceneHistory(scene), message] },
            } } : updated;
            return [{ type: 'replaceModuleState', moduleState: next }, ...locationRequests(next, false), logText(message)];
          }
          if (obstruction && !obstruction.cleared) return locationRequests(session);
          if (underground(target) || underground(session.currentLocationId)) {
            return travelTo(underground(target) ? { ...session, enteredUnderground: true } : session, target);
          }
          const generated = Object.hasOwn(session.exits ?? {}, key)
            ? obstruction : generateObstruction(session, key);
          if (generated && !generated.cleared) {
            const updated = { ...session, exits: { ...session.exits, [key]: generated } };
            return [{ type: 'replaceModuleState', moduleState: updated }, ...locationRequests(updated)];
          }
          return travelTo(session, target);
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
      const points = session.character.fields.unspentPoints;
      if (isCreating && (points < 0 || (points > 0 && request.actionId !== 'create-anyway'))) {
        throw new RangeError(unspentPointsMessage(points));
      }
      const finalized = isCreating ? grantStarterKit(session) : session;
      return [
        {
          type: 'replaceModuleState',
          moduleState: { ...finalized, isCharacterCreated: true, character: { ...finalized.character, name,
            fields: isCreating ? finalizePools(session.character.fields) : session.character.fields } },
        },
        ...(isCreating ? startingPicker() : []),
      ];
    }

    if (request.type === 'rollCompleted' &&
        (request.actionId === 'reveal-location' || request.actionId === 'discover-location')) {
      const session = request.state.moduleState as NeighborhoodWatchState | undefined;
      const locationId = allLocationIds.find((id) => id === request.state.currentRoomId);
      const [face] = request.faces;
    
      if (!session || locationId === undefined || face === undefined) {
        throw new Error('Location discovery needs a session, a valid square, and a die result.');
      }
    
      // A legacy d10 prompt already in progress keeps its original location mapping.
      const known = session.world?.locations[locationId];
      const locationFace = request.actionId === 'discover-location' ? locationRanges[face - 1]?.[0] : face;
      const nextSession = known ? { ...session, discoveredLocations: {
        ...session.discoveredLocations, [locationId]: known.type,
      } } : discoverLocation({ ...session, currentLocationId: locationId }, locationFace);
      const locationType = nextSession.discoveredLocations[locationId];
      if (!locationType || session.discoveredLocations[locationId]) return [];
      const scene = generateScene(locationId, locationType, Math.random, session.story?.stage);
      const discovered = { ...nextSession, time: session.time ?? startTime(),
        scenes: { ...nextSession.scenes, [locationId]: scene } };
      const named = { ...discovered, locationNames: { ...discovered.locationNames,
        [locationId]: known?.name ?? locationName(discovered, locationId) } };
      const visibleScene = inDarkness(named) && scene.encounter ? { ...scene, log: [] } : scene;
      const prepared = underground(locationId) ? { ...named, scenes: { ...named.scenes, [locationId]: visibleScene } }
        : locationType === 'Road' ? prepareRoad(named, scene) : prepareAlley(named, scene);
      const preparedScene = prepared.scenes?.[locationId];
      const isBuildingType = Boolean(session.world) && isBuilding({ type: locationType, name: '' });
      const visited = maybeStumble(visitWorld(!isBuildingType && session.arrivalLog?.length && preparedScene
        ? { ...prepared, arrivalLog: undefined, scenes: { ...prepared.scenes,
          [locationId]: { ...preparedScene, log: [...session.arrivalLog, ...sceneHistory(preparedScene)] } } }
        : { ...prepared, arrivalLog: undefined }));
      const interior = buildingExterior(visited) ? enterBuilding(visited) : undefined;
      const updated = interior ? { ...interior, currentLocationId: locationId,
        arrivalLog: session.arrivalLog } : visited;
      return [
        { type: 'replaceModuleState', moduleState: updated },
        {
          type: 'showText',
          target: 'narration',
          text: inDarkness(updated) ? 'You feel your way into another passage.' : `Location ${locationId}: ${locationType}.`,
          format: 'plain',
          display: 'append',
        },
        ...locationRequests(updated),
        ...communicationNotices(session, updated),
      ];
    }
        
    if (request.type === 'rollCompleted' &&
        (request.actionId === 'dodge-car' || request.actionId === 'search-scene')) {
      const session = request.state.moduleState as NeighborhoodWatchState | undefined;
      const locationId = allLocationIds.find((id) => id === request.state.currentRoomId);
      const scene = locationId ? session?.scenes?.[locationId] : undefined;
      const face = request.faces[0];
      if (!session || !locationId || !scene || face === undefined) return [];
      if (request.actionId === 'search-scene') {
        if (!canSearch(session, scene)) return blockedSearch(session, scene);
        const permission = currentOccupant(session);
        const authorized = permission?.person.searchAllowed ? permission.profile.area : undefined;
        const margin = face - searchTarget;
        const loot = margin >= 0 ? rollSearchLoot(scene.locationType, Boolean(authorized), margin, Math.random,
          session.world?.locations[locationId]?.condition === 'abandoned'
            ? (isHardwareStore(session) ? 'hardware'
              : session.world.locations[locationId]?.name === 'Bodega' ? undefined : 'abandoned')
            : undefined)
          : undefined;
        const drop = loot && { id: locationId + ':search:loot', ...loot };
        const collected = collectSearchSupplies(session, drop ? [drop] : []);
        const clue = loot ? recoverClue(collected.session, 'search') : undefined;
        const message = loot ? [
          'You find ' + (loot.quantity > 1 ? loot.quantity + ' × ' : '') + gearTable[loot.gearId].name +
            (authorized ? ' in ' + authorized : '') + '.',
          ...collected.messages,
          ...(!authorized ? [scene.hiddenLoot, scene.hiddenThreat].filter(Boolean) : []),
        ].filter(Boolean).join(' ') : 'You don’t find anything.';
        const nextScene = { ...scene, searched: true, revealed: Boolean(loot),
          visibleGear: [...visibleGear(scene), ...collected.remaining],
          log: [...sceneHistory(scene), message, ...(clue ? [clue.message] : [])] };
        const updated = { ...(clue?.session ?? collected.session), scenes: { ...collected.session.scenes, [locationId]: nextScene } };
        return [{ type: 'replaceModuleState', moduleState: updated }, ...locationRequests(updateStory(updated), false),
          clue ? clueNotification(clue, message)
            : { type: 'showToast', toast: { kind: 'info', presentation: 'scene-result', message } },
          ...(scene.log ? [logText(message), ...(clue ? [logText(clue.message)] : [])] : showSceneLog(nextScene))];
      }
      if (request.actionId === 'dodge-car' && !scene.dodgeResolved) {
        const fields = characterFields(session.character.fields);
        const dice = [...(scene.dodgeDice ?? []), face];
        const check = resolveCheck(dice, fields, carSave, traitCheckBonus(session, carSave));
        if (!check) return [
          { type: 'replaceModuleState', moduleState: { ...session,
            scenes: { ...session.scenes, [locationId]: { ...scene, dodgeDice: dice } } } },
          { type: 'requestRoll', actionId: 'dodge-car', mode: 'required', continuation: true,
            diceExpression: '1d10', label: 'Dodge' },
        ];
        const wounds = check.success ? 0 : carSave.tn - check.total >= 4 ? 2 : 1;
        const flaw = wounds === 2 ? 'Broken limb' : undefined;
        const outcome = check.success ? 'You dodge cleanly.' : wounds === 2
          ? 'The car hits you. You suffer a major wound and a broken limb.'
          : 'You are clipped by the car and suffer a minor wound.';
        const nextFields = { ...fields, health: Math.max(0, fields.health - wounds), wounds: fields.wounds ?? 0 };
        const nextScene = { ...scene, dodgeResolved: true, dodgeOutcome: outcome, dodgeDice: check.dice,
          log: [...sceneHistory(scene), outcome] };
        const saved = { ...session, character: { ...session.character, fields: nextFields },
          scenes: { ...session.scenes, [locationId]: nextScene } };
        const injured = wounds ? addTrauma(saved, wounds === 2 ? 'limb' : 'bruise', 'Skidding car',
          wounds === 2 ? 'leg' : undefined) : saved;
        const updated = flaw ? { ...injured, character: { ...injured.character, fields: {
          ...injured.character.fields, flaws: [...new Set([...(fields.flaws ?? []), flaw])],
          banes: [...new Set([...fields.banes, flaw])],
        } } } : injured;
        return [
          { type: 'replaceModuleState', moduleState: updated },
          ...locationRequests(updated, false),
          ...(scene.log ? [logText(outcome)] : showSceneLog(nextScene)),
          eventResult(outcome, check.success),
        ];
      }
      return [];
    }

    if (request.type === 'roomEntered') {
      const session = request.state.moduleState as NeighborhoodWatchState | undefined;
      if (!session || request.roomId !== session.currentLocationId) return [];
      const id = session.currentLocationId;
      if (session.discoveredLocations[id]) {
        const scene = session.scenes?.[id];
        const fresh = scene ? { ...scene, hiddenFromEncounter: undefined } : undefined;
        const opening = inDarkness(session) || buildingExterior(session) ? undefined : openingAnnouncement(fresh);
        const visited = maybeStumble(visitWorld({ ...session,
          earlierVisits: { ...session.earlierVisits, [id]: [
            ...(session.earlierVisits?.[id] ?? []), scene ? sceneHistory(scene) : [],
          ] },
          ...(fresh ? { arrivalLog: undefined, scenes: { ...session.scenes,
            [id]: { ...fresh, log: [...(session.arrivalLog ?? []), ...(opening ? [opening] : [])] } } } : {}),
        }));
        const seeded = seedRevisit(visited);
        const updated = seeded === visited ? visited : populateOccupants(seeded);
        return [{ type: 'replaceModuleState', moduleState: updated }, ...locationRequests(updated),
          ...communicationNotices(session, updated)];
      }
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
      const neighborhood = session as NeighborhoodWatchState;
      return scene ? sceneRequests(scene, neighborhood) : [];
    }

    const locationId = request.roomId as LocationId;
    const neighborhoodState = session as NeighborhoodWatchState;
    const exits: Record<string, TravelObstruction | null> = { ...neighborhoodState.exits };
    for (const exit of exitsFor(locationId)) {
      const key = connectionKey(locationId, exit.target);
      if (!Object.hasOwn(exits, key)) exits[key] = null;
    }
    const arrived = { ...neighborhoodState, exits };
    if (arrived.world?.locations[locationId]) {
      return moduleDefinition.handleRequest({ type: 'rollCompleted', actionId: 'reveal-location', faces: [1],
        state: { ...request.state, moduleState: arrived } }, catalog);
    }
    return [{ type: 'replaceModuleState', moduleState: arrived },
      inDarkness(arrived) ? darkBrief(locationId, arrived.time) : locationHeading(arrived, locationId),
      ...(neighborhoodState.arrivalLog?.length ? showSceneLog(undefined, [], neighborhoodState.arrivalLog)
        : [logText('', 'replace')]), {
      type: 'requestRoll',
      mode: 'required',
      actionId: 'reveal-location',
      label: 'Reveal Location',
      diceExpression: '1d100',
    }];
  },
} satisfies GameModule;

/** Adds newly acquired conditions to the gameplay outcome and the saved Scene Log. */
function reportNewConditions(previous: NeighborhoodWatchState, responses: readonly ModuleRequest[]): readonly ModuleRequest[] {
  const replacement = [...responses].reverse().find(({ type }) => type === 'replaceModuleState');
  if (replacement?.type !== 'replaceModuleState') return responses;
  const next = replacement.moduleState as NeighborhoodWatchState;
  const before = new Set(activeTraumas(previous.character.fields).map(({ id }) => id));
  const acquired = activeTraumas(next.character.fields).filter(({ id }) => !before.has(id));
  if (!acquired.length) return responses;

  const message = acquired.map(traumaMessage).join(' ');
  const id = next.currentLocationId;
  const scene = next.scenes?.[id];
  const moduleState = scene ? { ...next, scenes: { ...next.scenes,
    [id]: { ...scene, log: [...sceneHistory(scene), message] },
  } } : { ...next, arrivalLog: [...(next.arrivalLog ?? []), message] };
  const outcome = responses.find((response) => response.type === 'showToast' &&
    response.toast.presentation === 'scene-result');
  const updated = responses.map((response): ModuleRequest => {
    if (response === replacement) return { ...replacement, moduleState };
    if (response === outcome && response.type === 'showToast') {
      return { ...response, toast: { ...response.toast,
        detail: [response.toast.detail, message].filter(Boolean).join(' ') } };
    }
    return response;
  });
  const roomEntry = updated.findIndex(({ type }) => type === 'enterRoom');
  const feedback: ModuleRequest[] = [logText(message), ...(outcome ? [] : [eventResult(message, false)])];
  updated.splice(roomEntry < 0 ? updated.length : roomEntry, 0, ...feedback);
  return updated;
}

/** Presents a clue distinctly from any loot or conversation that revealed it. */
function clueNotification(clue: { name: string; text: string }, context?: string): ModuleRequest {
  return { type: 'showToast', toast: {
    kind: 'success', presentation: 'scene-result', message: 'Clue Discovered', icon: 'magnifying-glass', sound: 'chime',
    detail: [clue.name + '\n' + clue.text, context].filter(Boolean).join('\n\n'),
  } };
}

/** Saves and displays an investigation result through the shared scene feedback. */
function storyResult(session: NeighborhoodWatchState, message: string,
  notification = eventResult(message, true)): readonly ModuleRequest[] {
  const updated = logSurvival(session, [message]);
  return [{ type: 'replaceModuleState', moduleState: updated }, ...locationRequests(updateStory(updated), false),
    logText(message), notification];
}

/** Creates a module instance with an authored catalog. The bundled catalog is empty. */
export function createNeighborhoodWatchModule(catalog: readonly CreationTrait[] = []): GameModule {
  validateCreationTraits(catalog);
  return { ...moduleDefinition, handleRequest: (request) => {
    let previous = 'state' in request ? request.state.moduleState as NeighborhoodWatchState | undefined : undefined;
    if (previous?.gameOver) {
      if (request.type === 'actionSelected' && request.actionId === respawnAction) {
        const recovered = respawn(previous);
        return [{ type: 'replaceModuleState', moduleState: recordLogOrder(previous, recovered.session) },
          { type: 'enterRoom', roomId: recovered.destination }];
      }
      if (request.type !== 'sessionRestored' && request.type !== 'roomEntered') return [];
      const id = previous.currentLocationId;
      const scene = previous.scenes?.[id];
      const visits = previous.earlierVisits?.[id] ?? [];
      return previous.arrivalLog?.length && scene
        ? showSceneLog(undefined, [...visits, sceneHistory(scene)], previous.arrivalLog)
        : showSceneLog(scene, visits, previous.arrivalLog);
    }
    const requested = moduleDefinition.handleRequest(request, catalog);
    const responses = previous && request.type !== 'sessionRestored'
      ? reportNewConditions(previous, requested) : requested;
    const output: ModuleRequest[] = [];
    const poolLog: ModuleRequest[] = [];
    const enteredRoom = responses.some((response) => response.type === 'enterRoom');
    const shortage = (enteredRoom && !(request.type === 'actionSelected' && request.actionId.startsWith('building:')) &&
      !(request.type === 'performAction' && request.actionType === 'enter-building')) || (request.type === 'actionSelected' &&
      ['world:wait', 'world:rest'].includes(request.actionId));
    const sanityCause = request.type === 'rollCompleted' && request.actionId === 'alley:sanity'
      ? 'Minor Phobia (spectral)' : acquiredPhobia(previous?.scenes?.[previous.currentLocationId]?.melee?.fighters.enemy ??
        sceneAdversary(previous?.scenes?.[previous.currentLocationId]?.encounter));
    for (const response of responses) {
      if (response.type !== 'replaceModuleState') {
        output.push(response);
        continue;
      }
      const next = response.moduleState as NeighborhoodWatchState;
      const outcome = resolvePoolOutcome(previous, next, shortage, sanityCause);
      const progressed = updateStory(outcome.session);
      const stage = progressed.story?.stage;
      const priorStage = previous?.story?.stage ?? 'Initial Crisis';
      const announcement = stage && stage !== priorStage && stage !== 'Initial Crisis' && !progressed.gameOver
        ? (stage === 'Escalation' && priorStage !== 'Discovery'
          ? stageMessage('Discovery') + ' ' + stageMessage(stage) : stageMessage(stage))
        : undefined;
      const moduleState = recordLogOrder(previous, announcement ? logSurvival(progressed, [announcement]) : progressed);
      if (announcement && request.type !== 'sessionRestored') poolLog.push(logText(announcement),
        eventResult(announcement, true));
      output.push({ ...response, moduleState });
      if (request.type !== 'sessionRestored') {
        output.push(...milestoneChanges(previous, moduleState, 'actionId' in request ? request.actionId ?? '' : ''));
      }
      previous = moduleState;
      if (outcome.destination) return [...output, { type: 'enterRoom', roomId: outcome.destination }];
      if (moduleState.gameOver) {
        const entry = responses.find((instruction) => instruction.type === 'enterRoom');
        return entry ? [...output, entry] : [...output,
          ...responses.filter((instruction) => instruction.type === 'showToast' &&
            instruction.toast.presentation === 'scene-result'),
          ...showSceneLog(moduleState.scenes?.[moduleState.currentLocationId],
            moduleState.earlierVisits?.[moduleState.currentLocationId], moduleState.arrivalLog)];
      }
      if (outcome.session !== next) {
        const scene = outcome.session.scenes?.[outcome.session.currentLocationId];
        const latest = scene?.log?.at(-1);
        if (latest) poolLog.push(logText(latest));
      }
    }
    const changed = responses.some(({ type }) => type === 'replaceModuleState');
    const rescued = changed && previous && !previous.gameOver && !enteredRoom ? finishEscort(previous) : undefined;
    if (!rescued) return [...output, ...poolLog];
    const completed = previous?.escort ? settleEscort(rescued.session, previous.escort.origin) : rescued.session;
    const scene = completed.scenes?.[completed.currentLocationId];
    return [...output, ...poolLog,
      { type: 'replaceModuleState', moduleState: recordLogOrder(previous, completed) },
      ...(scene ? [sceneText(scene, defaultUnits, locationName(rescued.session, scene.locationId), rescued.session)] : []),
      logText(rescued.message),
      ...(completed !== rescued.session && scene?.log?.at(-1) ? [logText(scene.log.at(-1)!)] : []),
      { type: 'showToast', toast: { kind: 'success',
        presentation: 'scene-result', message: rescued.message } },
    ];
  } };
}

export const neighborhoodWatchModule = createNeighborhoodWatchModule(traitCatalog);
export default neighborhoodWatchModule;
