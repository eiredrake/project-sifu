import { useEffect, useMemo, useState, type CSSProperties, type ReactElement } from 'react';
import type { EngineResult } from '../engine/applyModuleRequests';
import type { EngineEvent } from '../engine/engineEvents';
import type { GameModule } from '../engine/gameModule';
import type { GameState } from '../engine/gameState';
import { getModuleColors, type Appearance } from '../engine/moduleAppearance';
import { selectAction } from '../engine/session';
import { startRoll } from '../engine/startRoll';
import { submitRoll } from '../engine/submitRoll';
import { rollOnScreen } from './rollOnScreen';

type ActionOffer = Extract<EngineEvent, { type: 'actionOffered' }>;
type RollOffer = Extract<EngineEvent, { type: 'rollOffered' }>;
type RollPrompt = Extract<EngineEvent, { type: 'rollRequested' }>;
type PlayState = {
  readonly state: GameState;
  readonly narration: readonly string[];
  readonly actions: readonly ActionOffer[];
  readonly rollOffer: RollOffer | undefined;
  readonly rollPrompt: RollPrompt | undefined;
};

type ModuleGameProps = {
  readonly initial: EngineResult;
  readonly gameModule: GameModule;
  readonly appearance: Appearance;
  readonly disabled: boolean;
  readonly onRollingChange: (value: boolean) => void;
};

/**
 * Converts the engine transition into controls and module-authored narration.
 * @param result - The next state and the events the module emitted.
 * @param previousNarration - Narration carried over from the same session.
 * @returns The current game screen state.
 */
function present(result: EngineResult, previousNarration: readonly string[] = []): PlayState {
  let narration = [...previousNarration];
  let rollOffer: RollOffer | undefined;
  let rollPrompt: RollPrompt | undefined;
  const actions: ActionOffer[] = [];
  for (const event of result.events) {
    if (event.type === 'textOutput' && event.target === 'narration') {
      narration = event.display === 'append' ? [...narration, event.text] : [event.text];
    } else if (event.type === 'actionOffered') {
      actions.push(event);
    } else if (event.type === 'rollOffered') {
      rollOffer = event;
    } else if (event.type === 'rollRequested') {
      rollPrompt = event;
    }
  }
  return { state: result.state, narration, actions, rollOffer, rollPrompt };
}

/**
 * Renders the active session using shared action and dice controls.
 * @param props - The active module, startup transition, and current UI settings.
 * @returns The current game screen.
 */
export function ModuleGame({
  initial, gameModule, appearance, disabled, onRollingChange,
}: ModuleGameProps): ReactElement {
  const [play, setPlay] = useState(() => present(initial));
  const [rollInput, setRollInput] = useState('');
  const [playError, setPlayError] = useState('');
  const [isRolling, setIsRolling] = useState(false);
  const [isManual, setIsManual] = useState(false);
  const [settledFaces, setSettledFaces] = useState<readonly number[] | null>(null);
  const { state, narration, actions, rollOffer, rollPrompt } = play;
  const pending = state.pendingRoll;

  const colors = useMemo(() => {
    try {
      return getModuleColors(gameModule, appearance);
    } catch {
      return {};
    }
  }, [gameModule, appearance]);
  const contentStyle = {
    '--module-surface': colors.surface,
    '--module-text': colors.text,
    '--module-accent': colors.accent,
  } as CSSProperties;

  useEffect(() => {
    if (settledFaces === null) {
      return;
    }
    const timer = window.setTimeout(() => setSettledFaces(null), 10_000);
    return () => window.clearTimeout(timer);
  }, [settledFaces]);

  /**
   * Applies a transition and clears the roll input used for the previous action.
   * @param result - The module response after an action or roll.
   */
  function applyResult(result: EngineResult): void {
    setPlay(present(result, narration));
    setPlayError('');
    setRollInput('');
    setIsManual(false);
  }

  /**
   * Passes a module-authored action ID back through the engine.
   * @param actionId - The selected action ID.
   */
  function handleAction(actionId: string): void {
    try {
      applyResult(selectAction(state, actionId, gameModule));
    } catch (error) {
      setPlayError(error instanceof Error ? error.message : 'Could not complete that action.');
    }
  }

  /** Submits a list of physical dice results in the order rolled. */
  function handleManualRoll(): void {
    try {
      const faces = rollInput.trim().split(/[\s,]+/).map(Number);
      applyResult(submitRoll(state, faces, gameModule));
    } catch (error) {
      setPlayError(error instanceof Error ? error.message : 'Could not submit the roll.');
    }
  }

  /** Animates and submits the current pending or optional roll. */
  async function handleAnimatedRoll(): Promise<void> {
    const pendingState = !pending && rollOffer ? startRoll(state, rollOffer) : state;
    if (!pendingState.pendingRoll) {
      return;
    }
    setIsRolling(true);
    onRollingChange(true);
    setSettledFaces(null);
    setPlayError('');
    try {
      const expression = pendingState.pendingRoll.diceExpression;
      const faces = await rollOnScreen(expression);
      applyResult(submitRoll(pendingState, faces, gameModule));
      setSettledFaces(faces);
    } catch (error) {
      setPlayError(error instanceof Error ? error.message : 'Could not roll on screen.');
    } finally {
      setIsRolling(false);
      onRollingChange(false);
    }
  }

  const rollLabel = pending
    ? rollPrompt?.label ?? `Roll ${pending.diceExpression}`
    : rollOffer?.label;
  const areControlsDisabled = disabled || isRolling;
  return (
    <div data-dice-visible={isRolling || settledFaces !== null}>
      <p>Current room: {state.currentRoomId ?? 'No room yet'}</p>
      <section className="module-content" style={contentStyle} aria-label="Narration" aria-live="polite">
        {narration.map((message, index) => <p key={index}>{message}</p>)}
      </section>

      {settledFaces !== null && (
        <output className="dice-result">Rolled {settledFaces.join(', ')}</output>
      )}
      {!pending && actions.length > 0 && (
        <div className="roll-controls">
          {actions.map(({ actionId, label }) => (
            <button
              key={actionId}
              type="button"
              disabled={areControlsDisabled}
              onClick={() => handleAction(actionId)}
            >{label}</button>
          ))}
        </div>
      )}
      {rollLabel && !isManual && (
        <div className="roll-controls">
          <button
            type="button"
            disabled={areControlsDisabled}
            onClick={() => void handleAnimatedRoll()}
          >{rollLabel}</button>
          <button type="button" disabled={areControlsDisabled} onClick={() => {
            if (!pending && rollOffer) {
              setPlay({ ...play, state: startRoll(state, rollOffer) });
            }
            setPlayError('');
            setIsManual(true);
          }}>Enter manual result</button>
        </div>
      )}
      {playError && <p role="alert">{playError}</p>}
      {pending && isManual && (
        <form className="roll-controls" onSubmit={(event) => {
          event.preventDefault();
          handleManualRoll();
        }}>
          <label>
            Enter your {pending.diceExpression} result
            <input
              placeholder="e.g. 4"
              value={rollInput}
              disabled={areControlsDisabled}
              onChange={(event) => setRollInput(event.target.value)}
            />
          </label>
          <button type="submit" disabled={areControlsDisabled}>Submit roll</button>
        </form>
      )}
    </div>
  );
}
