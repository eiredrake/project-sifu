export type Communication = {
  readonly channel: 'radio' | 'cellphone';
  readonly sender: string;
  readonly message: string;
};

export type Mission = {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly status: 'offered' | 'deferred' | 'accepted' | 'declined' | 'complete' | 'expired';
  readonly objectives: readonly {
    readonly id: string;
    readonly label: string;
    readonly complete: boolean;
    readonly optional?: boolean;
    readonly alternativeGroup?: string;
  }[];
  readonly communication?: Communication;
  readonly actions?: readonly { readonly id: string; readonly label: string }[];
};
