const maxImageLength = 350_000;
const maxGalleryLength = 1_400_000;

/** Accepts a bounded gallery of portable raster data URLs suitable for a saved character. */
export function isCharacterGallery(value: unknown): value is readonly string[] {
  return Array.isArray(value) && value.length <= 12 &&
    value.every((image: unknown) => typeof image === 'string' && image.length <= maxImageLength &&
      /^data:image\/(?:png|jpeg|webp|gif);base64,[a-z0-9+/]+={0,2}$/i.test(image)) &&
    value.reduce((total, image: string) => total + image.length, 0) <= maxGalleryLength;
}
