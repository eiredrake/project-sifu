import { useState, type ReactElement } from 'react';
import type { ModuleLibrary } from './useModuleLibrary';

/**
 * Installs packages from a trusted download link or a local file.
 * @param props - The installed-module library.
 * @returns The store's browse panel.
 */
export function ModuleStore({ library, runMenuAction }: {
  readonly library: ModuleLibrary;
  readonly runMenuAction: (action: () => void) => void;
}): ReactElement {
  const [browse, setBrowse] = useState(false);
  if (!browse) {
    return <button type="button" onClick={() => setBrowse(true)}>Browse Modules</button>;
  }
  return (
    <div className="module-list">
      <button type="button" onClick={() => setBrowse(false)}>Back to Module Store</button>
      <h3>Browse Modules</h3>
      <p>Install from a package link or a local file. Only install packages you trust.</p>
      <form className="module-list" onSubmit={(event) => {
        event.preventDefault();
        const link = String(new FormData(event.currentTarget).get('package-url') ?? '');
        runMenuAction(() => { void library.install(async () => {
          const url = new URL(link);
          if (url.protocol !== 'https:' || url.username || url.password) {
            throw new TypeError('Enter a trusted HTTPS package link.');
          }
          const response = await fetch(url, { credentials: 'omit', redirect: 'error' });
          if (!response.ok) throw new Error(`Package download failed (${response.status}).`);
          return response.json();
        }); });
      }}>
        <label>Package URL <input type="url" name="package-url" required /></label>
        <button type="submit" disabled={library.isBusy}>Download and install</button>
      </form>
      <label className="package-input">
        Install local package
        <input type="file" accept=".json,application/json" disabled={library.isBusy} onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = '';
          if (file) runMenuAction(() => { void library.install(async () => JSON.parse(await file.text())); });
        }} />
      </label>
      {library.notice && <p role="status">{library.notice}</p>}
    </div>
  );
}
