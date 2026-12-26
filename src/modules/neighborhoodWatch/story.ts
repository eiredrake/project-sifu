import type { Mission } from '../../engine/missions';
import { isInterior, locationIds, streetId, underground, type SurfaceId } from './map';
import type { NeighborhoodWatchState } from './state';

export const storyBalance = { escalationExploration: .5, escalationXpSpent: 12, reportXp: 2 };
export const storyStages = ['Initial Crisis', 'Early Clues', 'Discovery', 'Escalation'] as const;
export type StoryStage = typeof storyStages[number];
type ClueSource = 'npc' | 'scene' | 'search';

const clues = [
  { id: 'boundary-sketch', threshold: .15, sources: ['scene', 'search', 'npc'],
    name: 'A map of the barrier',
    text: 'A sketch marks the same impassable wall at every road out. The neighborhood is sealed on all sides.' },
  { id: 'response-record', threshold: .25, sources: ['npc', 'scene', 'search'],
    name: 'The last dispatch',
    text: 'First responders reported interference before their teams disappeared. Reports from different streets place the strongest interference near the same point beneath the neighborhood.' },
  { id: 'maintenance-survey', threshold: .35, sources: ['search', 'npc', 'scene'],
    name: 'The underground survey',
    text: 'A maintenance survey records a pulse traveling out from a sealed underground junction. The first pulse coincides with the appearance of the wall.' },
  { id: 'junction-record', threshold: .45, sources: ['scene', 'npc', 'search'],
    name: 'The junction recording',
    text: 'A dated recording confirms a repeating signal at the junction. Each pulse strengthens the barrier and draws the things in the shadows closer.' },
] as const satisfies readonly { id: string; threshold: number; sources: readonly ClueSource[]; name: string; text: string }[];
type ClueId = typeof clues[number]['id'];
export type StoryState = {
  readonly stage: StoryStage;
  readonly found: Readonly<Partial<Record<ClueId, SurfaceId>>>;
  readonly reports: readonly SurfaceId[];
  readonly tunnelsExplored?: readonly SurfaceId[];
};

export const emptyStory: StoryState = { stage: 'Initial Crisis', found: {}, reports: [] };
export const clueAction = 'story:inspect';
export const reportAction = 'story:report';

/** Validates saved story credit without trusting imported keys or coordinates. */
export function isStoryState(value: unknown): value is StoryState {
  if (!value || typeof value !== 'object') return false;
  const story = value as Partial<StoryState>;
  return Boolean(story.stage && storyStages.includes(story.stage) && story.found &&
    typeof story.found === 'object' && !Array.isArray(story.found) &&
    Object.entries(story.found).every(([id, block]) =>
      clues.some((clue) => clue.id === id) && locationIds.includes(block)) &&
    Array.isArray(story.reports) && story.reports.every((block) => locationIds.includes(block)) &&
    new Set(story.reports).size === story.reports.length &&
    (story.tunnelsExplored === undefined || (Array.isArray(story.tunnelsExplored) &&
      story.tunnelsExplored.every((block) => locationIds.includes(block)) &&
      new Set(story.tunnelsExplored).size === story.tunnelsExplored.length)));
}

/** Measures exploration against the playable street grid. */
export function surfaceExploration(session: NeighborhoodWatchState): number {
  return locationIds.filter((id) => session.discoveredLocations[id]).length / locationIds.length;
}

/** Chooses the stage that the saved clues, exploration, and spending support. */
export function updateStory(session: NeighborhoodWatchState): NeighborhoodWatchState {
  const story = session.story ?? emptyStory;
  const count = Object.keys(story.found).length;
  const ready = surfaceExploration(session) >= storyBalance.escalationExploration &&
    (session.character.fields.xpSpent ?? 0) >= storyBalance.escalationXpSpent;
  const stage = count === clues.length ? ready ? 'Escalation' : 'Discovery'
    : count > 0 ? 'Early Clues' : 'Initial Crisis';
  if (story.stage === stage && session.story) return session;
  return { ...session, story: { ...story, stage } };
}

