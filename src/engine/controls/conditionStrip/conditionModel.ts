/** The meters and status messages supplied by a game module. */
export type ConditionStripModel = {
  readonly meters: readonly ConditionMeter[];
  readonly needs?: readonly ConditionMeter[];
  readonly badges?: readonly {
    readonly id: string;
    readonly label: string;
    readonly icon: 'bandage' | 'virus' | 'skull' | 'utensils' | 'droplet' | 'moon';
    readonly details?: readonly ConditionDetail[];
  }[];
  readonly statuses?: readonly {
    readonly id: string;
    readonly text: string;
    readonly icon: 'utensils' | 'droplet';
    readonly state?: 'due' | 'warning';
  }[];
};

/** One labeled meter whose direction and values are supplied by the module. */
export type ConditionMeter = {
  readonly id: string;
  readonly label: string;
  readonly icon: 'heart' | 'bolt' | 'mind' | 'utensils' | 'droplet' | 'moon';
  readonly tone: 'red' | 'gold' | 'teal';
  readonly current: number;
  readonly maximum: number;
};

export type ConditionDetail = {
  readonly id: string;
  readonly name: string;
  readonly bodyPart?: string;
  readonly source?: string;
  readonly effect?: string;
  readonly omitEffect?: boolean;
  readonly treatment?: string;
};
