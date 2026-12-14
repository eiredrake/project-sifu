import { ImageControl, ImageViewer } from '../engine/controls/image/image';
import { faEllipsis } from '@fortawesome/free-solid-svg-icons/faEllipsis';
import { faImage } from '@fortawesome/free-solid-svg-icons/faImage';
import { faPlus } from '@fortawesome/free-solid-svg-icons/faPlus';
import { faUser } from '@fortawesome/free-solid-svg-icons/faUser';
import { useEffect, useRef, useState, type ReactElement } from 'react';
import type { CharacterImageTarget } from '../engine/characterImages';
import { isImageReference } from '../engine/characterImages';
import { ImageDialog, ImagePicker, prepareImage } from '../engine/controls/imagePicker/imagePicker';
import { MenuIcon } from './MenuIcon';

type Slot = {
  readonly label: string;
  readonly target: CharacterImageTarget;
  readonly source?: string;
  readonly disabled?: boolean;
  readonly shape: 'icon' | 'portrait' | 'thumb';
};

type Mode = 'view' | 'options' | 'picker';

/** Displays a portable image or a legacy text icon in its assigned slot. */
function SlotImage({ slot }: { readonly slot: Slot }): ReactElement {
  return slot.source && isImageReference(slot.source)
    ? <ImageControl className="character-slot-image" src={slot.source} alt={slot.label} displayOnly />
    : slot.source ? <span className="character-slot-glyph" aria-hidden="true">{slot.source}</span>
      : <MenuIcon definition={slot.shape === 'icon' ? faUser : slot.target.kind === 'gallery' ? faPlus : faImage} />;
}

/** Opens a slot by click, context menu, or stationary touch hold, while leaving scroll native. */
function ImageSlot({ slot, open, disabled }: {
  readonly slot: Slot;
  readonly open: (slot: Slot, mode: Mode, opener: HTMLButtonElement) => void;
  readonly disabled: boolean;
}): ReactElement {
  const press = useRef<{ timer: number; x: number; y: number } | undefined>(undefined);
  const suppressClick = useRef(false);
  const moved = useRef(false);

  /** Cancels a pending hold after moving, releasing or leaving the slot. */
  function cancelHold(): void {
    if (press.current) window.clearTimeout(press.current.timer);
    press.current = undefined;
  }

  useEffect(() => () => window.clearTimeout(press.current?.timer), []);
  return <div className={'character-slot character-slot-' + slot.shape}>
    <button type="button" className="character-slot-face"
      disabled={slot.disabled || (!slot.source && disabled)}
      aria-label={slot.source ? 'View ' + slot.label : slot.label === 'Add Image' ? slot.label : 'Choose ' + slot.label}
      onClick={(event) => {
        if (event.detail && (suppressClick.current || moved.current)) return;
        open(slot, slot.source ? 'view' : 'picker', event.currentTarget);
      }}
      onContextMenu={(event) => {
        if (!slot.source) return;
        event.preventDefault();
        cancelHold();
        if (!moved.current && !suppressClick.current) {
          suppressClick.current = true;
          open(slot, 'options', event.currentTarget);
        }
      }}
      onPointerDown={(event) => {
        cancelHold();
        suppressClick.current = false;
        moved.current = false;
        if (!slot.source || event.pointerType === 'mouse' || !event.isPrimary) return;
        const opener = event.currentTarget;
        press.current = { x: event.clientX, y: event.clientY, timer: window.setTimeout(() => {
          suppressClick.current = true;
          cancelHold();
          open(slot, 'options', opener);
        }, 550) };
      }}
      onPointerMove={(event) => {
        if (press.current && Math.hypot(event.clientX - press.current.x, event.clientY - press.current.y) > 9) {
          moved.current = true;
          cancelHold();
        }
      }}
      onPointerUp={cancelHold}
      onPointerCancel={() => { moved.current = true; cancelHold(); }}
      onPointerLeave={cancelHold}>
      <SlotImage slot={slot} />
      {!slot.source && slot.label === 'Add Image' && <span>{slot.label}</span>}
    </button>
    {slot.source && <button type="button" className="character-slot-options"
      aria-label={'Options for ' + slot.label} aria-haspopup="dialog"
      onClick={(event) => open(slot, 'options', event.currentTarget)}>
      <MenuIcon definition={faEllipsis} />
    </button>}
  </div>;
}

