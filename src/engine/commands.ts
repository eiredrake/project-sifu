/** An action layer the player can request from the game engine. */
export type EnterRoomCommand = {
  /** Asks the engine to move the player into the specified room */
  readonly type: 'enterRoom';
  readonly roomId: string;
};

export type GameComamnd = 
| EnterRoomCommand
| { readonly type: 'searchRoom'};