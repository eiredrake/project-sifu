import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchRelease, parseRelease } from './releaseUpdates';

const release = {
  version: '0.1.0',
  buildId: 'distinct-build',
  modules: [{ id: 'neighborhood-watch', version: '1.81.0' }],
};

afterEach(() => vi.unstubAllGlobals());

describe('release metadata', () => {
  it('accepts a build and its bundled modules', () => {
    expect(parseRelease(release)).toEqual(release);
  });

  it('rejects incomplete metadata and duplicate module IDs', () => {
    expect(() => parseRelease({ ...release, buildId: '' })).toThrow(TypeError);
    expect(() => parseRelease({ ...release, modules: [release.modules[0], release.modules[0]] }))
      .toThrow(TypeError);
  });

  it('requests metadata without using the HTTP cache', async () => {
    const fetch = vi.fn().mockResolvedValue(Response.json(release));
    vi.stubGlobal('fetch', fetch);
    await expect(fetchRelease()).resolves.toEqual(release);
    expect(fetch).toHaveBeenCalledWith('/version.json', expect.objectContaining({ cache: 'no-store' }));
  });

  it('reports an HTML fallback as a server configuration error', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('<!doctype html>', {
      headers: { 'Content-Type': 'text/html' },
    })));
    await expect(fetchRelease()).rejects.toThrow('This server did not return JSON for /version.json.');
  });

  it('reports a network endpoint failure instead of treating it as up to date', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 503 })));
    await expect(fetchRelease()).rejects.toThrow('HTTP 503');
  });
});
