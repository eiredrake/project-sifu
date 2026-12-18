import { isImageReference } from '../../characterImages';

export type NarrationBlock =
  | { readonly kind: 'text'; readonly text: string; readonly align?: 'start' | 'justify' }
  | { readonly kind: 'image'; readonly source: string; readonly alt: string };

type NarrationPage = readonly NarrationBlock[];
export const narrationStyleKeys = [
  'background', 'color', 'border', 'font', 'fontSize', 'pageBackground', 'controlBackground', 'controlColor',
] as const;

export type Narration = {
  readonly title: string;
  readonly theme?: Partial<Record<typeof narrationStyleKeys[number], string>>;
} & (
  | { readonly mode: 'scroll'; readonly blocks: NarrationPage }
  | { readonly mode: 'slideshow'; readonly pages: readonly NarrationPage[] }
  | { readonly mode: 'book'; readonly pages: readonly NarrationPage[]; readonly cover?: NarrationPage }
);

/** Checks a module-authored reader document before opening it. */
export function isNarration(value: unknown): value is Narration {
  if (!value || typeof value !== 'object') return false;
  const document = value as Partial<Narration>;
  if (typeof document.title !== 'string' || !document.title.trim()) return false;
  if (document.theme !== undefined && (!document.theme || typeof document.theme !== 'object' ||
      !Object.entries(document.theme).every(([key, style]) =>
        narrationStyleKeys.some((allowed) => allowed === key) && typeof style === 'string'))) return false;
  /** Validates one ordered set of text and accessible images. */
  function isPage(page: unknown): page is NarrationPage {
    return Array.isArray(page) && page.length > 0 && page.every((block: unknown) => {
      if (!block || typeof block !== 'object') return false;
      const item = block as Partial<NarrationBlock>;
      if (item.kind === 'text') return typeof item.text === 'string' && !!item.text.trim() &&
        (item.align === undefined || item.align === 'start' || item.align === 'justify');
      return item.kind === 'image' && typeof item.source === 'string' && isImageReference(item.source) &&
        typeof item.alt === 'string';
    });
  }
  if (document.mode === 'scroll') return isPage(document.blocks);
  if (document.mode !== 'slideshow' && document.mode !== 'book') return false;
  return Array.isArray(document.pages) && document.pages.length > 0 && document.pages.every(isPage) &&
    (document.mode !== 'book' || document.cover === undefined || isPage(document.cover));
}

/** Computes the visible page window, keeping an optional cover on its own. */
export function narrationRange(index: number, count: number, spread: boolean, cover: boolean) {
  const offset = Number(cover);
  const start = !spread || index < offset ? index : offset + Math.floor((index - offset) / 2) * 2;
  return { start, end: Math.min(count, start + (spread && start >= offset ? 2 : 1)) };
}
