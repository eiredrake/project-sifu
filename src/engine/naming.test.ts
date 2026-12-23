import { expect, test } from 'vitest';
import { formatName, generateName, listNameProfiles, loadNameProfiles, type NameProfile } from './naming';

test('a module-owned JSON profile registers offline and disappears on unload', () => {
  const alien: NameProfile = JSON.parse('{"id":"deep-space","label":"Deep Space","order":["given"],"styles":{"ungendered":{"given":["Élar"]}},"fallback":{"feminine":"ungendered"}}');
  const install = () => loadNameProfiles('invaders', (register) => register(alien));
  const release = install();
  try {
    expect(listNameProfiles()).toContainEqual({ id: 'invaders:deep-space', label: 'Deep Space',
      styles: ['ungendered'], fallback: { feminine: 'ungendered' } });
    expect(generateName('invaders:deep-space', 'feminine')).toEqual({ order: ['given'], parts: { given: 'Élar' } });
    expect(() => generateName('invaders:deep-space', 'masculine')).toThrow('does not support');
    expect(install).toThrow('Duplicate name profile');
    const saved = JSON.parse(JSON.stringify({ name: formatName(generateName('invaders:deep-space', 'ungendered')) }));
    release();
    expect(() => generateName('invaders:deep-space', 'ungendered')).toThrow('Unknown name profile');
    expect(saved.name).toBe('Élar');
    const reload = install();
    expect(formatName(generateName('invaders:deep-space', 'ungendered'))).toBe(saved.name);
    reload();
  } finally {
    release();
  }
  expect(() => loadNameProfiles('invaders', (register) => register({
    ...alien, styles: { ungendered: { given: [''] } },
  }))).toThrow('Invalid name list');
});
