import type { ConditionStripModel } from './controls/conditionStrip/conditionModel';
import type { ModuleForm } from './moduleForm';
import type { RatingModel } from './controls/rating/ratingModel';
import type { GameState } from './gameState';
import type { ActionableItem } from './actionableItems';
import type { GridMap } from './controls/mapgrid/mapModel';
import type { Adversary, CharacterProfile, NPC } from './character';

export const inventoryCommands = ['Examine', 'Equip', 'Unequip', 'Use', 'Rename', 'Discard', 'Buy', 'Sell Back'] as const;
export type InventoryCommand = typeof inventoryCommands[number];
export type InventoryRow = {
  readonly id: string;
  readonly name: string;
  readonly quantity: number;
  readonly detail?: string;
  readonly status?: 'Equipped' | 'Worn';
  readonly commands: readonly { readonly kind: InventoryCommand; readonly id: string;
    readonly label: string }[];
};

/** A module-owned view and the portable data it exposes. */
export type GameView = {
  readonly counter?: { readonly label: string; readonly value: string; readonly description: string };
  readonly panels?: ModuleForm['panels'];
  readonly actionsPanel?: string;
  readonly inventoryRows?: readonly InventoryRow[];
  readonly fields: readonly { readonly id?: string; readonly label: string; readonly value: string | number;
    readonly items?: readonly string[]; readonly readOnlyTextbox?: boolean; readonly rating?: RatingModel }[];
  readonly actions?: readonly { readonly id: string; readonly label: string;
    readonly confirmation?: string }[];
  readonly grid?: {
    readonly columns: number;
    readonly cells: readonly { readonly label: string; readonly description: string;
      readonly current: boolean; readonly displayName?: string; readonly edit?: ActionableItem }[];
  };
  readonly data: unknown;
  readonly liveMap?: GridMap;
  readonly mapLevels?: readonly { readonly id: string; readonly label: string; readonly map: GridMap }[];
  readonly currentMapLevel?: string;
};

/** Optional game-data contract provided by an installed module. */
export type GameViews = {
  readonly validate: (state: GameState) => void;
  readonly character: (state: GameState) => (GameView & Pick<CharacterProfile, 'name'> &
    Partial<Omit<CharacterProfile, 'name'>> & { readonly gallery?: readonly string[] }) | null;
  readonly condition?: (state: GameState) => ConditionStripModel | undefined;
  readonly map: (state: GameState) => GameView;
  readonly renameCharacter: (state: GameState, name: string) => GameState;
  /** Image data available during character creation, before the full sheet is available. */
  readonly characterImages?: (state: GameState) => Pick<CharacterProfile, 'icon' | 'image'> &
    { readonly gallery?: readonly string[] };
  readonly updateCharacterImage?: (state: GameState, slot: 'icon' | 'image', source?: string) => GameState;
  readonly updateCharacterGallery?: (state: GameState, gallery: readonly string[]) => GameState;
  readonly importCharacter?: (state: GameState, data: unknown) => GameState;
  readonly encounter?: (state: GameState) => ((NPC | Adversary) & {
    readonly status?: string;
    readonly notice?: string;
    readonly interaction?: { readonly before: string; readonly after: string; readonly item: ActionableItem };
  }) | undefined;
};
