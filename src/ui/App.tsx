import type { ReactElement } from 'react';
import { useState } from 'react';
import { enterRoom } from '../engine/enterRoom';
import type { GameState } from '../engine/gameState';
import { demoModule } from '../modules/demoModule';
import type { EngineEvent } from '../engine/engineEvents';
import { startRoll } from '../engine/startRoll';
/**
 * Renders the Project Sifu landing screen.
 * @returns The landing page content.
 */
export function App(): ReactElement {
  const [gameState, setGameState] = useState<GameState>({ currentRoomId: null, pendingRoll: null});
  const [narration, setNarration] = useState<readonly string[]>([]);
  const [rollOffer, setRollOffer] = useState<Extract<EngineEvent, { type: 'rollOffered' }> | null>(null);

  /** asks the enter to enter the store room and displays the resulting state */
  function handleEnterStoreRoom(): void {
    const command = { type: 'enterRoom', roomId: 'storeroom'} as const;
    const result = enterRoom(gameState, command, demoModule);

    setGameState(result.state);
    setRollOffer(result.events.find((event) => event.type === 'rollOffered') ?? null);

    for (const event of result.events) {
      if (event.type === 'textOutput' && event.target === 'narration') {
        setNarration((previous) =>
          event.display === 'append' ? [...previous, event.text] : [event.text],
        );
      }
    }    
  }


  return (
    <main>
      <p className="eyebrow">Solo tabletop RPG</p>
      <h1>Project Sifu</h1>
      <p className="description">A modular roleplaying game for a table of one.</p>

      <button type="button" onClick={handleEnterStoreRoom}>
          Enter StoreRoom
      </button>

      <p>Current room: {gameState.currentRoomId ?? 'No room yet'}</p>
      <section aria-label="Narration" aria-live="polite">
        {narration.map((text, index) => (
        <p key={index}>{text}</p>
        ))}
      </section>
      {rollOffer?.label != null && gameState.pendingRoll === null && (
        <button type="button" onClick={() => setGameState(startRoll(gameState, rollOffer))}>
          {rollOffer.label}
        </button>
      )}

      {gameState.pendingRoll !== null && <p>Waiting for your roll.</p>}
    </main>
  );
}
