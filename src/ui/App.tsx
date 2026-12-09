import { useState, useEffect, type ReactElement } from 'react';
import type { EngineEvent } from '../engine/engineEvents';
import { enterRoom } from '../engine/enterRoom';
import type { GameState } from '../engine/gameState';
import { startRoll } from '../engine/startRoll';
import { submitRoll } from '../engine/submitRoll';
import { demoModule } from '../modules/demoModule';
import { rollOnScreen } from './rollOnScreen';

/** The engine event that offers the player an optional roll. */
type RollOffer = Extract<EngineEvent, { type: 'rollOffered' }>;

/** Renders the Project Sifu storeroom demo. */
export function App(): ReactElement {
  const [gameState, setGameState] = useState<GameState>({ currentRoomId: null, pendingRoll: null });
  const [narration, setNarration] = useState<readonly string[]>([]);
  const [rollOffer, setRollOffer] = useState<RollOffer | null>(null);
  const [rollInput, setRollInput] = useState('');
  const [rollError, setRollError] = useState('');
  const [isRolling, setIsRolling] = useState(false);
  const [settledFaces, setSettledFaces] = useState<readonly number[] | null>(null);

  useEffect(() => {
    if (settledFaces === null) {
      return;
    }
  
    const timer = window.setTimeout(() => setSettledFaces(null), 10_000);
    return () => window.clearTimeout(timer);
  }, [settledFaces]);  

  /**
   * Displays narration returned by the engine.
   * @param events - The events from the latest engine action, in order.
   */
  function displayNarration(events: readonly EngineEvent[]): void {
    for (const event of events) {
      if (event.type === 'textOutput' && event.target === 'narration') {
        setNarration((previous) =>
          event.display === 'append' ? [...previous, event.text] : [event.text],
        );
      }
    }
  }

  /** Enters the storeroom and displays its description and roll offer. */
  function handleEnterStoreRoom(): void {
    const command = { type: 'enterRoom', roomId: 'storeroom' } as const;
    const result = enterRoom(gameState, command, demoModule);

    setGameState(result.state);
    setRollOffer(result.events.find((event) => event.type === 'rollOffered') ?? null);
    displayNarration(result.events);
  }

  /** Submits the player's physical die result and displays the outcome. */
  function handleSubmitRoll(): void {
    try {
      const result = submitRoll(gameState, [Number(rollInput)], demoModule);
      setGameState(result.state);
      setRollOffer(null);
      displayNarration(result.events);
      setRollInput('');
      setRollError('');
    } catch (error) {
      setRollError(error instanceof Error ? error.message : 'Could not submit the roll.');
    }
  }

  /**
   * Rolls the selected offer on screen and submits the settled dice.
   * @param offer - The module's current roll offer.
   */
  async function handleAnimatedRoll(offer: RollOffer): Promise<void> {
    setIsRolling(true);
    setSettledFaces(null);
    setRollError('');
    setIsRolling(true);
  
    try {
      const pendingState = startRoll(gameState, offer);
      const faces = await rollOnScreen(offer.diceExpression);
      const result = submitRoll(pendingState, faces, demoModule);
      setGameState(result.state);
      setRollOffer(null);
      displayNarration(result.events);
      setSettledFaces(faces);
    } catch (error) {
      setRollError(error instanceof Error ? error.message : 'Could not roll on screen.');
    } finally {
      setIsRolling(false);
    }
  }  

  return (
    <main>
      <p className="eyebrow">Solo tabletop RPG</p>
      <h1>Project Sifu</h1>
      <p className="description">A modular roleplaying game for a table of one.</p>

      <button type="button" onClick={handleEnterStoreRoom}>Enter Storeroom</button>
      <p>Current room: {gameState.currentRoomId ?? 'No room yet'}</p>

      <section aria-label="Narration" aria-live="polite">
        {narration.map((text, index) => <p key={index}>{text}</p>)}
      </section>

      <div id="dice-tray" aria-hidden="true" style={{ position: 'fixed', inset: 0, zIndex: 10, pointerEvents: 'none', visibility: isRolling || settledFaces !== null ? 'visible' : 'hidden', }} />
      {settledFaces !== null && (
        <output className="dice-result">Rolled {settledFaces.join(', ')}</output>
      )}

      {rollOffer?.label != null && gameState.pendingRoll === null && (
        <div>
          <button type="button" disabled={isRolling} onClick={() => void handleAnimatedRoll(rollOffer)}>
            {rollOffer.label}
          </button>
          <button type="button" disabled={isRolling}
            onClick={() => {
              setRollError('');
              setGameState(startRoll(gameState, rollOffer));
            }}>
            Enter manual result
          </button>
        </div>
      )}

      {rollError && <p role="alert">{rollError}</p>}

      {gameState.pendingRoll !== null && (
        <form onSubmit={(event) => {
          event.preventDefault();
          handleSubmitRoll();
        }}>
          <label>
            Enter your d6 result (1–6)
            <input
              inputMode="numeric"
              placeholder="e.g. 4"
              value={rollInput}
              onChange={(event) => setRollInput(event.target.value)}
            />
          </label>
          <button type="submit">Submit roll</button>
        </form>
      )}
    </main>
  );
}