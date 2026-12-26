import { isStoryState } from './story';
import { hasEntrance, inDarkness, stumbleAction } from './underground';
import { validTraumas } from './traumas';
import { activeConditions } from './conditions';
import { survivalConditions, survivalMeters } from './survival';
import { isNeighborhoodWorld } from './world';
import { isCoverList } from './cover';
import { equippedWeapon, firingIssue, isCarriedWeapon, isEquippedWeaponStack, migrateEquippedWeapon } from './weaponEquipment';
import { canUsePower } from './poolOutcomes';
import { isExtraStartingGear, isStarterKitSelection } from './starterKits';
import { isWeaponName } from './inventoryStack';
import { inventoryDisplay, isCapacityGear } from './capacity';
import { traitCatalog } from './traitCatalog';
import { equipmentRollId, itemTables } from './itemTables';
import { poolMaximum } from './creationOptions';
import { customizationRatings } from './customization';
import type { GameView, GameViews } from '../../engine/gameViews';
import type { GameState } from '../../engine/gameState';
import { isCharacterGallery, isPortableCharacterImage } from '../../engine/characterImages';
import type { Character } from '../../engine/character';
import { adversaryInteraction } from './adversaryActions';
import { encounterLoot, inMelee, isDefeated } from './meleeFlow';
import { sceneAdversary } from './melee';
import { locationEdit, locationName } from './locationNames';
import { allLocationRanges } from './locationTypes';
import type { LocationType } from './locationTypes';
import { isBuilding } from './world';
import { allLocationIds, locationIds, mapLabels, streetId, underground, undergroundIds, interiorId, isInterior } from './map';
import type { LocationId } from './map';
import { characterFields, type NeighborhoodWatchState, type RatedTrait } from './state';
import { inventoryRows } from './inventoryRows';
import { saveLabels } from './savingThrows';

const locationIcons: Record<LocationType, string> = {
  'Sewer Tunnel': '🚇', 'Waste Tunnel': '🕳', 'Subway Tunnel': '🚇',
  'Subway Platform': '🚉', 'Utility Passage': '⚙', 'Maintenance Room': '🔧',
  Road: '🛣', Alley: '🧱', House: '🏠', Store: '🛒', 'Cemetery / Graveyard': '🪦',
  'Sewer Entrance': '🚧', Park: '🌳', Garage: '🔧', 'Holy Place': '⛪', 'Parking Lot': '🅿', Hospital: '🏥',
};

/**
 * Validates a name for creation and both rename entry points.
 * @param value - A submitted character name.
 * @returns The trimmed name.
 */
export function validateName(value: unknown): string {
  if (typeof value !== 'string' || !value.trim()) {
    throw new TypeError('Enter a character name.');
  }
  return value.trim();
}

/**
 * Checks whether a value is a JSON object.
 * @param value - The unknown value.
 * @returns Whether the value is a record.
 */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Validates the saved exit, optional legacy target number, and unresolved dice sequence. */
function isFleeAttempt(value: unknown, rooms: readonly unknown[]): boolean {
  return isRecord(value) && typeof value.target === 'string' && rooms.includes(value.target) &&
    (value.tn === undefined || (typeof value.tn === 'number' &&
      Number.isSafeInteger(value.tn) && value.tn > 0)) &&
    Array.isArray(value.dice) && value.dice.every((face: unknown) => face === 10);
}

/** Validates plain and emphasized Scene Log entries from saves. */
function isSceneLogEntry(value: unknown): boolean {
  return typeof value === 'string' || (isRecord(value) && typeof value.text === 'string' &&
    (value.emphasis === 'highlight' || value.emphasis === 'warning'));
}

/** Checks a named or rated character trait from a save. */
function isTrait(value: unknown): boolean {
  return typeof value === 'string' ? Boolean(value.trim()) : isRecord(value) &&
    typeof value.id === 'string' && Boolean(value.id.trim()) &&
    typeof value.rating === 'number' && Number.isSafeInteger(value.rating);
}

