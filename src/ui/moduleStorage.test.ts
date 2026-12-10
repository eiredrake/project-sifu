import { expect, test } from 'vitest';
import { parseManifest } from './moduleStorage';

const manifest = {
  id: 'test-package', name: ' Test Package ', version: '1.0.0', entryPoint: 'entry.mjs',
};

/** Validates a portable package manifest without requiring browser storage. */
function validatesManifest(): void {
  expect(parseManifest(manifest)).toEqual({ ...manifest, name: 'Test Package' });
  expect(() => parseManifest({ ...manifest, id: '../test-package' })).toThrow(TypeError);
  expect(() => parseManifest({ ...manifest, entryPoint: '../entry.mjs' })).toThrow(TypeError);
  expect(() => parseManifest({ ...manifest, name: '' })).toThrow(TypeError);
  expect(() => parseManifest({ ...manifest, version: 'latest' })).toThrow(TypeError);
}

test('validates module IDs, names, versions, and entry point filenames', validatesManifest);
