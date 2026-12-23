import { useEffect, useState } from 'react';
import { ImageDialog } from '../engine/controls/imagePicker/ImagePickerView';
import type { GameModule } from '../engine/gameModule';
import type { ModuleForm } from '../engine/moduleForm';
import { performAction } from '../engine/session';
import type { SavedGame } from './gameSaves';
import { DiscoveredMap } from './LiveMapLayout';
import { loadModule } from './moduleStorage';
import { TextPrompt } from './TextPrompt';
import type { ModuleLibrary } from './useModuleLibrary';
import './characterSheetDialog.css';

/** Opens the module map independently of the hamburger and pinned gameplay map. */
export function GameMapDialog({ game, library, onClose }: {
  game: SavedGame; library: ModuleLibrary; onClose: () => void;
}) {
  const [loaded, setLoaded] = useState<GameModule>();
  const [error, setError] = useState('');
  const [prompt, setPrompt] = useState<ModuleForm>();
  const active = library.opened?.gameId === game.id ? library.opened.gameModule : undefined;
  const gameModule = active ?? loaded;
  useEffect(() => {
    if (active) return;
    let current = true;
    void loadModule(game.moduleId).then(({ gameModule }) => {
      if (current) setLoaded(gameModule);
    }).catch((cause: unknown) => {
      if (current) setError(cause instanceof Error ? cause.message : 'Could not open the map.');
    });
    return () => { current = false; };
  }, [active, game.moduleId]);
  let view;
  let viewError = error;
  try {
    view = gameModule?.gameViews?.map(game.snapshot.state);
  } catch (cause) {
    viewError = cause instanceof Error ? cause.message : 'Could not display the map.';
  }
  return <ImageDialog showClose title="Map" className="character-sheet-dialog" onClose={onClose}>
    <div className="character-sheet-scroll">
      {viewError && <p role="alert">{viewError}</p>}
      <DiscoveredMap view={view} disabled={library.isBusy} onEdit={(itemId) => {
        if (!gameModule) return;
        try {
          const event = performAction(game.snapshot.state, itemId, 'edit', gameModule).events.find(
            (entry) => entry.type === 'formRequested');
          if (event?.form.presentation === 'prompt') setPrompt(event.form);
        } catch (cause) {
          setError(cause instanceof Error ? cause.message : 'Could not edit the map.');
        }
      }} />
    </div>
    {prompt && <TextPrompt form={prompt} error={library.notice} disabled={library.isBusy}
      onCancel={() => setPrompt(undefined)} onSave={(data) => {
        const fields = Object.fromEntries([...data].map(([key, value]) => [key, String(value)]));
        void library.submitViewPrompt(game, prompt.id, fields).then((saved) => {
          if (saved) setPrompt(undefined);
        });
      }} />}
  </ImageDialog>;
}
