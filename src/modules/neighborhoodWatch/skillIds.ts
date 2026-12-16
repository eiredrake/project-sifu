/** Saves continue to use the original ID for Brawling. */
export const brawlingSkill = 'unarmed';

/** Maps legacy and authored aliases to their saved skill IDs. */
export function canonicalSkillId(id: string): string {
  switch (id.toLowerCase()) {
    case 'brawling':
    case 'martial-fighting':
    case 'martial fighting':
    case 'unarmed': return brawlingSkill;
    case 'blunt':
    case 'clubs': return 'clubs';
    default: return id;
  }
}
