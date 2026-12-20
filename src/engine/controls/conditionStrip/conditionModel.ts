/** The meters and status messages supplied by a game module. */
export type ConditionStripModel = {
  readonly meters: readonly {
    readonly id: string;
    readonly label: string;
    readonly icon: 'heart' | 'bolt' | 'mind';
    readonly tone: 'red' | 'gold' | 'teal';
    readonly current: number;
    readonly maximum: number;
  }[];
  readonly statuses: readonly {
    readonly id: string;
    readonly text: string;
    readonly icon: 'utensils' | 'droplet';
    readonly state?: 'due' | 'warning';
  }[];
};
