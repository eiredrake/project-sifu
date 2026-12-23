/** Module-owned presentation and the optional goal used for automatic awards. */
export type Achievement = {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly shortDescription?: string;
  readonly target?: number;
  readonly hidden?: boolean;
  readonly showProgress?: boolean;
  readonly artwork?: { readonly src: string; readonly alt: string };
  readonly celebration?: { readonly text?: string; readonly sound?: string;
    readonly accent?: string; readonly background?: string };
};

export type AchievementCatalog = {
  readonly scope: string;
  readonly title?: string;
  readonly unlockTitle?: string;
  readonly unlockStyle?: 'banner';
  readonly entries: readonly Achievement[];
};

export type AchievementRecord = {
  readonly progress: number;
  readonly earned?: boolean;
  readonly unlockDate?: string;
  readonly shortDescription?: string;
  readonly credited: readonly string[];
};
export type AchievementHistory = Readonly<Record<string, AchievementRecord>>;

export type AchievementUpdate = {
  readonly type: 'updateAchievement';
  readonly id: string;
  /** Stable domain event ID, reused if the same qualifying event is replayed. */
  readonly eventId: string;
  readonly change: { readonly kind: 'set' | 'increment'; readonly value: number } | { readonly kind: 'award' };
};

/** Checks module registration before exposing it in the shared menu. */
export function validAchievementCatalog(catalog: AchievementCatalog): boolean {
  if (!catalog || !Array.isArray(catalog.entries) || typeof catalog.scope !== 'string' || !catalog.scope.trim()) return false;
  if ([catalog.title, catalog.unlockTitle].some((label) =>
    label !== undefined && (typeof label !== 'string' || !label.trim())) ||
    (catalog.unlockStyle !== undefined && catalog.unlockStyle !== 'banner')) return false;
  const ids = new Set<string>();
  for (const entry of catalog.entries) {
    if (!entry || typeof entry.id !== 'string' || !entry.id.trim() || ids.has(entry.id) ||
        typeof entry.name !== 'string' || !entry.name.trim() || typeof entry.description !== 'string' ||
        (entry.shortDescription !== undefined && typeof entry.shortDescription !== 'string') ||
        (entry.hidden !== undefined && typeof entry.hidden !== 'boolean') ||
        (entry.showProgress !== undefined && typeof entry.showProgress !== 'boolean') ||
        (entry.target !== undefined && (!Number.isSafeInteger(entry.target) || entry.target < 1)) ||
        (entry.artwork !== undefined && (typeof entry.artwork?.src !== 'string' || !entry.artwork.src.trim() ||
          typeof entry.artwork.alt !== 'string' || !entry.artwork.alt.trim())) ||
        (entry.celebration !== undefined && (!entry.celebration ||
          [entry.celebration.text, entry.celebration.sound, entry.celebration.accent, entry.celebration.background]
            .some((value) => value !== undefined && typeof value !== 'string')))) return false;
    ids.add(entry.id);
  }
  return true;
}

export function achievementKey(catalog: AchievementCatalog, id: string): string {
  return JSON.stringify([catalog.scope, id]);
}

/** Older records can indicate an award through an explicit flag or a reached target. */
export function isAchievementEarned(entry: Achievement, record?: AchievementRecord): boolean {
  return Boolean(record && (record.earned || record.unlockDate ||
    (entry.target !== undefined && record.progress >= entry.target)));
}

/** Credits one gameplay event and reports the newly awarded definition, if any. */
export function updateAchievement(catalog: AchievementCatalog | undefined,
  history: AchievementHistory = {}, request: AchievementUpdate, date: () => string = () => new Date().toISOString()) {
  const definition = catalog?.entries.find(({ id }) => id === request.id);
  if (!catalog || !definition || !request.eventId.trim()) throw new Error('Invalid achievement update.');
  const key = achievementKey(catalog, request.id);
  const previous = history[key] ?? { progress: 0, credited: [] };
  if (isAchievementEarned(definition, previous) || previous.credited.includes(request.eventId)) return { history };
  const { change } = request;
  const value = change.kind === 'award' ? definition.target ?? previous.progress : change.value;
  const progress = change.kind === 'increment' ? previous.progress + value : value;
  if (!Number.isSafeInteger(value) || value < 0 || !Number.isSafeInteger(progress) ||
      (definition.target !== undefined && (!Number.isSafeInteger(definition.target) || definition.target < 1))) {
    throw new RangeError('Invalid achievement progress.');
  }
  const earned = change.kind === 'award' || (definition.target !== undefined && progress >= definition.target);
  const record: AchievementRecord = { progress: Math.min(progress, definition.target ?? progress),
    credited: [...previous.credited, request.eventId], ...(earned ? { earned: true, unlockDate: date(),
      ...(definition.shortDescription !== undefined ? { shortDescription: definition.shortDescription } : {}),
    } : {}) };
  return { history: { ...history, [key]: record }, unlocked: earned ? definition : undefined };
}

export function validAchievementHistory(value: unknown): boolean {
  if (value === undefined) return true;
  return Boolean(value && typeof value === 'object' && !Array.isArray(value) &&
    Object.values(value).every((entry) => entry && typeof entry === 'object' &&
      Number.isSafeInteger(entry.progress) && entry.progress >= 0 &&
      Array.isArray(entry.credited) && entry.credited.every((id: unknown) => typeof id === 'string' && id.trim()) &&
      new Set(entry.credited).size === entry.credited.length &&
      (entry.earned === undefined || typeof entry.earned === 'boolean') &&
      (entry.shortDescription === undefined || typeof entry.shortDescription === 'string') &&
      (entry.unlockDate === undefined || (typeof entry.unlockDate === 'string' && Number.isFinite(Date.parse(entry.unlockDate))))));
}
