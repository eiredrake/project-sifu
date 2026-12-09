import { useState, useEffect, useMemo, type CSSProperties, type ReactElement } from 'react';
import type { EngineEvent } from '../engine/engineEvents';
import { enterRoom } from '../engine/enterRoom';
import type { GameState } from '../engine/gameState';
import { getModuleColors } from '../engine/moduleAppearance';
import { startRoll } from '../engine/startRoll';
import { submitRoll } from '../engine/submitRoll';
import { demoModule } from '../modules/demoModule';
import { AppMenu } from './AppMenu';
import { useTheme } from './theme';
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

  const { appearance, preferences, setPreferences } = useTheme();
  const [activeModule, setActiveModule] = useState<typeof demoModule | null>(demoModule);
  const colors = useMemo(() => getModuleColors(activeModule, appearance), [activeModule, appearance]);
  const contentStyle = {
    '--module-surface': colors.surface,
    '--module-text': colors.text,
    '--module-accent': colors.accent,
  } as CSSProperties;

  /** Suspends or resumes the demo without changing its game state. */
  function handleToggleDemo(): void {
    if (isRolling) {
      return;
    }

    setSettledFaces(null);
    setActiveModule(activeModule ? null : demoModule);
  }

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
    if (!activeModule) {
      return;
    }

    const command = { type: 'enterRoom', roomId: 'storeroom' } as const;
    const result = enterRoom(gameState, command, activeModule);

    setGameState(result.state);
    setRollOffer(result.events.find((event) => event.type === 'rollOffered') ?? null);
    displayNarration(result.events);
  }

  /** Submits the player's physical die result and displays the outcome. */
  function handleSubmitRoll(): void {
    if (!activeModule) {
      return;
    }

    try {
      const result = submitRoll(gameState, [Number(rollInput)], activeModule);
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
    if (!activeModule) {
      return;
    }

    setIsRolling(true);
    setSettledFaces(null);
    setRollError('');

    try {
      const pendingState = startRoll(gameState, offer);
      const faces = await rollOnScreen(offer.diceExpression);
      const result = submitRoll(pendingState, faces, activeModule);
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
    <>
      <AppMenu
        appearance={appearance}
        preferences={preferences}
        onThemeChange={setPreferences}
        hasDemo={activeModule !== null}
        isRolling={isRolling}
        onToggleDemo={handleToggleDemo}
      />
      <main>
        <p className="eyebrow">Solo tabletop RPG Engine</p>
        <h1>Project Sifu</h1>
        <p className="description">A modular roleplaying game for a table of one.</p>

        {activeModule && (
          <>
            <button type="button" onClick={handleEnterStoreRoom}>Enter Storeroom</button>
            <p>Current room: {gameState.currentRoomId ?? 'No room yet'}</p>
            <section
              className="module-content"
              style={contentStyle}
              aria-label="Narration"
              aria-live="polite"
            >
              {narration.map((text, index) => <p key={index}>{text}</p>)}
            </section>
          </>
        )}

        <div
          id="dice-tray"
          aria-hidden="true"
          data-visible={isRolling || settledFaces !== null}
        />
        {settledFaces !== null && (
          <output className="dice-result">Rolled {settledFaces.join(', ')}</output>
        )}

        {activeModule && rollOffer?.label != null && gameState.pendingRoll === null && (
          <div className="roll-controls">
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

        {activeModule && rollError && <p role="alert">{rollError}</p>}

        {activeModule && gameState.pendingRoll !== null && (
          <form className="roll-controls" onSubmit={(event) => {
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
    </>
  );
}