/** A transient module notification, with optional scoped theme overrides. */
export type ToastMessage = {
  readonly kind: 'info' | 'success' | 'warning' | 'error';
  readonly message: string;
  readonly presentation?: 'gameplay' | 'scene-result';
  readonly detail?: string;
  readonly portrait?: { readonly name: string; readonly source: string };
  readonly colors?: { readonly accent?: string; readonly surface?: string; readonly text?: string };
};
