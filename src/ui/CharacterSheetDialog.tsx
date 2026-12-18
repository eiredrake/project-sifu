import { useCallback, useEffect, useRef, useState, type ReactElement } from 'react';
import { ImageDialog } from '../engine/controls/imagePicker/ImagePickerView';
import { ToastViewport, type ActiveToast } from '../engine/controls/toast/ToastViewport';
import type { ToastMessage } from '../engine/controls/toast/toast';
import type { GameViews } from '../engine/gameViews';
import type { ModuleForm } from '../engine/moduleForm';
import { CharacterGallery } from './CharacterGallery';
import { InventoryRows } from './InventoryRows';
import { TextPrompt } from './TextPrompt';
import { ModuleFormView } from './ModuleFormView';
import { download } from './download';
import type { SavedGame } from './gameSaves';
import { loadModule } from './moduleStorage';
import type { ModuleLibrary } from './useModuleLibrary';
import './characterSheetDialog.css';

/** Hosts a module-authored character sheet in a scrollable app dialog. */
export function CharacterSheetDialog({ game, library, isRolling, inventoryOnly, onClose }: {
  readonly game: SavedGame;
  readonly library: ModuleLibrary;
  readonly isRolling: boolean;
  readonly inventoryOnly?: boolean;
  readonly onClose: () => void;
}): ReactElement {
  const [views, setViews] = useState<GameViews>();
  const [error, setError] = useState('');
  const [prompt, setPrompt] = useState<ModuleForm>();
  const [toasts, setToasts] = useState<readonly ActiveToast[]>([]);
  const toastId = useRef(0);
  const dismissToast = useCallback((id: number) =>
    setToasts((items) => items.filter((item) => item.id !== id)), []);
  const showToast = (toast: ToastMessage) => {
    const id = ++toastId.current;
    setToasts((items) => [...items.slice(-4), { ...toast, id }]);
  };
  const activeViews = library.opened?.gameId === game.id ? library.opened.gameModule.gameViews : undefined;
  const moduleViews = activeViews ?? views;
  const disabled = isRolling || library.isBusy;
  useEffect(() => {
    if (activeViews) return;
    let current = true;
    void loadModule(game.moduleId).then(({ gameModule }) => {
      if (!current) return;
      if (gameModule.gameViews) setViews(gameModule.gameViews);
      else setError('This game system does not provide a character sheet.');
    }).catch((cause: unknown) => {
      if (current) setError(cause instanceof Error ? cause.message : 'Could not open the character sheet.');
    });
    return () => { current = false; };
  }, [activeViews, game.moduleId]);

  let character: ReturnType<GameViews['character']> | undefined;
  let viewError = error;
  try {
    character = moduleViews?.character(game.snapshot.state);
  } catch (cause) {
    viewError = cause instanceof Error ? cause.message : 'Could not read the character.';
  }

  const form: ModuleForm | undefined = character && {
    id: 'character-sheet', title: 'Character Details', submitLabel: '',
    fields: character.fields.map((field) => ({ ...field, id: field.id ?? field.label, kind: 'display' })),
    panels: character.panels ?? [
      { title: 'Statistics', rows: character.fields.map(({ id, label }) => [id ?? label]) },
      { title: 'Inventory', rows: [] },
      { title: 'Images', layout: 'character-images', rows: [] },
    ],
  } || undefined;

  const actions = character?.actions?.length ? <div className="module-list">
    {character.actions.map(({ id, label, confirmation }) => (
      <button type="button" disabled={disabled} key={id} onClick={() => {
        if (!confirmation || window.confirm(confirmation)) void library.selectViewAction(game, id, setPrompt, showToast);
      }}>{label}</button>
    ))}
  </div> : undefined;
  const inventoryRows = character?.inventoryRows && <InventoryRows rows={character.inventoryRows}
    disabled={disabled} onAction={(id) => { void library.selectViewAction(game, id, setPrompt, showToast); }} />;
  const inventoryFields = character && form?.fields.filter(({ id }) =>
    form.panels?.find(({ title }) => title === (character.actionsPanel ?? 'Inventory'))
      ?.rows.some((row) => row.includes(id)));

  return <ImageDialog title={inventoryOnly ? 'Inventory' : 'Character Sheet'} className="character-sheet-dialog" onClose={onClose}>
    {!inventoryOnly && character?.counter && <output className="module-form-counter character-sheet-counter"
      aria-label={character.counter.description}>
      <strong>{character.counter.value}</strong><span>{character.counter.label}</span>
    </output>}
    <ToastViewport toasts={toasts} onDismiss={dismissToast} />
    <div className="character-sheet-scroll">
      {viewError && <p role="alert">{viewError}</p>}
      {library.notice && <p role="status">{library.notice}</p>}
      {character && form && inventoryOnly ? <>
        <ModuleFormView form={{ ...form, title: 'Carried equipment', panels: undefined,
          fields: inventoryFields ?? [] }} sheet disabled={disabled} onDraft={() => {}}
          onSubmit={async () => {}} onAction={(id) => { void library.selectViewAction(game, id, setPrompt, showToast); }} />
        {inventoryRows ?? actions}
      </> : character && form ? <>
        <form className="character-sheet-name" onSubmit={(event) => {
          event.preventDefault();
          const name = String(new FormData(event.currentTarget).get('name') ?? '');
          void library.renameCharacter(game, name);
        }}>
          <label>Character name <input name="name" key={character.name} defaultValue={character.name} /></label>
          <button type="submit" disabled={disabled}>Save character name</button>
        </form>
        {character.description && <p>{character.description}</p>}
        <ModuleFormView form={form} sheet disabled={disabled} onDraft={() => {}}
          onSubmit={async () => {}} onAction={(id) => { void library.selectViewAction(game, id, setPrompt, showToast); }}
          characterImages={<CharacterGallery icon={character.icon} image={character.image}
            images={character.gallery ?? []} disabled={disabled}
            canEditPrimary={Boolean(moduleViews?.updateCharacterImage)}
            canEditGallery={Boolean(moduleViews?.updateCharacterGallery)}
            onSave={(target, source) => library.saveCharacterImage(game, target, source)} />}
          panelContent={(title) => title === (character.actionsPanel ?? 'Inventory') && (inventoryRows ?? actions)} />
        <button type="button" onClick={() => download('character.json', {
          format: 'sifu.character', version: 1, moduleId: game.moduleId, data: character.data,
        })}>Export Character</button>
      </> : moduleViews && !viewError && <>
        <p>Character creation is still in progress.</p>
        {!inventoryOnly && moduleViews.importCharacter && <label>Import Character
          <input type="file" accept="application/json,.json" disabled={disabled} onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = '';
            if (file) void library.importCharacterFile(game, file);
          }} />
        </label>}
      </>}
    </div>
    {prompt && <TextPrompt form={prompt} disabled={disabled} error={library.notice}
      onCancel={() => setPrompt(undefined)} onSave={(data) => {
        const values = Object.fromEntries([...data].map(([key, value]) => [key, String(value)]));
        void library.submitViewPrompt(game, prompt.id, values).then((saved) => {
          if (saved) setPrompt(undefined);
        });
      }} />}
  </ImageDialog>;
}
