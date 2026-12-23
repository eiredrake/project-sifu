export const nameStyles = ['masculine', 'feminine', 'ungendered'] as const;
export type NameStyle = typeof nameStyles[number];
export type NameEntry = string | { readonly name: string; readonly weight: number };
type Parts = Readonly<Record<string, readonly NameEntry[]>>;

export type NameProfile = {
  readonly id: string;
  readonly label: string;
  readonly order: readonly string[];
  readonly styles: Partial<Readonly<Record<NameStyle, Parts>>>;
  readonly shared?: Parts;
  readonly fallback?: Partial<Readonly<Record<NameStyle, NameStyle>>>;
};

export type GeneratedName = {
  readonly parts: Readonly<Record<string, string>>;
  readonly order: readonly string[];
};

export type RegisterNameProfile = (profile: NameProfile) => void;

/** Creates an offline name registry with explicit module ownership. */
export function createNameRegistry() {
  const profiles = new Map<string, { scope: string; profile: NameProfile }>();
  return {
    registerNameProfile(scope: string, profile: NameProfile): void {
      const validId = (value: string) => /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value);
      const id = scope + ':' + profile.id;
      if (profiles.has(id)) throw new Error('Duplicate name profile: ' + id);
      const supported = Object.keys(profile.styles);
      if (!validId(scope) || !validId(profile.id) || !profile.label.trim() ||
          !profile.order.length || !profile.order.every(validId) ||
          new Set(profile.order).size !== profile.order.length || !supported.length ||
          supported.some((style) => !nameStyles.includes(style as NameStyle)) ||
          Object.entries(profile.fallback ?? {}).some(([style, target]) =>
            !nameStyles.includes(style as NameStyle) || supported.includes(style) || !supported.includes(target))) {
        throw new TypeError('Invalid name profile: ' + id);
      }
      for (const parts of [...Object.values(profile.styles), profile.shared ?? {}]) {
        for (const [part, list] of Object.entries(parts)) {
          const names = Array.isArray(list) ? list.map((entry: NameEntry) =>
            typeof entry === 'string' ? entry : entry?.name) : [];
          if (!profile.order.includes(part) || !names.length || new Set(names).size !== names.length ||
              names.some((name) => typeof name !== 'string' || !name.trim() || name !== name.trim() || /[\r\n]/.test(name)) ||
              list.some((entry) => typeof entry !== 'string' && (!Number.isFinite(entry.weight) || entry.weight <= 0))) {
            throw new TypeError('Invalid name list: ' + id + ' / ' + part);
          }
        }
      }
      if (Object.values(profile.styles).some((parts) => !Object.keys({ ...profile.shared, ...parts }).length)) {
        throw new TypeError('Name profile has an empty style: ' + id);
      }
      profiles.set(id, { scope, profile: structuredClone(profile) });
    },

    unregisterNameProfiles(scope: string): void {
      for (const [id, entry] of profiles) if (entry.scope === scope) profiles.delete(id);
    },

    listNameProfiles() {
      return [...profiles].map(([id, { profile }]) => ({ id, label: profile.label,
        styles: nameStyles.filter((style) => Object.hasOwn(profile.styles, style)),
        fallback: { ...profile.fallback } }));
    },

    generateName(id: string, style: NameStyle, random = Math.random): GeneratedName {
      const profile = profiles.get(id)?.profile;
      if (!profile) throw new Error('Unknown name profile: ' + id);
      if (!nameStyles.includes(style)) throw new Error('Unknown name style: ' + style);
      const selected = profile.styles[style] ?? profile.styles[profile.fallback?.[style] as NameStyle];
      if (!selected) throw new Error('Name profile does not support ' + style + ': ' + id);
      const lists = { ...profile.shared, ...selected };
      return { order: [...profile.order], parts: Object.fromEntries(profile.order.flatMap((part) => {
        const entries = lists[part];
        if (!entries) return [];
        const weight = (value: NameEntry) => typeof value === 'string' ? 1 : value.weight;
        let roll = random() * entries.reduce((sum, entry) => sum + weight(entry), 0);
        const choice = entries.find((entry) => (roll -= weight(entry)) < 0) ?? entries.at(-1)!;
        return [[part, typeof choice === 'string' ? choice : choice.name]];
      })) };
    },
  };
}

export const { listNameProfiles, generateName, registerNameProfile, unregisterNameProfiles } = createNameRegistry();

export function formatName(name: GeneratedName): string {
  return name.order.map((part) => name.parts[part]).filter(Boolean).join(' ');
}

/** Registers the active module's profiles and returns its unload cleanup. */
export type NameLookup = {
  readonly listNameProfiles: typeof listNameProfiles;
  readonly generateName: typeof generateName;
};
export type RegisterModuleNames = (add: RegisterNameProfile, lookup: NameLookup) => void;

export function loadNameProfiles(scope: string, register: RegisterModuleNames): () => void {
  const pending: NameProfile[] = [];
  const validation = createNameRegistry();
  register((profile) => {
    validation.registerNameProfile(scope, profile);
    pending.push(profile);
  }, { listNameProfiles, generateName });
  const existing = new Set(listNameProfiles().map(({ id }) => id));
  for (const profile of pending) {
    const id = scope + ':' + profile.id;
    if (existing.has(id)) throw new Error('Duplicate name profile: ' + id);
  }
  for (const profile of pending) registerNameProfile(scope, profile);
  return () => unregisterNameProfiles(scope);
}
