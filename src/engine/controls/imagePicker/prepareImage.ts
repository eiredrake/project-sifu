const storableMime = /^image\/(png|jpeg|webp|gif)$/i;
const maxSourceBytes = 25_000_000;
const maxStoredBytes = 260_000;

/** Reads a browser-owned blob as a portable save reference. */
function toDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => typeof reader.result === 'string'
      ? resolve(reader.result) : reject(new Error('Could not read the image.'));
    reader.onerror = () => reject(new Error('Could not read the image.'));
    reader.readAsDataURL(blob);
  });
}

/** Decodes a snapshot and fits oversized still images to the target without cropping. */
export async function prepareImage(file: File, maxWidth: number, maxHeight: number): Promise<string> {
  if (file.size === 0 || file.size > maxSourceBytes) {
    throw new RangeError('Choose a nonempty image no larger than 25 MB.');
  }
  const snapshot = new Blob([await file.arrayBuffer()], { type: file.type });
  const url = URL.createObjectURL(snapshot);
  try {
    const image = new Image();
    image.src = url;
    try {
      await image.decode();
      if (!image.naturalWidth || !image.naturalHeight) throw new Error('Empty image.');
    } catch {
      throw new Error('This file could not be opened as an image.');
    }

    if (storableMime.test(snapshot.type) && snapshot.size <= maxStoredBytes) return toDataUrl(snapshot);
    if (snapshot.type === 'image/gif') throw new RangeError('Choose a GIF no larger than 260 KB.');

    const scale = Math.min(maxWidth / image.naturalWidth, maxHeight / image.naturalHeight, 1);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Could not prepare the image.');
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.84, 0.65, 0.45]) {
      const result = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/webp', quality));
      if (result && result.size <= maxStoredBytes) return toDataUrl(result);
    }
    throw new RangeError('Choose a smaller image to fit the character save.');
  } finally {
    URL.revokeObjectURL(url);
  }
}