/** Returns the currently available clue for this interaction, with a street fallback. */
export function availableClue(session: NeighborhoodWatchState, source: ClueSource) {
  const { currentLocationId: room, story = emptyStory } = session;
  const block = streetId(room);
  if (underground(room) || !session.discoveredLocations[block]) return undefined;
  const explored = surfaceExploration(session);
  const foundHere = Object.values(story.found).includes(block);
  if (explored < 1 && foundHere) return undefined;
  return clues.find((clue) => {
    if (story.found[clue.id] || explored < clue.threshold - .05) return false;
    if (source === 'scene' && !isInterior(room) &&
        (explored >= clue.threshold || Math.abs(explored - clue.threshold) < 1e-9)) return true;
    const choices: readonly ClueSource[] = clue.sources;
    const variation = (block.charCodeAt(0) + block.charCodeAt(1)) % choices.length;
    return source === choices[variation];
  });
}

/** Credits an eligible clue once and returns the exact text to show and keep in the journal. */
export function recoverClue(session: NeighborhoodWatchState, source: ClueSource) {
  const clue = availableClue(session, source);
  if (!clue) return undefined;
  const story = session.story ?? emptyStory;
  return { session: { ...session, story: { ...story,
    found: { ...story.found, [clue.id]: streetId(session.currentLocationId) },
  } }, name: clue.name, text: clue.text, message: clue.name + '. ' + clue.text };
}

/** Gives the player a finite, noncombat route to fund the required upgrades. */
export function canFileReport(session: NeighborhoodWatchState): boolean {
  const story = session.story ?? emptyStory;
  const id = session.currentLocationId;
  const tunnels = story.tunnelsExplored ?? [];
  return story.stage === 'Discovery' && underground(id) &&
    Boolean(session.discoveredLocations[id]) && !tunnels.includes(streetId(id)) &&
    tunnels.length + story.reports.length < Math.ceil(storyBalance.escalationXpSpent / storyBalance.reportXp);
}

/** Awards investigation XP once for exploring a revealed underground block. */
export function fileReport(session: NeighborhoodWatchState): NeighborhoodWatchState {
  if (!canFileReport(session)) return session;
  const story = session.story ?? emptyStory;
  return { ...session, story: { ...story, tunnelsExplored: [...(story.tunnelsExplored ?? []), streetId(session.currentLocationId)] },
    character: { ...session.character, fields: { ...session.character.fields,
      xp: (session.character.fields.xp ?? 0) + storyBalance.reportXp,
    } } };
}

/** Shows story progress and recovered evidence in the engine's saved quest journal. */
export function storyJournal(session: NeighborhoodWatchState): readonly Mission[] {
  const story = session.story ?? emptyStory;
  if (!session.isCharacterCreated) return [];
  const objectives = clues.filter(({ id }) => story.found[id]).map(({ id, name, text }) =>
    ({ id, label: name + ' (' + story.found[id] + '): ' + text, complete: true }));
  return [{ id: 'story:crisis', title: 'The Neighborhood Crisis · ' + story.stage,
    description: story.stage === 'Discovery'
      ? 'Explore tunnels, help neighbors, or face encounters to earn XP. Spend ' + storyBalance.escalationXpSpent +
        ' XP on upgrades and reveal half the surface to prepare for Escalation.'
      : 'Investigate local accounts and evidence as you explore the surface.',
    status: story.stage === 'Escalation' ? 'complete' : 'accepted',
    objectives: [...objectives, ...(objectives.length < clues.length ? [{
      id: 'missing', label: objectives.length + ' of ' + clues.length + ' clues recovered', complete: false,
    }] : [])],
  }];
}

/** Supplies Scene Prompt text for a newly reached story stage. */
export function stageMessage(stage: StoryStage): string {
  if (stage === 'Discovery') return 'Discovery. The repeating signal from an underground junction is holding the barrier in place and drawing things toward the neighborhood.';
  if (stage === 'Escalation') return 'Escalation. The signal grows stronger. More dangerous encounters can now appear in unexplored areas.';
  return 'Early Clues. The accounts are starting to fit together. Keep looking for evidence.';
}
