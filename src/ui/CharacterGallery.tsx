import { useState } from 'react';
import { isCharacterGallery } from '../engine/characterImages';

/** Reads an uploaded image as a portable source string. */
function readImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => typeof reader.result === 'string'
      ? resolve(reader.result) : reject(new Error('Could not read the image.'));
    reader.onerror = () => reject(new Error('Could not read the image.'));
    reader.readAsDataURL(file);
  });
}

/** Lets players add, view and remove images without changing their primary portrait. */
export function CharacterGallery({ images, disabled, onSave }: {
  images: readonly string[];
  disabled: boolean;
  onSave: (gallery: readonly string[]) => Promise<boolean>;
}) {
  const [viewed, setViewed] = useState<number>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const blocked = busy || disabled;
  return <div className="character-gallery">
    <label>Add images <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" multiple
      disabled={blocked} onChange={(event) => {
        const files = Array.from(event.currentTarget.files ?? []);
        event.currentTarget.value = '';
        if (!files.length) return;
        setError('');
        if (files.some((file) => file.size > 260_000) || files.length + images.length > 12) {
          setError('Choose up to 12 images, each no larger than 260 KB.');
          return;
        }
        setBusy(true);
        void Promise.all(files.map(readImage)).then(async (added) => {
          const next = [...images, ...added];
          if (!isCharacterGallery(next)) throw new Error('Use PNG, JPEG, WebP or GIF within the gallery size limit.');
          await onSave(next);
        }).catch((reason: unknown) => {
          setError(reason instanceof Error ? reason.message : 'Could not add images.');
        }).finally(() => setBusy(false));
      }} /></label>
    {error && <p role="alert">{error}</p>}
    {!images.length && <p>No gallery images.</p>}
    {viewed !== undefined && images[viewed] && <figure>
      <img src={images[viewed]} alt={`Gallery image ${viewed + 1}`} />
      <button type="button" onClick={() => setViewed(undefined)}>Close image</button>
    </figure>}
    <ul>{images.map((image, index) => <li key={index}>
      <button type="button" aria-label={`View image ${index + 1}`} onClick={() => setViewed(index)}>
        <img src={image} alt="" />
      </button>
      <button type="button" disabled={blocked} aria-label={`Remove image ${index + 1}`} onClick={() => {
        setBusy(true);
        void onSave(images.filter((_, position) => position !== index)).then((ok) => {
          if (ok) setViewed(undefined);
        }).finally(() => setBusy(false));
      }}>Remove</button>
    </li>)}</ul>
  </div>;
}
