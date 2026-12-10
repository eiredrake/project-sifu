import { useId, type ReactElement } from 'react';
import type { ModuleManifest } from './moduleStorage';

export type ModulePickerProps = {
  readonly modules: readonly ModuleManifest[];
  readonly activeId: string | null;
  readonly isBusy: boolean;
  readonly onSelect: (id: string) => void;
  readonly onInstall: (file: File) => void;
};

/**
 * Renders installed packages and the local package installation control.
 * @param props - Discovered modules, current selection, and picker callbacks.
 * @returns Shared picker content.
 */
export function ModulePicker({
  modules, activeId, isBusy, onSelect, onInstall,
}: ModulePickerProps): ReactElement {
  const helpId = useId();
  return (
    <>
      {modules.length === 0 && !isBusy && <p>No installed modules found.</p>}
      <div className="module-list" aria-busy={isBusy}>
        {modules.map(({ id, name, version }) => (
          <button
            key={id}
            type="button"
            disabled={isBusy || activeId === id}
            onClick={() => onSelect(id)}
          >
            <strong>{name}</strong> <small>{version}{activeId === id ? ' · Active' : ''}</small>
          </button>
        ))}
      </div>
      <label className="package-input">
        Install local package
        <input
          type="file"
          accept=".json,application/json"
          disabled={isBusy}
          aria-describedby={helpId}
          onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = '';
            if (file) {
              onInstall(file);
            }
          }}
        />
      </label>
      <small id={helpId}>
        Only install packages you trust. They run with the app’s access to this site.
      </small>
    </>
  );
}