/** Formats trait arrays for the shared character sheet. */
function formatTraits(traits: readonly RatedTrait[]): string {
  return traits.map((trait) => typeof trait === 'string' ? trait : `${trait.id} (${trait.rating})`)
    .join(', ') || 'None';
}

/** Hides retired adversary-only traits while preserving the underlying save data. */
function formatPlayerTraits(traits: readonly RatedTrait[]): string {
  return formatTraits(traits.filter((trait) =>
    !/^(immunity|resistance|vulnerability):/.test(typeof trait === 'string' ? trait : trait.id))
    .map((trait) => traitCatalog.find(({ id }) => id === (typeof trait === 'string' ? trait : trait.id))
      ?.name ?? trait));
}

/**
 * Validates a Neighborhood Watch session before using its fields.
 * @param state - The generic save state.
 * @returns The validated module state.
 */
function readState(state: GameState): NeighborhoodWatchState {
  const session = state.moduleState;
  const allowedTypes: readonly unknown[] = allLocationRanges.map((range) => range[2]);
  const rooms: readonly unknown[] = allLocationIds;

  if (!isRecord(session) || !rooms.includes(session.currentLocationId) ||
      typeof session.isCharacterCreated !== 'boolean' ||
      (session.skillRankPayments !== undefined && (!isRecord(session.skillRankPayments) ||
        !Object.values(session.skillRankPayments).every((ranks) => Array.isArray(ranks) &&
          ranks.length <= 5 && ranks.every((amount: unknown, index: number) =>
            amount === 0 || amount === index + 1 || amount === index + 2)))) ||
      (session.ratingFloors !== undefined && (!isRecord(session.ratingFloors) ||
        !Object.values(session.ratingFloors).every((value) =>
          typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 5))) ||
      !isRecord(session.character) || !isRecord(session.character.fields) ||
      !['id', 'description', 'icon', 'image'].every((key) => {
        const value = (session.character as Record<string, unknown>)[key];
        return value === undefined || (typeof value === 'string' &&
          (!(key === 'icon' || key === 'image') || !value.startsWith('data:') ||
            isPortableCharacterImage(value)));
      }) ||
      (session.character.gallery !== undefined && !isCharacterGallery(session.character.gallery)) ||
      validateName(session.character.name) !== session.character.name ||
      !['health', 'power', 'sanity', 'unspentPoints'].every((key) => {
        const fields = session.character as { fields: Record<string, unknown> };
        const amount = fields.fields[key];
        return typeof amount === 'number' && Number.isSafeInteger(amount) && amount >= 0;
      }) ||
      !['health', 'power', 'sanity'].every((pool) => {
        const { fields } = session.character as { fields: Record<string, unknown> };
        const max = fields[pool + 'Max'];
        return max === undefined || (typeof max === 'number' && Number.isInteger(max) &&
          max >= (pool === 'sanity' && session.isCharacterCreated ? 0 : 10) &&
          max <= 15 && Number(fields[pool]) <= max);
      }) ||
      (session.character.fields.xp !== undefined && (typeof session.character.fields.xp !== 'number' ||
        !Number.isSafeInteger(session.character.fields.xp) || session.character.fields.xp < 0)) ||
      (session.character.fields.xpSpent !== undefined && (typeof session.character.fields.xpSpent !== 'number' ||
        !Number.isSafeInteger(session.character.fields.xpSpent) || session.character.fields.xpSpent < 0 ||
        session.character.fields.xpSpent > Number(session.character.fields.xp ?? 0))) ||
      (session.character.fields.purchasedSanityMax !== undefined &&
        (typeof session.character.fields.purchasedSanityMax !== 'number' ||
          !Number.isInteger(session.character.fields.purchasedSanityMax) ||
          session.character.fields.purchasedSanityMax < 10 || session.character.fields.purchasedSanityMax > 15 ||
          (typeof session.character.fields.sanityMax === 'number' &&
            session.character.fields.sanityMax > session.character.fields.purchasedSanityMax))) ||
      (session.character.fields.insanityBanes !== undefined &&
        (!Array.isArray(session.character.fields.insanityBanes) ||
          !session.character.fields.insanityBanes.every((bane: unknown) => typeof bane === 'string' && !!bane.trim()))) ||
      (session.enteredUnderground !== undefined && typeof session.enteredUnderground !== 'boolean') ||
      (session.flashlightOn !== undefined && typeof session.flashlightOn !== 'boolean') ||
      (session.gameOver !== undefined && (!session.isCharacterCreated || state.pendingRoll !== null ||
        !isRecord(session.gameOver) || typeof session.gameOver.reason !== 'string' ||
        !session.gameOver.reason.trim() ||
        (session.character.fields.health !== 0 && session.character.fields.sanityMax !== 0))) ||
      (session.character.fields.ratingScale !== undefined && session.character.fields.ratingScale !== 2) ||
      !['strength', 'dexterity', 'reaction'].every((key) => {
        const { fields } = session.character as { fields: Record<string, unknown> };
        const value = fields[key];
        return !Object.hasOwn(fields, key) ||
          (typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 5);
      }) ||
      !validTraumas(session.character.fields.traumas, session.character.fields.traumaSequence) ||
      (session.character.fields.conditions !== undefined &&
        (!Array.isArray(session.character.fields.conditions) ||
          !session.character.fields.conditions.every((condition: unknown) =>
            typeof condition === 'string' && Boolean(condition.trim())))) ||
      !Object.keys(saveLabels).every((key) => {
        const value = (session.character as { fields: Record<string, unknown> }).fields[key];
        const current = (session.character as { fields: Record<string, unknown> }).fields.ratingScale === 2;
        return value === undefined || (typeof value === 'number' && Number.isInteger(value) &&
          value >= (current ? 0 : 1) && value <= (current ? 5 : 10));
      }) ||
      !['skills', 'boons', 'banes'].every((key) => {
        const value = (session.character as { fields: Record<string, unknown> }).fields[key];
        const max = (session.character as { fields: Record<string, unknown> }).fields.ratingScale === 2 ? 5 : 10;
        return value === undefined || (Array.isArray(value) && value.every((trait: unknown) =>
          isTrait(trait) && (key !== 'skills' || !isRecord(trait) ||
            (Number(trait.rating) >= 0 && Number(trait.rating) <= max))));
      }) ||
      (session.seenWorseDay !== undefined && (typeof session.seenWorseDay !== 'number' ||
        !Number.isSafeInteger(session.seenWorseDay) || session.seenWorseDay < 1)) ||
      (session.previousLocationId !== undefined && !rooms.includes(session.previousLocationId)) ||
      (session.escort !== undefined && (!isRecord(session.escort) ||
        !rooms.includes(session.escort.origin) || !rooms.includes(session.escort.destination) ||
        session.escort.origin === session.escort.destination ||
        typeof session.escort.itemId !== 'string' || !session.escort.itemId.trim() ||
        typeof session.escort.name !== 'string' || !session.escort.name.trim())) ||
      (session.survival !== undefined && (!isRecord(session.survival) ||
        !['elapsed', 'lastMeal', 'lastDrink', 'exhaustion'].every((key) => {
          const value = (session.survival as Record<string, unknown>)[key];
          return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
        }) || Number(session.survival.lastMeal) > Number(session.survival.elapsed) ||
        Number(session.survival.lastDrink) > Number(session.survival.elapsed))) ||
      [session.lastManualDrinkBlock, session.lastManualMealBlock].some((block) =>
        block !== undefined && (typeof block !== 'number' || !Number.isSafeInteger(block) ||
          block < 0 || block > (typeof session.blocksTraveled === 'number' ? session.blocksTraveled : 0))) ||
      (session.missedRations !== undefined && (!Array.isArray(session.missedRations) ||
        !session.missedRations.every((id) => id === 'food' || id === 'water') ||
        new Set(session.missedRations).size !== session.missedRations.length)) ||
      (session.surfaceRevisits !== undefined && (!Number.isSafeInteger(session.surfaceRevisits) ||
        Number(session.surfaceRevisits) < 0 || Number(session.surfaceRevisits) > 3)) ||
      (session.blocksTraveled !== undefined && (typeof session.blocksTraveled !== 'number' ||
        !Number.isSafeInteger(session.blocksTraveled) || session.blocksTraveled < 0)) ||
      (session.logOrder !== undefined && (!Array.isArray(session.logOrder) ||
        !session.logOrder.every((key) => typeof key === 'string' && /^[A-J]{2}(?:-[ui])?:\d+:\d+$/.test(key)) ||
        new Set(session.logOrder).size !== session.logOrder.length)) ||
      (session.arrivalLog !== undefined && (!Array.isArray(session.arrivalLog) ||
        !session.arrivalLog.every(isSceneLogEntry))) ||
      !isStarterKitSelection(session.starterKitId, session.starterKitCost) ||
      (session.story !== undefined && !isStoryState(session.story)) ||
      (session.world !== undefined && !isNeighborhoodWorld(session.world)) ||
      !isExtraStartingGear(session.extraStartingGear, session.extraStartingGearPrices) ||
      (session.equippedWeaponId !== undefined && typeof session.equippedWeaponId !== 'string') ||
      (session.equippedWeaponStack !== undefined && (!isEquippedWeaponStack(session.equippedWeaponStack) ||
        session.equippedWeaponStack.itemId !== session.equippedWeaponId)) ||
      (session.capacityGear !== undefined && !isCapacityGear(session.capacityGear)) ||
      !Array.isArray(session.inventory) || !session.inventory.every((item: unknown) =>
        isRecord(item) && typeof item.itemId === 'string' && item.itemId.trim() &&
        typeof item.quantity === 'number' && Number.isSafeInteger(item.quantity) && item.quantity > 0 &&
        (item.instanceId === undefined || typeof item.instanceId === 'string') &&
        (item.firstAidUses === undefined || (item.itemId === 'first-aid-kit' && Number.isInteger(item.firstAidUses) &&
          Number(item.firstAidUses) >= 1 && Number(item.firstAidUses) <= 5)) &&
        (item.customName === undefined || (isCarriedWeapon(item.itemId) && isWeaponName(item.customName)))) ||
      (session.scenes !== undefined && (!isRecord(session.scenes) ||
        Object.values(session.scenes).some((scene) => isRecord(scene) &&
          ((scene.darkStumbleDice !== undefined && (!Array.isArray(scene.darkStumbleDice) ||
            !scene.darkStumbleDice.every((face: unknown) => face === 10))) ||
            (scene.cover !== undefined && !isCoverList(scene.cover)) ||
            (scene.surrendered !== undefined && typeof scene.surrendered !== 'boolean') ||
            (scene.interaction !== undefined &&
              !['reassured', 'escorting', 'rescued', 'left', 'custody'].includes(String(scene.interaction))) ||
            (isRecord(scene.encounter) && ['variant', 'loadout'].some((key) => {
              const face = (scene.encounter as Record<string, unknown>)[key];
              return face !== undefined && (typeof face !== 'number' ||
                !Number.isInteger(face) || face < 1 || face > 10);
            })) ||
            (Array.isArray(scene.visibleGear) && scene.visibleGear.some((item: unknown) =>
              isRecord(item) && item.quantity !== undefined &&
              (typeof item.quantity !== 'number' || !Number.isSafeInteger(item.quantity) || item.quantity < 1))))))) ||
      !isRecord(session.discoveredLocations) ||
      !Object.entries(session.discoveredLocations).every(([room, type]) =>
        rooms.includes(room) && allowedTypes.includes(type)) ||
      (session.safehouseDescriptions !== undefined && (!isRecord(session.safehouseDescriptions) ||
        !Object.entries(session.safehouseDescriptions).every(([id, description]) =>
          /^[A-J]{2}$/.test(id) && typeof description === 'string' && description.trim() === description &&
          description.length > 0 && description.length <= 2000))) ||
      (session.locationNames !== undefined && (!isRecord(session.locationNames) ||
        !Object.entries(session.locationNames).every(([id, name]) =>
          rooms.includes(id) && typeof name === 'string' && name.trim() === name &&
          name.length > 0 && name.length <= 100 && !/[\r\n]/.test(name)))) ||
      (session.earlierVisits !== undefined && (!isRecord(session.earlierVisits) ||
        !Object.entries(session.earlierVisits).every(([id, visits]) =>
          rooms.includes(id) && Array.isArray(visits) && visits.every((visit: unknown) =>
            Array.isArray(visit) && visit.every(isSceneLogEntry))))) ||
      (state.currentRoomId !== null && state.currentRoomId !== session.currentLocationId) ||
      (session.selectedStartId !== undefined && (!rooms.includes(session.selectedStartId) ||
        !session.isCharacterCreated || state.currentRoomId !== null)) ||
      (!session.isCharacterCreated && (state.currentRoomId !== null || state.pendingRoll !== null)) ||
      (state.currentRoomId === null && Object.keys(session.discoveredLocations).length > 0) ||
      (state.pendingRoll !== null && (state.currentRoomId === null
        ? state.pendingRoll.actionId !== 'random-start' || state.pendingRoll.diceExpression !== '2d10'
        :
        (Object.hasOwn(session.discoveredLocations, state.currentRoomId)
          ? (state.pendingRoll.actionId === equipmentRollId
            ? state.pendingRoll.diceExpression !== itemTables.equipment.diceExpression ||
              !isRecord(session.scenes) || !isRecord(session.scenes[state.currentRoomId]) ||
              (session.scenes[state.currentRoomId] as Record<string, unknown>).discoveryId !== 'store-equipment'
            : state.pendingRoll.diceExpression !== '1d10' || (state.pendingRoll.actionId === 'melee:flee:roll'
            ? !isRecord(session.scenes) || !isRecord(session.scenes[state.currentRoomId]) ||
              !isFleeAttempt((session.scenes[state.currentRoomId] as Record<string, unknown>).fleeAttempt, rooms)
            : state.pendingRoll.actionId === stumbleAction
            ? !underground(state.currentRoomId as LocationId) || !isRecord(session.scenes) ||
              !isRecord(session.scenes[state.currentRoomId]) ||
              !Array.isArray((session.scenes[state.currentRoomId] as Record<string, unknown>).darkStumbleDice)
            : state.pendingRoll.actionId === 'search-scene' ? false
            : state.pendingRoll.actionId === 'melee:opening-stealth:roll'
            ? !isRecord(session.scenes) || !isRecord(session.scenes[state.currentRoomId]) ||
              !isRecord((session.scenes[state.currentRoomId] as Record<string, unknown>).openingStealth)
            : state.pendingRoll.actionId === 'melee:roll'
            ? !isRecord(session.scenes) || !isRecord(session.scenes[state.currentRoomId]) ||
              !isRecord((session.scenes[state.currentRoomId] as Record<string, unknown>).melee)
            : session.discoveredLocations[state.currentRoomId] === 'Road'
            ? !['dodge-car', 'search-scene', 'road:dash', 'road:wade', 'road:push',
              'road:sinkhole', 'road:notice'].includes(state.pendingRoll.actionId)
            : session.discoveredLocations[state.currentRoomId] !== 'Alley' ||
              !['avoid', 'wade', 'notice', 'lockpick', 'push', 'sanity']
                .some((check) => state.pendingRoll?.actionId === `alley:${check}`)))
          : !((state.pendingRoll.actionId === 'discover-location' && state.pendingRoll.diceExpression === '1d10') ||
            (state.pendingRoll.actionId === 'reveal-location' && state.pendingRoll.diceExpression === '1d100')))))) {
    throw new TypeError('Invalid Neighborhood Watch save data.');
  }

  return session as NeighborhoodWatchState;
}

