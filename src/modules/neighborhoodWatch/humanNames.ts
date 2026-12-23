import { createNameRegistry, formatName, type NameEntry, type RegisterNameProfile } from '../../engine/naming';
import masculineCsv from './npc-masculine-given-names.csv?raw';
import feminineCsv from './npc-feminine-given-names.csv?raw';
import surnameCsv from './npc-surnames.csv?raw';

const scope = 'neighborhood-watch';
const profiles = [
  { id: 'english-modern', label: 'Modern English', weight: 40, order: ['given', 'surname'] },
  { id: 'spanish-modern', label: 'Modern Spanish', weight: 20, order: ['given', 'surname'] },
  { id: 'portuguese-modern', label: 'Modern Portuguese', weight: 15, order: ['given', 'surname'] },
  { id: 'french-modern', label: 'Modern French', weight: 15, order: ['given', 'surname'] },
  { id: 'vietnamese-modern', label: 'Modern Vietnamese', weight: 10, order: ['surname', 'given'] },
] as const;

type Row = { readonly name: string; readonly form: 'single' | 'compound' };

/** Validates the bundled unquoted, three-column name files before registration. */
export function readNameCsv(csv: string): ReadonlyMap<string, readonly Row[]> {
  const [header, ...lines] = csv.replace(/^\uFEFF/, '').trimEnd().split(/\r?\n/);
  if (header !== 'profile_id,name,form') throw new Error('Invalid name CSV header.');
  const groups = new Map<string, Row[]>();
  const seen = new Set<string>();
  for (const [index, line] of lines.entries()) {
    const [id, name, form, ...extra] = line.split(',');
    if (!profiles.some((profile) => profile.id === id) || !name?.trim() || name !== name.trim() ||
        name.includes('"') || extra.length || (form !== 'single' && form !== 'compound') || seen.has(id + ':' + name)) {
      throw new Error('Invalid name CSV row ' + (index + 2) + '.');
    }
    seen.add(id + ':' + name);
    const rows = groups.get(id) ?? [];
    rows.push({ name, form });
    groups.set(id, rows);
  }
  if (groups.size !== profiles.length) throw new Error('Name CSV is missing a modern human profile.');
  return groups;
}

const masculine = readNameCsv(masculineCsv);
const feminine = readNameCsv(feminineCsv);
const surnames = readNameCsv(surnameCsv);

/** Gives single names 85% of the weight when both forms are present. */
function weighted(rows: readonly Row[]): readonly NameEntry[] {
  const singles = rows.filter(({ form }) => form === 'single').length;
  const compounds = rows.length - singles;
  return rows.map(({ name, form }) => ({ name, weight: !singles || !compounds ? 1
    : form === 'single' ? .85 / singles : .15 / compounds }));
}

export function registerHumanNames(register: RegisterNameProfile): void {
  for (const { id, label, order } of profiles) {
    const male = masculine.get(id)!;
    const female = feminine.get(id)!;
    const both = [...new Map([...male, ...female].map((row) => [row.name, row])).values()];
    register({ id, label, order, shared: { surname: weighted(surnames.get(id)!) },
      styles: { masculine: { given: weighted(male) }, feminine: { given: weighted(female) },
        ungendered: { given: weighted(both) } } });
  }
}

const names = createNameRegistry();
registerHumanNames((profile) => names.registerNameProfile(scope, profile));

/** Draws from one compatible profile, avoiding saved names for up to twelve tries. */
export function modernHumanName(used: ReadonlySet<string> = new Set(), random = Math.random): string {
  let name = '';
  for (let attempt = 0; attempt < 12; attempt++) {
    let roll = random() * 100;
    const profile = profiles.find(({ weight }) => (roll -= weight) < 0) ?? profiles.at(-1)!;
    name = formatName(names.generateName(scope + ':' + profile.id, 'ungendered', random));
    if (!used.has(name.normalize('NFC').toLocaleLowerCase())) break;
  }
  return name;
}
