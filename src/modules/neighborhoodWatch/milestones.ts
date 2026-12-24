import type { Achievement } from '../../engine/achievements';
import type { ModuleRequest } from '../../engine/moduleRequests';
import { locationIds, streetId } from './map';
import { isDefeated } from './meleeFlow';
import type { NeighborhoodWatchState, NeighborhoodWatchScene } from './state';

const revisions = [
  ['patroller', 'Patroller', 'Explore 50 blocks', "You've explored half the map! Your feet must be tired!", 50],
  ['neighborhood-watchman', 'Neighborhood Watchman', 'Explore the whole map', "You've explored the whole map! You know this place like the back of your hand.", 100],
  ['scrapper', 'Scrapper', 'Defeat your first adversary', "Your hands hurt and your knuckles are bloody but you're ready."],
  ['defeat-police', 'Fuck 12', 'Defeat a police officer', "You've undoubtedly made an enemy."],
  ['citizens-arrest', 'Citizens Arrest', 'Make your first arrest', "You clapped the cuffs on them, now they're the police's problem"],
  ['discover-sewers', 'Itsa me!', 'Discover the sewer tunnels level', "You knew there were tunnels down there. But you didn't know what to expect."],
  ['handy', 'Handy', 'Repair something', 'You read a repair manual once and it was finally useful'],
  ['fire-watch', 'Fire watch', 'Put out a fire', 'You managed to put out a fire that could have endangered the whole neighborhood. Well done!'],
  ['car-jack', "It's a car. But my name's not Jack", 'Steal a car', "You've got some wheels, now you just need to keep them."],
  ['riot-breaker', 'Riot breaker', 'Defeat rioters', "You didn't expect to be out there breaking up riots."],
  ['ghost-slappers', 'Ghost Slappers', 'Defeat your first supernatural entity', "You didn't believe in such things, until you encountered one."],
] as const;

export const revisedMilestones: readonly Achievement[] = revisions.map(
  ([id, name, description, text, target]) => ({
    id, name, description, shortDescription: text, celebration: { text }, ...(target ? { target } : {}),
    ...(id === 'car-jack' ? { hidden: true } : {}),
  }));

/** Awards a milestone with an event ID tied to the committed gameplay outcome. */
function award(id: string, eventId: string): ModuleRequest {
  return { type: 'updateAchievement', id, eventId, change: { kind: 'award' } };
}

/** Checks the change to the encounter, including the saved profile rather than a generated name. */
function defeatedMilestones(scene: NeighborhoodWatchScene, key: string): ModuleRequest[] {
  const encounter = scene.encounter;
  const tags = scene.melee?.fighters.enemy.tags ?? [];
  return [award('scrapper', key),
    ...(['policeman', 'police-officer'].some((id) => id === encounter?.id || id === encounter?.statBlockId)
      ? [award('defeat-police', key)] : []),
    ...(encounter?.id === 'rioters' ? [award('riot-breaker', key)] : []),
    ...(tags.some((tag) => ['magical', 'spectral', 'supernatural'].some(
      (label) => tag === 'neighborhood-watch:' + label)) ? [award('ghost-slappers', key)] : []),
  ];
}

/** Derives achievements from committed actions so loading the same state cannot re-award them. */
export function milestoneChanges(before: NeighborhoodWatchState | undefined, after: NeighborhoodWatchState,
  actionId: string): readonly ModuleRequest[] {
  if (!before) return [];
  const id = after.currentLocationId;
  const previous = before.scenes?.[id];
  const scene = after.scenes?.[id];
  const key = id + ':' + (scene?.spawnSequence ?? 0);
  const afterCount = locationIds.filter((location) => after.discoveredLocations[location]).length;
  const beforeCount = locationIds.filter((location) => before.discoveredLocations[location]).length;
  const home = after.world?.startingSafehouseId;
  const explorer = afterCount - Number(Boolean(home && after.discoveredLocations[streetId(home)]));
  return [
    ...(afterCount > beforeCount ? [['explore-ten-blocks', explorer], ['patroller', afterCount],
      ['neighborhood-watchman', afterCount]].map(([achievement, value]): ModuleRequest => ({
      type: 'updateAchievement', id: String(achievement), eventId: 'surface:' + afterCount,
      change: { kind: 'set', value: Number(value) },
    })) : []),
    ...(scene && isDefeated(scene) && !isDefeated(previous) ? defeatedMilestones(scene, key) : []),
    ...(scene?.interaction === 'custody' && previous?.interaction !== 'custody' ? [award('citizens-arrest', key)] : []),
    ...(!before.enteredUnderground && after.enteredUnderground ? [award('discover-sewers', key)] : []),
    ...(actionId.startsWith('mission:complete:repair:') ? [award('handy', actionId)] : []),
    ...((actionId === 'road:extinguish' && scene?.roadEvent?.resolved && !previous?.roadEvent?.resolved) ||
        (actionId === 'alley:extinguish' && scene?.alleyEvent?.resolved && !previous?.alleyEvent?.resolved)
      ? [award('fire-watch', key)] : []),
  ];
}
