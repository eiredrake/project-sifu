/** Identifies the destination and the image it contained when the editor opened. */
export type CharacterImageTarget =
  | { readonly kind: 'icon' | 'image'; readonly previous?: string }
  | { readonly kind: 'gallery'; readonly index?: number; readonly previous?: string };

/** Distinguishes portable or linked images from legacy text icons. */
export function isImageReference(source: string): boolean {
  return /^(?:data:image\/|https?:\/\/|\/|\.\.?\/)/i.test(source);
}

const maxImageLength = 350_000;
const maxGalleryLength = 1_400_000;

/** Checks one portable image reference against character save limits. */
export function isPortableCharacterImage(image: unknown): image is string {
  return typeof image === 'string' && image.length <= maxImageLength &&
    /^data:image\/(?:png|jpeg|webp|gif);base64,[a-z0-9+/]+={0,2}$/i.test(image);
}

/** Accepts a bounded gallery of portable raster data URLs suitable for a saved character. */
export function isCharacterGallery(value: unknown): value is readonly string[] {
  return Array.isArray(value) && value.length <= 12 &&
    value.every(isPortableCharacterImage) &&
    value.reduce((total, image: string) => total + image.length, 0) <= maxGalleryLength;
}
