export type NarrationPreferences = {
  readonly speed: number;
  readonly showIntroduction: boolean;
};

export const minimumNarrationSpeed = 12;
export const maximumNarrationSpeed = 120;
export const defaultNarrationPreferences: NarrationPreferences = { speed: 36, showIntroduction: true };

/** Validates settings read from storage or received with a game export. */
export function isNarrationPreferences(value: unknown): value is NarrationPreferences {
  if (!value || typeof value !== 'object') return false;
  const { speed, showIntroduction } = value as Partial<NarrationPreferences>;
  return typeof speed === 'number' && Number.isInteger(speed) &&
    speed >= minimumNarrationSpeed && speed <= maximumNarrationSpeed && typeof showIntroduction === 'boolean';
}
