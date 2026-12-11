/** Regions that accept text from a module's showText request. */
export type TextRegion =
  | 'narration'
  | 'locationDescription'
  | 'sceneLog'
  | 'status'
  | 'dicePrompt'
  | 'questLog'
  | 'gameLog';

/** Named areas the UI can display. The UI decides where they appear. */
export type ScreenRegion =
  | TextRegion
  | 'diceResults'
  | 'playerActions'
  | 'mapPanel'
  | 'characterStatus'
  | 'characterSheet'
  | 'characterInventory';