/** Supplies the same read-only character details to creation and the saved sheet. */
export function characterDetails(session: NeighborhoodWatchState) {
  const fields = characterFields(session.character.fields);
  return [
    { id: 'health', label: 'Health Pool', value: fields.health },
    { id: 'power', label: 'Power Pool', value: fields.power },
    { id: 'sanity', label: session.isCharacterCreated ? 'Sanity' : 'Max Sanity',
      value: fields.sanity },
    { id: 'points', label: 'Unspent customization points', value: fields.unspentPoints },
    { id: 'avoid', label: saveLabels.avoid, value: fields.avoid },
    { id: 'toughness', label: saveLabels.toughness, value: fields.toughness },
    { id: 'sanity-save', label: saveLabels.sanitySave, value: fields.sanitySave },
    { id: 'inventory', label: 'Inventory', ...inventoryDisplay(session) },
    { id: 'skills', label: 'Skills', value: formatTraits(fields.skills) },
    { id: 'boons', label: 'Boons', value: formatPlayerTraits(fields.boons) },
    { id: 'banes', label: 'Banes', value: formatPlayerTraits([...fields.banes, ...(fields.insanityBanes ?? [])]) },
    { id: 'strength', label: 'Strength', value: fields.strength },
    { id: 'dexterity', label: 'Dexterity', value: fields.dexterity },
    { id: 'reaction', label: 'Reaction', value: fields.reaction },
    ...(fields.conditions?.length ? [{ id: 'conditions', label: 'Conditions',
      value: fields.conditions.join(', ') }] : []),
  ];
}