/** Shows and edits the independent character image slots through the existing save library. */
export function CharacterGallery({ icon, image, images, disabled, canEditPrimary, canEditGallery, onSave }: {
  readonly icon?: string;
  readonly image?: string;
  readonly images: readonly string[];
  readonly disabled: boolean;
  readonly canEditPrimary: boolean;
  readonly canEditGallery: boolean;
  readonly onSave: (target: CharacterImageTarget, source?: string) => Promise<boolean>;
}) {
  const [active, setActive] = useState<{ slot: Slot; mode: Mode }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const focusReturn = useRef<HTMLButtonElement | null>(null);

  /** Opens the requested slot and remembers where to return keyboard focus. */
  function open(slot: Slot, mode: Mode, opener: HTMLButtonElement): void {
    focusReturn.current = opener;
    setError('');
    setActive({ slot, mode });
  }

  /** Closes the overlay and restores focus if the opening button still exists. */
  function close(): void {
    setActive(undefined);
    const opener = focusReturn.current;
    queueMicrotask(() => {
      if (opener?.isConnected) opener.focus();
    });
  }

  /** Commits one slot mutation, leaving the current image intact when storage rejects it. */
  async function save(slot: Slot, source?: string): Promise<void> {
    if (!await onSave(slot.target, source)) throw new Error('Could not save the image change.');
    close();
  }

  const iconSlot: Slot = { label: 'Icon', shape: 'icon', source: icon,
    target: { kind: 'icon', previous: icon }, disabled: !icon && !canEditPrimary };
  const portraitSlot: Slot = { label: 'Portrait', shape: 'portrait', source: image,
    target: { kind: 'image', previous: image }, disabled: !image && !canEditPrimary };
  const addSlot: Slot = { label: 'Add Image', shape: 'thumb',
    target: { kind: 'gallery' }, disabled: !canEditGallery || images.length >= 12 };
  const slot = active?.slot;
  const canEdit = slot?.target.kind === 'gallery' ? canEditGallery : canEditPrimary;

  return <div className="character-images">
    <div className="character-primary-images">
      <section><h3>Icon</h3><ImageSlot slot={iconSlot} open={open} disabled={disabled} /></section>
      <section><h3>Portrait</h3><ImageSlot slot={portraitSlot} open={open} disabled={disabled} /></section>
    </div>
    <section className="character-other-images">
      <h3>Other Images</h3>
      <div className="character-image-strip" role="region" aria-label="Other Images gallery" tabIndex={0}>
        {images.map((source, index) => <ImageSlot key={index}
          slot={{ label: 'Gallery image ' + (index + 1), shape: 'thumb', source,
            target: { kind: 'gallery', index, previous: source } }}
          open={open} disabled={disabled} />)}
        <ImageSlot slot={addSlot} open={open} disabled={disabled} />
      </div>
    </section>
    {active?.mode === 'view' && slot?.source && isImageReference(slot.source) &&
      <ImageViewer src={slot.source} alt={slot.label} onClose={close} />}
    {active && slot && !(active.mode === 'view' && slot.source && isImageReference(slot.source)) &&
      <ImageDialog busy={busy} lightDismiss={active.mode === 'view'} onClose={close}
      title={active.mode === 'picker' && slot.source ? 'Replace ' + slot.label : slot.label}>
      {active.mode === 'view' && <SlotImage slot={slot} />}
      {active.mode === 'options' && <div className="image-picker">
        <button type="button" onClick={() => setActive({ slot, mode: 'view' })}>View</button>
        <button type="button" disabled={busy || disabled || !canEdit}
          onClick={() => setActive({ slot, mode: 'picker' })}>Replace</button>
        <button type="button" disabled={busy || disabled || !canEdit} onClick={async () => {
          setError('');
          setBusy(true);
          try {
            await save(slot);
          } catch (reason) {
            setError(reason instanceof Error ? reason.message : 'Could not change the image.');
          } finally {
            setBusy(false);
          }
        }}>{slot.target.kind === 'gallery' ? 'Delete' : 'Clear'}</button>
        {error && <span role="alert">{error}</span>}
      </div>}
      {active.mode === 'picker' && <ImagePicker accept="image/*" disabled={disabled || !canEdit} onBusy={setBusy}
        onSelected={async (file) => {
          const source = slot.shape === 'icon' ? await prepareImage(file, 256, 256)
            : await prepareImage(file, 600, 800);
          await save(slot, source);
        }} />}
    </ImageDialog>}
  </div>;
}
