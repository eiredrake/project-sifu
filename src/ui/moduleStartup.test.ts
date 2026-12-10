import { expect, test, vi } from 'vitest';
import { getStartupTarget } from './moduleStartup';

const installedIds = ['neighborhood-watch', 'discovery-test'];

/** Verifies fresh startup and both forms of legacy startup selection. */
function selectsDefault(): void {
  const getItem = vi.fn<() => string | null>().mockReturnValue(null);
  vi.stubGlobal('window', { localStorage: { getItem } });
  try {
    expect(getStartupTarget('last-used', installedIds)).toBe('neighborhood-watch');
    getItem.mockReturnValue('storeroom-demo');
    expect(getStartupTarget('last-used', installedIds)).toBe('neighborhood-watch');
    expect(getStartupTarget('module:storeroom-demo', installedIds)).toBe('neighborhood-watch');
    getItem.mockReturnValue('discovery-test');
    expect(getStartupTarget('last-used', installedIds)).toBe('discovery-test');
  } finally {
    vi.unstubAllGlobals();
  }
}

/** Verifies that explicit startup choices are honored. */
function respectsStartupChoice(): void {
  expect(getStartupTarget('picker', installedIds)).toBeNull();
  expect(getStartupTarget('module:discovery-test', installedIds)).toBe('discovery-test');
  expect(getStartupTarget('module:missing', installedIds)).toBe('missing');
  expect(getStartupTarget('module:storeroom-demo', [...installedIds, 'storeroom-demo']))
    .toBe('storeroom-demo');
}

test('defaults fresh and retired-demo startup to Neighborhood Watch', selectsDefault);
test('respects the picker and other named startup choices', respectsStartupChoice);
