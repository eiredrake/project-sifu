import type { InventoryRow } from './gameViews';
import type { RatingModel } from './controls/rating/ratingModel';

/** An action the module exposes on the current form page. */
export type ModuleFormAction = {
  readonly id: string;
  readonly label: string;
  readonly disabled?: boolean;
  readonly icon?: 'gold-exclamation';
  readonly confirmation?: { readonly message: string; readonly accept: string; readonly cancel: string };
};

/** A module-owned toggle and its read-only details. */
export type ModuleTraitChoice = {
  readonly id: string;
  readonly label: string;
  readonly description: string;
  readonly points: string;
  readonly selected: boolean;
  readonly unavailable?: string;
  readonly actionId: string;
  readonly actionLabel?: string;
};

export type ModuleFormControls = {
  readonly message?: string;
  readonly back?: ModuleFormAction;
  readonly next?: Omit<ModuleFormAction, 'label' | 'icon'>;
  readonly primary?: ModuleFormAction;
  readonly auxiliary?: ModuleFormAction;
};

/** A form authored by the module and rendered by the host. */
export type ModuleForm = {
  readonly layout?: 'columns';
  readonly primaryPlacement?: 'tabs';
  /** Presents a draft title and a numeric counter above tabbed panels. */
  readonly header?: { readonly titleField: string; readonly counterField: string; readonly nameAction?: ModuleFormAction };
  /** Ordered panels. Fields omitted from panel rows stay visible above every panel. */
  readonly panels?: readonly {
    readonly title: string;
    readonly layout?: 'rating-list' | 'split' | 'character-images';
    readonly rows: readonly (readonly string[])[];
  }[];
  readonly presentation?: 'prompt';
  readonly promptIcon?: 'speech';
  readonly image?: { readonly source: string; readonly alt: string };
  readonly id: string;
  readonly title: string;
  readonly submitLabel: string;
  readonly fields: readonly (
    | { readonly id: string; readonly label: string; readonly kind: 'text'; readonly value: string; readonly optional?: boolean; readonly multiline?: boolean; readonly replaceDraft?: boolean }
    | { readonly id: string; readonly label: string; readonly kind: 'file'; readonly accept?: string }
    | { readonly id: string; readonly label: string; readonly kind: 'inventory-list';
        readonly rows: readonly InventoryRow[];
        readonly counter: { readonly primary: string; readonly secondary: string } }
    | { readonly id: string; readonly label: string; readonly kind: 'trait-list';
        readonly items: readonly ModuleTraitChoice[] }
    | { readonly id: string; readonly label: string; readonly kind: 'choice-select';
        readonly selected: string; readonly options: readonly {
          readonly label: string; readonly description: string; readonly preview: string; readonly actionId: string;
        }[] }
    | { readonly id: string; readonly label: string; readonly kind: 'choice';
        readonly description: string; readonly preview: string; readonly action: ModuleFormAction }
    | { readonly id: string; readonly label: string; readonly kind: 'display'; readonly value: string | number; readonly items?: readonly string[]; readonly rating?: RatingModel }
  )[];
};