/** Module-owned validation, character sheet, and discovered map. */
export const gameViews: GameViews = {
  validate(state) {
    readState(state);
  },
  condition(state) {
    const session = readState(state);
    if (!session.isCharacterCreated) return undefined;
    const fields = session.character.fields;
    const pools = [
      { id: 'health', label: 'Health', icon: 'heart', tone: 'red' },
      { id: 'power', label: 'Power', icon: 'bolt', tone: 'gold' },
      { id: 'sanity', label: 'Sanity', icon: 'mind', tone: 'teal' },
    ] as const;
    return {
      badges: [...activeConditions(fields), ...survivalConditions(session)],
      meters: pools.map((pool) => ({ ...pool, current: fields[pool.id], maximum: poolMaximum(fields, pool.id) })),
      needs: survivalMeters(session),
    };
  },
  character(state) {
    const session = migrateEquippedWeapon(readState(state));
    if (!session.isCharacterCreated) {
      return null;
    }
    const fields = characterFields(session.character.fields);
    const character: Character<typeof fields> = { ...session.character, id: session.character.id ?? 'player',
      name: validateName(session.character.name), description: session.character.description ?? '',
      fields };
    const ratings = customizationRatings(session);
    const weaponStatus = firingIssue(session, equippedWeapon(session));
    return {
      ...character,
      actionsPanel: 'Inventory',
      counter: { label: 'XP', value: (fields.xp - fields.xpSpent) + ' / ' + fields.xp,
        description: (fields.xp - fields.xpSpent) + ' unspent XP out of ' + fields.xp + ' earned.' },
      panels: [
        { title: 'Statistics', rows: [
          ['health', 'power', 'sanity'], ['avoid', 'toughness', 'sanity-save'],
          ['strength', 'dexterity', 'reaction'], ['conditions', 'tags'],
        ] },
        { title: 'Skills', layout: 'rating-list',
          rows: ratings.filter(({ skill }) => skill).map(({ id }) => [id]) },
        { title: 'Boons and Banes', layout: 'split', rows: [['boons', 'banes']] },
        { title: 'Inventory', rows: [['inventory'], ['weapon-status']] },
        { title: 'Images', layout: 'character-images', rows: [] },
      ],
      fields: [...characterDetails(session).filter(({ id }) => id !== 'points').flatMap<GameView['fields'][number]>(({ id, label, value }) =>
        id === 'skills' ? ratings.filter((entry) => entry.skill)
          : [{ id, label, value: id === 'sanity' ? `${value} / ${poolMaximum(fields, id)}`
            : id === 'health' || id === 'power' ? `${value}/${poolMaximum(fields, id)}` : value,
          rating: ratings.find((entry) => entry.id === id)?.rating,
          items: id === 'power' && fields.power === 0 && !canUsePower(session, 1)
              ? ['Power-requiring magic is unavailable.'] : undefined }]),
        ...(weaponStatus ? [{ id: 'weapon-status', label: 'Weapon status', value: weaponStatus }] : []),
        { id: 'tags', label: 'Tags', value: session.character.tags?.join(', ') || 'None', readOnlyTextbox: true }],
      inventoryRows: inventoryRows(session, inMelee(session.scenes?.[session.currentLocationId])),
      data: { ...character, inventory: session.inventory, capacityGear: session.capacityGear,
        equippedWeaponId: session.equippedWeaponId, equippedWeaponStack: session.equippedWeaponStack },
    };
  },
  map(state) {
    const session = readState(state);
    const locations = session.discoveredLocations;
    const discovered = (Object.entries(locations) as [LocationId, LocationType][])
      .filter(([id]) => !isInterior(id));
    const buildMap = (ids: readonly LocationId[]) => ({
        kind: 'grid' as const, shape: 'square' as const, name: 'Neighborhood map',
        columns: mapLabels.length, rows: mapLabels.length, columnLabels: mapLabels, rowLabels: mapLabels,
        cells: ids.map((id) => {
          const place = session.world?.locations[id];
          const type = locations[id] ?? place?.type;
          const scene = session.scenes?.[id];
          const defeated = isDefeated(scene);
          const danger = (!scene?.dodgeResolved && scene ? 'Skidding car' : undefined) ??
            (scene?.roadEvent && !scene.roadEvent.resolved && scene.roadEvent.id === 'road-fire' ? 'Fire' : undefined) ??
            (!defeated && (scene?.encounter?.kind === 'monster' || scene?.encounter?.opening)
              ? 'Known adversary' : undefined) ??
            (!defeated || place?.danger === 'Fire damage' ? place?.danger : undefined);
          const safe = (session.world?.locations[interiorId(id)] ?? place)?.safehouse === 'open';
          const current = session.currentLocationId === id ||
            (isInterior(session.currentLocationId) && streetId(session.currentLocationId) === id);
          const name = locations[id] ? locationName(session, id) : place?.name;
          const stairs = hasEntrance(session, id);
          const connection = underground(id) ? 'Up to Street Level' : 'Down to Underground';
          const tooltip = [type ? [name, type].filter(Boolean).join(' · ') : 'Unexplored', stairs ? connection : undefined]
            .filter(Boolean).join(' · ');
          return { id, name: type ? name : `${streetId(id)}: Unexplored`, tooltip,
            muted: !type, highlighted: current, pulse: current,
            tint: danger ? 'danger' as const : safe ? 'safe' as const : undefined,
            text: name,
            icons: [
                ...(type ? [{ glyph: locationIcons[type], label: type }] : []),
                ...(stairs ? [{ glyph: underground(id) ? '↑' : '↓', label: connection }] : []),
                ...(safe ? [{ glyph: '⌂', label: 'Safehouse' }] : []),
                ...(danger ? [{ glyph: '⚠', label: danger }] : [])] };
        }),
    });
    const currentMapLevel = underground(session.currentLocationId) ? 'underground' : 'street';
    const surfaceMap = buildMap(locationIds);
    const tunnelMap = buildMap(undergroundIds);
    const liveMap = currentMapLevel === 'street' ? surfaceMap : tunnelMap;
    return {
      fields: [
        { label: 'Current location', value: state.currentRoomId ?? 'Undecided' },
        ...discovered.map(([label, value]) => ({ label, value })),
      ],
      grid: {
        columns: 10,
        cells: (session.enteredUnderground ? [...locationIds, ...undergroundIds] : locationIds).map((id) => ({
          label: id,
          description: (() => {
            const place = session.world?.locations[id];
            if (!place) return locations[id] ?? 'Undiscovered';
            if (!place.condition) return place.name + ' · Familiar landmark, not visited';
            const observation = state.currentRoomId === id ? 'Current condition: ' : 'Last seen: ';
            return [place.type, observation + place.condition, place.safehouse === 'open' ? 'Safehouse'
              : place.safehouse === 'claimed' ? 'Claimed building' : undefined, place.danger].filter(Boolean).join(' · ');
          })(),
          current: state.currentRoomId === id,
          ...(locations[id] ? { displayName: locationName(session, id), edit: locationEdit(id) } : {}),
        })),
      },
      ...(state.currentRoomId !== null ? { liveMap } : {}),
      ...(session.enteredUnderground ? { mapLevels: [
        { id: 'street', label: 'Street Level', map: surfaceMap },
        { id: 'underground', label: 'Underground', map: tunnelMap },
      ], currentMapLevel } : {}),
      data: { currentLocation: state.currentRoomId, discoveredLocations: locations },
    };
  },
  renameCharacter(state, name) {
    const session = readState(state);
    if (!session.isCharacterCreated) {
      throw new Error('Finish character creation before renaming.');
    }
    return { ...state, moduleState: {
      ...session, character: { ...session.character, name: validateName(name) },
    } };
  },
  characterImages(state) {
    const { icon, image, gallery } = readState(state).character;
    return { icon, image, gallery };
  },
  updateCharacterImage(state, slot, source) {
    const session = readState(state);
    if (slot !== 'icon' && slot !== 'image') throw new TypeError('Invalid character image slot.');
    if (source !== undefined && !isPortableCharacterImage(source)) throw new TypeError('Invalid character image.');
    return { ...state, moduleState: { ...session, character: { ...session.character, [slot]: source } } };
  },
  updateCharacterGallery(state, gallery) {
    const session = readState(state);
    if (!isCharacterGallery(gallery)) throw new Error('Use up to 12 small PNG, JPEG, WebP or GIF images.');
    return { ...state, moduleState: { ...session, character: { ...session.character, gallery: [...gallery] } } };
  },
  importCharacter(state, data) {
    const session = readState(state);
    if (session.isCharacterCreated) throw new Error('Choose an empty character slot.');
    if (!isRecord(data)) throw new TypeError('Invalid character data.');
    const { inventory, capacityGear, equippedWeaponId, equippedWeaponStack, ...profile } = data;
    const candidate: GameState = { ...state, moduleState: { ...session, isCharacterCreated: true,
      character: { ...profile, id: profile.id === undefined ? 'player' : profile.id,
        description: profile.description === undefined ? '' : profile.description },
      inventory: inventory === undefined ? session.inventory : inventory, capacityGear, equippedWeaponId, equippedWeaponStack } };
    const validated = migrateEquippedWeapon(readState(candidate));
    return { ...candidate, moduleState: { ...validated, character: {
      ...validated.character, fields: characterFields(validated.character.fields),
    } } };
  },
  encounter(state) {
    const session = readState(state);
    if (inDarkness(session) && !inMelee(session.scenes?.[session.currentLocationId])) return undefined;
    const scene = state.currentRoomId ? session.scenes?.[session.currentLocationId] : undefined;
    const id = session.currentLocationId;
    if (!isInterior(id) && isBuilding(session.world?.locations[id]) && !inMelee(scene)) return undefined;
    const encounter = scene?.encounter;
    if (!scene || scene.interaction === 'custody' || scene.interaction === 'rescued' ||
        scene.interaction === 'escorting') return undefined;
    const defeated = isDefeated(scene);
    const adversary = sceneAdversary(encounter);
    const appearance = defeated ? {
      status: 'Defeated',
      notice: encounterLoot(scene).length ? undefined
        : adversary?.drops?.length ? 'No unclaimed loot.' : 'There is no loot.',
    } : {
      notice: scene.interaction === 'left' || scene.hiddenFromEncounter || encounter?.id === 'looters' ? undefined
        : scene.encounterNotice ?? (encounter && scene.discoveryId === encounter.id ? scene.description : undefined),
    };
    if (!encounter) {
      const enemy = scene.melee?.fighters.enemy;
      return defeated && enemy ? { kind: 'monster', id: 'defeated-' + scene.locationId,
        name: enemy.name, description: '', ...appearance } : undefined;
    }
    if (adversary) {
      const { kind, name, description, icon, image } = adversary;
      return { kind, id: encounter.id, name, description, icon, image, ...appearance,
        interaction: adversaryInteraction(session, scene, state.pendingRoll !== null) };
    }
    return { ...encounter, ...appearance, name: encounter.name ?? encounter.id.split('-')
      .map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join(' '),
      description: encounter.description ?? scene?.description ?? '' };
  },
};
