import chime from '../engine/audio/achievement-chime.wav';
import { playSound } from '../engine/audio/audioRequests';
import { characterSheetIcon, inventoryIcon, mapIcon, questLogIcon } from './gameViewIcons';
import { useCallback } from 'react';
import { getDiceShape } from '../engine/diceExpression';
import { ToastViewport, type ActiveToast } from '../engine/controls/toast/ToastViewport';
import { defaultDicePreferences, type DicePreferences } from './dicePreferences';
import type { CharacterImageTarget } from '../engine/characterImages';
import { CharacterGallery } from './CharacterGallery';
import { useEffect, useEffectEvent, useMemo, useRef, useState, type CSSProperties, type ReactElement } from 'react';
import type { EngineResult } from '../engine/applyModuleRequests';
import type { EngineEvent } from '../engine/engineEvents';
import type { GameModule } from '../engine/gameModule';
import type { ModulePreferences } from '../engine/modulePreferences';
import { applyModuleRequests } from '../engine/applyModuleRequests';
import type { GameState } from '../engine/gameState';
import { getModuleColors, type Appearance } from '../engine/moduleAppearance';
import type { ModuleMap } from '../engine/controls/mapgrid/mapModel';
import type { ModuleForm } from '../engine/moduleForm';
import { performAction, selectAction, submitForm } from '../engine/session';
import { ActionMenu, NarrationItem } from './NarrationItem';
import { ScenePrompt } from './ScenePrompt';
import { EditButton } from './EditButton';
import { GameOverDialog } from './GameOverDialog';
import { isRuntimeEvent } from '../engine/engineEvents';
import { AchievementPresentation } from '../engine/controls/achievements/AchievementPresentation';
import { TextPrompt } from './TextPrompt';
import { LiveMapLayout } from './LiveMapLayout';
import { ActionButton } from '../engine/controls/actionButton/ActionButton';
import { ConditionStrip } from '../engine/controls/conditionStrip/ConditionStrip';
import { offeredDirection, DirectionGrid } from '../engine/controls/directionGrid/directionGrid';
import { AdversaryRow } from './EntityProfile';
import { faPersonRunning } from '@fortawesome/free-solid-svg-icons/faPersonRunning';
import { itemActionLabels, type ActionableItem, type ItemActionType } from '../engine/actionableItems';
import { startRoll } from '../engine/startRoll';
import { submitRoll } from '../engine/submitRoll';
import { MapGrid } from '../engine/controls/mapgrid/mapgrid';
import { ModuleFormView } from './ModuleFormView';
import { clearOnScreenDice, rollOnScreen } from './rollOnScreen';
import { faCartShopping } from '@fortawesome/free-solid-svg-icons/faCartShopping';
import { faDoorOpen } from '@fortawesome/free-solid-svg-icons/faDoorOpen';
import { faDoorClosed } from '@fortawesome/free-solid-svg-icons/faDoorClosed';
import { MissionJournal } from './MissionJournal';
import { faLock } from '@fortawesome/free-solid-svg-icons/faLock';
import { faRoadBarrier } from '@fortawesome/free-solid-svg-icons/faRoadBarrier';
import { AttackIcon } from './AttackIcon';
import { MenuIcon } from './MenuIcon';

type ActionOffer = Extract<EngineEvent, { type: 'actionOffered' }>;
type RollOffer = Extract<EngineEvent, { type: 'rollOffered' }>;
type RollPrompt = Extract<EngineEvent, { type: 'rollRequested' }>;
type Narration = Extract<EngineEvent, { type: 'textOutput' }>;

/** Replaces marked phrases with controls while rendering the surrounding text literally. */
function renderNarrationParagraph(
  text: string, items: readonly ActionableItem[], renderItem: (item: ActionableItem) => ReactElement,
): (string | ReactElement)[] {
  const matches = items.map((item) => ({
    item, start: item.directEdit ? text.lastIndexOf(item.phrase) : text.indexOf(item.phrase),
  }))
    .filter(({ start }) => start >= 0).sort((first, second) => first.start - second.start);
  const parts: (string | ReactElement)[] = [];
  let offset = 0;
  for (const { item, start } of matches) {
    if (start < offset) continue;
    parts.push(text.slice(offset, start), renderItem(item));
    offset = start + item.phrase.length;
  }
  return [...parts, text.slice(offset)];
}
type PlayState = {
  readonly state: GameState;
  readonly narration: readonly Narration[];
  readonly sceneLog: readonly Narration[];
  readonly actions: readonly ActionOffer[];
  readonly map: ModuleMap | null;
  readonly form: ModuleForm | undefined;
  readonly rollOffer: RollOffer | undefined;
  readonly rollPrompt: RollPrompt | undefined;
};

type ModuleGameProps = {
  onStartNewGame?: () => void;
  readonly showMap: boolean;
  readonly onOpenCharacterSheet?: () => void;
  readonly onOpenInventory?: () => void;
  readonly runtime?: readonly import('./useModuleLibrary').LiveGameEvent[];
  readonly onConsumeRuntime?: (ids: readonly string[]) => void;
  readonly audio?: import('../engine/audio/audioService').AudioService;
  readonly showButtonLabels?: boolean;
  readonly initial: EngineResult;
  readonly dicePreferences?: DicePreferences;
  readonly onCharacterCreated?: () => void;
  readonly onSave: (snapshot: EngineResult) => void;
  readonly onSaveCharacterImage: (target: CharacterImageTarget, source?: string) => Promise<boolean>;
  readonly gameModule: GameModule;
  readonly appearance: Appearance;
  readonly preferences: ModulePreferences;
  readonly disabled: boolean;
  readonly onRollingChange: (value: boolean) => void;
};

/**
 * Converts the engine transition into controls and module-authored narration.
 * @param result - The next state and the events the module emitted.
 * @returns The current game screen state.
 */
function present(result: EngineResult): PlayState {
  let narration: Narration[] = [];
  let sceneLog: Narration[] = [];
  let map: ModuleMap | null = null;
  let form: ModuleForm | undefined;
  let rollOffer: RollOffer | undefined;
  let rollPrompt: RollPrompt | undefined;
  const actions = new Map<string, ActionOffer>();
  for (const event of result.events) {
    if (event.type === 'textOutput' &&
        (event.target === 'narration' || event.target === 'locationDescription')) {
      narration = event.display === 'append' ? [...narration, event] : [event];
    } else if (event.type === 'textOutput' && event.target === 'sceneLog') {
      sceneLog = event.display === 'append' ? [...sceneLog, event] : event.text ? [event] : [];
    } else if (event.type === 'actionOffered') {
      actions.set(event.actionId, event);
    } else if (event.type === 'mapRequested') {
      map = event.map;
    } else if (event.type === 'formRequested') {
      form = event.form;
    } else if (event.type === 'rollOffered') {
      rollOffer = event;
    } else if (event.type === 'rollRequested') {
      rollPrompt = event;
    }
  }
  return { state: result.state, narration, sceneLog, actions: [...actions.values()], map, form, rollOffer, rollPrompt };
}

/**
 * Renders the active session using shared action and dice controls.
 * @param props - The active module, startup transition, and current UI settings.
 * @returns The current game screen.
 */
export function ModuleGame({
  initial, onSave, onStartNewGame, onSaveCharacterImage, dicePreferences = defaultDicePreferences, onCharacterCreated, gameModule, appearance, preferences, disabled, onRollingChange, showMap, onOpenCharacterSheet, onOpenInventory, showButtonLabels = false, runtime, onConsumeRuntime, audio,
}: ModuleGameProps): ReactElement {
  const preferenceResult = useMemo(() => applyModuleRequests(initial,
    gameModule.handleRequest?.({ type: 'preferencesChanged', preferences, state: initial.state }) ?? [],
    gameModule.achievements, true),
  [initial, gameModule, preferences]);
  const play = useMemo(() => present(preferenceResult), [preferenceResult]);
  const offeredPrompt = gameModule.scenePrompt?.(play.state);
  const choiceTarget = offeredPrompt?.actionableItem;
  const [dismissedChoice, setDismissedChoice] = useState<number>();
  const inlineOpening = offeredPrompt?.placement === 'encounter' && !play.state.pendingRoll;
  const scenePrompt = inlineOpening ? undefined : offeredPrompt;
  const [toasts, setToasts] = useState<readonly ActiveToast[]>([]);
  const sceneResult = toasts.find(({ presentation }) => presentation === 'scene-result');
  const gameplayNotice = toasts.find(({ presentation }) => presentation === 'gameplay');
  const toastSequence = useRef(0);
  const lastChimedResult = useRef<number | undefined>(undefined);
  const dismissToast = useCallback((id: number): void => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);
  const [promptRevision, setPromptRevision] = useState(0);
  const [rollInput, setRollInput] = useState('');
  const [prompt, setPrompt] = useState<ModuleForm>();
  const [promptError, setPromptError] = useState('');
  const [showQuestLog, setShowQuestLog] = useState(false);
  const [playError, setPlayError] = useState('');
  const [isRolling, setIsRolling] = useState(false);
  const [isManual, setIsManual] = useState(false);
  const startAttackRoll = useRef<GameState['pendingRoll']>(null);
  const backgroundRoll = useRef<GameState['pendingRoll']>(null);
  const [settledRoll, setSettledRoll] = useState<{
    faces: readonly number[]; hasCanvas: boolean; color: string; durationSeconds: number;
  } | null>(null);
  const rolling = useRef(false);
  const [failedAutoRoll, setFailedAutoRoll] = useState<GameState['pendingRoll']>(null);
  const { state, narration, sceneLog, actions, map, form, rollOffer, rollPrompt } = play;
  const pending = state.pendingRoll;
  const owner = pending?.owner ?? gameModule.pendingRollOwner?.(state) ?? 'player';
  const views = gameModule.gameViews;
  const condition = state.currentRoomId !== null ? views?.condition?.(state) : undefined;
  const draftImages = form?.panels?.some(({ layout }) => layout === 'character-images')
    ? views?.characterImages?.(state) : undefined;
  const [isSceneLogOpen, setIsSceneLogOpen] = useState(false);
  const logViewport = useRef<HTMLDivElement>(null);
  const latestDivider = sceneLog.reduce((last, entry, index) => entry.logDivider ? index : last, -1);
  const currentRoomId = state.currentRoomId;
  const pulsingLogIndex = sceneLog.reduce((last, { text, emphasis }, index) =>
    emphasis === 'highlight' && toasts.some((toast) => toast.message === text) ? index : last, -1);

  useEffect(() => {
    const viewport = logViewport.current;
    if (viewport) viewport.scrollTop = viewport.scrollHeight;
  }, [currentRoomId, latestDivider, sceneLog.length]);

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
    if (settledRoll === null) {
      return;
    }
    const timer = window.setTimeout(() => {
      clearOnScreenDice();
      setSettledRoll(null);
    }, settledRoll.durationSeconds * 1000);
    return () => window.clearTimeout(timer);
  }, [settledRoll]);

  /**
   * Applies a transition and clears the roll input used for the previous action.
   * @param result - The module response after an action or roll.
   */
  function applyResult(result: EngineResult): void {
    const previousText = initial.events.filter((event) => event.type === 'textOutput' &&
      !(result.events.some((next) => next.type === 'textOutput' && next.target === event.target &&
        next.display === 'replace')));
    const mapUpdate = result.events.some((event) => event.type === 'mapRequested');
    const previousMap = map && !mapUpdate ? [{ type: 'mapRequested' as const, map }] : [];
    const previousPrompt = rollPrompt && result.state.pendingRoll === pending && pending
      ? [rollPrompt] : [];
    // Deliver only live events and exclude notifications from the saved snapshot.
    const notices = result.events.flatMap((event) => event.type === 'toastRequested'
      ? [{ ...event.toast, id: ++toastSequence.current }] : []);
    if (notices.length || pending) setToasts((current) => {
      const next = [...(pending ? current.filter((toast) => toast.presentation !== 'gameplay') : current), ...notices];
      const ordinary = next.filter((toast) => toast.presentation === undefined).slice(-5);
      return [...ordinary, ...next.filter((toast) => toast.presentation !== undefined)];
    });
    const events = result.events.filter((event) => event.type !== 'toastRequested').map((event) => {
      if (event.type !== 'formRequested' || form?.id !== event.form.id) return event;
      return { ...event, form: { ...event.form, fields: event.form.fields.map((field) => {
        const draft = form.fields.find((previous) => previous.id === field.id);
        return field.kind === 'text' && !field.replaceDraft && draft?.kind === 'text' ? { ...field, value: draft.value } : field;
      }) } };
    });
    const presentationOnly = events.length > 0 && events.every((event) => event.type === 'narrationRequested' || isRuntimeEvent(event));
    onSave({ state: result.state, events: presentationOnly
      ? [...initial.events, ...events] : [...previousText, ...previousMap, ...previousPrompt, ...events] });
    setPlayError('');
    setRollInput('');
    setIsManual(false);
  }

  /** Shows a transient error after a rejected gameplay action. */
  function showActionError(error: unknown, fallback: string): void {
    const notification = { id: ++toastSequence.current, kind: 'error' as const,
      message: error instanceof Error ? error.message : fallback };
    setToasts((current) => [...current, notification]);
  }

  /**
   * Passes a module-authored action ID back through the engine.
   * @param actionId - The selected action ID.
   */
  function handleAction(actionId: string): void {
    try {
      const result = selectAction(state, actionId, gameModule);
      const details = result.events[0];
      if (result.state === state && result.events.length === 1 && details.type === 'formRequested' &&
          details.form.presentation === 'prompt' && !details.form.submitLabel) {
        setPromptError('');
        setPrompt(details.form);
        return;
      }
      const startsRoll = actions.some((action) => action.actionId === actionId && action.startsRoll) &&
        result.state.pendingRoll !== null;
      applyResult(result);
      setPromptRevision((revision) => revision + 1);
      if (startsRoll) {
        startAttackRoll.current = result.state.pendingRoll;
      }
    } catch (error) {
      showActionError(error, 'Could not complete that action.');
    }
  }

  /**
   * Forwards editable fields to the module and keeps the form open on rejection.
   * @param formId - The current form ID.
   * @param data - The editable inputs collected from the form.
   * @param actionId - The optional module-authored page action.
   */
  async function handleForm(formId: string, data: FormData, actionId?: string): Promise<void> {
    try {
      const fields = await Promise.all([...data].map(async ([id, value]) =>
        [id, typeof value === 'string' ? value : await value.text()] as const,
      ));
      const values = Object.fromEntries(fields);
      const character = gameModule.gameViews?.character;
      const hadCharacter = Boolean(character?.(state));
      const result = submitForm(state, formId, values, gameModule, actionId);
      applyResult(result);
      if (!hadCharacter && character?.(result.state)) onCharacterCreated?.();
    } catch (error) {
      setPlayError(error instanceof Error ? error.message : 'Could not submit the form.');
    }
  }

  /**
   * Persists edited text on the current form without submitting the page.
   * @param fieldId - The edited text field.
   * @param value - Its latest draft value.
   */
  function saveDraft(fieldId: string, value: string): void {
    if (!form) return;
    try {
      onSave({
        ...initial,
        events: initial.events.map((event) => event.type === 'formRequested' && event.form === form
          ? { ...event, form: { ...form, fields: form.fields.map((field) =>
            field.id === fieldId && field.kind === 'text' ? { ...field, value } : field) } }
          : event),
      });
    } catch (error) {
      setPlayError(error instanceof Error ? error.message : 'Could not save form progress.');
    }
  }

  /** Submits a list of physical dice results in the order rolled. */
  function handleManualRoll(): void {
    try {
      const faces = rollInput.trim().split(/[\s,]+/).map(Number);
      const result = submitRoll(state, faces, gameModule);
      applyResult(result);
      setPromptRevision((revision) => revision + 1);
      const continuation = result.events.some((event) => event.type === 'rollRequested' && event.continuation);
      if (continuation) setIsManual(true);
      const narratesNextRoll = gameModule.scenePrompt?.(result.state)?.narratesRoll;
      if (!scenePrompt && !narratesNextRoll) setSettledRoll({ faces, hasCanvas: false,
        color: owner === 'adversary' ? dicePreferences.adversaryColor : dicePreferences.playerColor,
        durationSeconds: dicePreferences.durationSeconds });
    } catch (error) {
      setPlayError(error instanceof Error ? error.message : 'Could not submit the roll.');
    }
  }

  /** Animates and submits the current pending or optional roll. */
  async function handleAnimatedRoll(): Promise<void> {
    const pendingState = !pending && rollOffer ? startRoll(state, rollOffer) : state;
    if (!pendingState.pendingRoll || rolling.current) {
      return;
    }
    rolling.current = true;
    setIsRolling(true);
    onRollingChange(true);
    setSettledRoll(null);
    setPlayError('');
    let nextState = pendingState;
    try {
      const faces: number[] = [];
      const color = owner === 'adversary' ? dicePreferences.adversaryColor : dicePreferences.playerColor;
      let hasCanvas = false;
      while (nextState.pendingRoll) {
        const roll = await rollOnScreen(nextState.pendingRoll.diceExpression, color);
        faces.push(...roll.faces);
        hasCanvas = roll.hasCanvas;
        const result = submitRoll(nextState, roll.faces, gameModule);
        applyResult(result);
        nextState = result.state;
        if (!result.events.some((event) => event.type === 'rollRequested' && event.continuation)) break;
      }
      if (scenePrompt || gameModule.scenePrompt?.(nextState)?.narratesRoll) clearOnScreenDice();
      else setSettledRoll({ faces, hasCanvas, color, durationSeconds: dicePreferences.durationSeconds });
    } catch (error) {
      setFailedAutoRoll(nextState.pendingRoll);
      setPlayError(error instanceof Error ? error.message : 'Could not roll on screen.');
    } finally {
      rolling.current = false;
      setIsRolling(false);
      onRollingChange(false);
    }
  }

  const autoRoll = useEffectEvent(() => {
    if (!pending || backgroundRoll.current === pending) return;
    backgroundRoll.current = pending;
    try {
      const { diceCount, sides } = getDiceShape(pending.diceExpression);
      const faces = Array.from({ length: diceCount }, () => 1 + Math.floor(Math.random() * sides));
      applyResult(submitRoll(state, faces, gameModule));
    } catch (error) {
      setFailedAutoRoll(pending);
      setPlayError(error instanceof Error ? error.message : 'Could not resolve the adversary roll.');
    }
  });
  const animateAttack = useEffectEvent(() => { void handleAnimatedRoll(); });
  const rollsInBackground = Boolean(pending && pending !== failedAutoRoll &&
    (scenePrompt?.backgroundRoll || (owner === 'adversary' && dicePreferences.autoRollAdversary)));
  useEffect(() => {
    if (!pending || disabled || isRolling || sceneResult) return;
    if (rollsInBackground) autoRoll();
    else if (startAttackRoll.current === pending) {
      startAttackRoll.current = null;
      animateAttack();
    }
  }, [pending, rollsInBackground, isRolling, disabled, sceneResult]);

  const startsImmediately = pending !== null && startAttackRoll.current === pending;
  const hideRollingPrompt = isRolling || (!sceneResult && (rollsInBackground || startsImmediately));
  const waitsForSceneChoice = Boolean(scenePrompt || (pending && !map && currentRoomId !== null));
  const choiceDismissed = waitsForSceneChoice && dismissedChoice === promptRevision;
  const showSceneDialog = !hideRollingPrompt && Boolean(sceneResult ||
    (!choiceDismissed && (waitsForSceneChoice || gameplayNotice)));

  useEffect(() => {
    if (!audio || !showSceneDialog || sceneResult?.sound !== 'chime' ||
        sceneResult.id === lastChimedResult.current) return;
    lastChimedResult.current = sceneResult.id;
    audio.dispatch(playSound({ asset: chime, track: 'Effects', mode: 'once' }));
  }, [audio, sceneResult, showSceneDialog]);

  const { formControls } = gameModule;
  const promptText = pending ? [...preferenceResult.events].reverse().find((event) =>
    event.type === 'textOutput' && event.target === 'dicePrompt') : undefined;
  const rollLabel = rollsInBackground ? undefined : pending
    ? (promptText?.type === 'textOutput' ? promptText.text : undefined) ??
      rollPrompt?.label ?? 'Roll'
    : rollOffer?.label;
  const rollButtonStyle = { borderColor: (pending ? owner : rollOffer?.owner) === 'adversary'
    ? dicePreferences.adversaryColor : dicePreferences.playerColor };
  const gameOver = gameModule.gameOver?.(state);
  const [gameOverDismissed, setGameOverDismissed] = useState(false);
  const areControlsDisabled = disabled || isRolling || settledRoll !== null || Boolean(gameOver);
  const encounter = useMemo(() => {
    try {
      return state.currentRoomId ? gameModule.gameViews?.encounter?.(state) : undefined;
    } catch {
      return undefined;
    }
  }, [gameModule, state]);
  const liveView = useMemo(() => {
    try {
      return state.currentRoomId !== null ? gameModule.gameViews?.map(state) : undefined;
    } catch {
      return undefined;
    }
  }, [state, gameModule]);

  /** Sends one selected actionable-item choice to the active module. */
  function chooseItemAction(id: string, action: ItemActionType): void {
    try {
      setPlayError('');
      const result = performAction(state, id, action, gameModule);
      const requested = result.events.find((event) => event.type === 'formRequested' &&
        event.form.presentation === 'prompt');
      if (requested?.type === 'formRequested') {
        setPromptError('');
        setPrompt(requested.form);
        return;
      }
      applyResult(result);
      if ((action === 'attack' || action === 'stealth') && result.state.pendingRoll) {
        startAttackRoll.current = result.state.pendingRoll;
      }
      setPromptRevision((revision) => revision + 1);
    } catch (error) {
      showActionError(error, 'Could not use that item.');
    }
  }

  /** Requests the module prompt from either location edit control. */
  function openEdit(itemId: string): void {
    try {
      const result = performAction(state, itemId, 'edit', gameModule);
      const event = result.events.find((event) => event.type === 'formRequested');
      if (event?.form.presentation === 'prompt') {
        setPromptError('');
        setPrompt(event.form);
      }
    } catch (error) {
      setPlayError(error instanceof Error ? error.message : 'Could not open the editor.');
    }
  }
  /** Renders the same offered action and dispatch path in either placement. */
  function renderAction(action: ActionOffer, compact = false) {
    const { actionId, label, icon, description, choices, items, startsRoll, dashboardIcon,
      actionImage, actionSymbol, opens } = action;
    const activate = opens === 'inventory' && onOpenInventory ? onOpenInventory : () => handleAction(actionId);
    const status = icon && <MenuIcon definition={icon === 'lock' ? faLock : faRoadBarrier} />;
    const symbol = actionSymbol === 'combat' ? <AttackIcon />
      : actionSymbol && <MenuIcon definition={actionSymbol === 'flee' ? faPersonRunning : inventoryIcon} />;
    const themedIcons = { cart: faCartShopping, 'door-open': faDoorOpen, 'door-closed': faDoorClosed };
    const themedIcon = themedIcons[dashboardIcon as keyof typeof themedIcons];
    const graphic = themedIcon ? <MenuIcon definition={themedIcon} />
      : symbol ?? (dashboardIcon && <span aria-hidden="true">{dashboardIcon}</span>);
    const content = <>{symbol}{status}{label}</>;
    return choices ? (
      <ActionMenu key={actionId} label={label} description={description} items={items}
        compact={compact ? { icon: graphic, image: actionImage, status, showLabel: showButtonLabels } : undefined}
        triggerContent={content} disabled={areControlsDisabled}
        choices={choices.map((choice) => ({ action: choice.actionId, label: choice.label }))}
        onSelect={handleAction} />
    ) : compact ? (
      <ActionButton key={actionId} label={label} tooltip={description ?? label} aria-label={dashboardIcon === 'cart' ? label : undefined}
        icon={graphic} image={actionImage} status={status} showLabel={showButtonLabels} disabled={areControlsDisabled}
        onClick={activate} />
    ) : (
      <button key={actionId} type="button" aria-label={description ?? label} title={description ?? label}
        style={startsRoll ? { borderColor: dicePreferences.playerColor } : undefined}
        disabled={areControlsDisabled} onClick={activate}>{content}</button>
    );
  }

  const actionControls = <>
      {!form && ((!pending && actions.length > 0) || (rollLabel && !isManual)) && (
        <div className={map ? 'roll-controls map-action-controls' : 'roll-controls'}>
          {rollLabel && !isManual && (
            <>
              <button
                type="button"
                disabled={areControlsDisabled}
                style={rollButtonStyle}
                onClick={() => void handleAnimatedRoll()}
              >{rollLabel}</button>
              {rollOffer?.allowManual !== false && (
                <button type="button" style={rollButtonStyle} disabled={areControlsDisabled} onClick={() => {
                  if (!pending && rollOffer) {
                    try {
                      onSave({ ...initial, state: startRoll(state, rollOffer) });
                    } catch (error) {
                      setPlayError(error instanceof Error ? error.message : 'Could not save the roll.');
                      return;
                    }
                  }
                  setPlayError('');
                  setIsManual(true);
                  setPromptRevision((revision) => revision + 1);
                }}>Enter manual result</button>
              )}
            </>
          )}
          {!pending && (scenePrompt || map || currentRoomId === null) && (scenePrompt?.actionRows
            ? scenePrompt.actionRows.map((row) => <div className="scene-action-row" key={row[0]}>
              {row.map((id) => {
                const action = actions.find(({ actionId }) => actionId === id);
                return action ? renderAction(action) : scenePrompt.unavailableActions?.includes(id)
                  ? <button type="button" disabled key={id}>{id}</button> : null;
              })}
            </div>)
            : actions.map((action) => renderAction(action)))}
        </div>
      )}
      {playError && <p role="alert">{playError}</p>}
      {!form && pending && isManual && (
        <form className="roll-controls" onSubmit={(event) => {
          event.preventDefault();
          handleManualRoll();
        }}>
          <label>
            {rollPrompt?.continuation ? 'Enter another' : 'Enter your'} {pending.diceExpression} result
            <input
              placeholder="e.g. 4"
              value={rollInput}
              disabled={areControlsDisabled}
              onChange={(event) => setRollInput(event.target.value)}
            />
          </label>
          <button type="submit" style={rollButtonStyle} disabled={areControlsDisabled}>Submit roll</button>
        </form>
      )}
  </>;
  return (
    <div data-dice-visible={isRolling || settledRoll?.hasCanvas === true}>
      <ToastViewport toasts={toasts} onDismiss={dismissToast} />
      {settledRoll && (
        <>
        <button type="button" className="dice-dismiss" aria-label="Dismiss dice result" onClick={() => {
          clearOnScreenDice();
          setSettledRoll(null);
        }} />
        <output className="dice-result" style={{ '--roll-color': settledRoll.color } as CSSProperties}>
          {!settledRoll.hasCanvas && <span className="fallback-dice" aria-hidden="true">
            {settledRoll.faces.map((face, index) => <span key={index}>{face}</span>)}
          </span>}
          Rolled {settledRoll.faces.join(', ')}
        </output>
        </>
      )}
      <LiveMapLayout view={liveView} showMapControls={showMap} disabled={areControlsDisabled} onEdit={openEdit}>
      {(openMap) => <>
      <section className="module-content" style={contentStyle} aria-label="Location Description" aria-live="polite">
        {narration.flatMap(({ text, actionableItems }, index) => text.split('\n\n').map((paragraph, paragraphIndex) =>
          <p className="module-text" key={`${index}:${paragraphIndex}`}>
            {renderNarrationParagraph(paragraph, actionableItems ?? [], (item) =>
              item.directEdit ? <EditButton key={item.id} label={item.phrase} disabled={areControlsDisabled}
                onClick={() => openEdit(item.id)} /> : choiceTarget?.id === item.id
                ? <button type="button" key={item.id} disabled={areControlsDisabled}
                  onClick={() => setDismissedChoice(undefined)}>{item.phrase}</button>
                : <NarrationItem key={item.id} item={item} disabled={areControlsDisabled}
                onSelect={chooseItemAction} />)}
          </p>))}
      </section>
      {encounter && <AdversaryRow key={encounter.id} encounter={encounter} showLabels={showButtonLabels}
        disabled={areControlsDisabled} onAction={chooseItemAction}>
        {!pending && actions.filter(({ placement, actionSymbol }) =>
          placement === 'encounter' && (!encounter.interaction || actionSymbol === 'loot'))
          .map((action) => renderAction(action, true))}
      </AdversaryRow>}

      {map && <MapGrid map={map} disabled={areControlsDisabled || Boolean(pending || form)}
        onActivate={handleAction} />}
      {form && (
        <ModuleFormView key={form.id} form={form} disabled={areControlsDisabled}
          getControls={formControls
            ? (values) => formControls(form.id, values, state)
            : undefined}
          characterImages={draftImages && <CharacterGallery icon={draftImages.icon}
            image={draftImages.image} images={draftImages.gallery ?? []} disabled={areControlsDisabled}
            canEditPrimary={Boolean(views?.updateCharacterImage)}
            canEditGallery={Boolean(views?.updateCharacterGallery)} onSave={onSaveCharacterImage} />}
          onAction={handleAction} onDraft={saveDraft} onSubmit={(data, actionId) => handleForm(form.id, data, actionId)} />
      )}
      {!form && !map && currentRoomId !== null && !gameOver && (
        <section className="module-content exploration-dashboard" aria-label="Dashboard">
          <h2>Dashboard</h2>
          {condition && <ConditionStrip model={condition} />}
          {!scenePrompt && <>
            <div className="dashboard-layout">
              {!pending && actions.some(offeredDirection) && <DirectionGrid disabled={areControlsDisabled}
                exits={actions.flatMap((action) => {
                  const { label, icon, description, actionId, actionImage, directionUnavailable } = action;
                  const direction = offeredDirection(action);
                  return direction ? [{ direction, label, description, image: actionImage, unavailable: directionUnavailable,
                    status: icon && <MenuIcon definition={icon === 'lock' ? faLock : faRoadBarrier} />,
                    onSelect: () => handleAction(actionId) }] : [];
                })}
                renderVerticalMenu={(choices) => <ActionMenu label="Up / Down"
                  disabled={areControlsDisabled || choices.every(({ unavailable }) => unavailable)}
                  compact={{ showLabel: true, icon: choices.map((choice) =>
                    <span key={choice.direction}>{choice.status}</span>) }}
                  choices={choices.map(({ direction, description, unavailable }) =>
                    ({ action: direction, label: description ?? direction, unavailable }))}
                  onSelect={(direction) => choices.find((choice) => choice.direction === direction)?.onSelect()} />} />}
              <div className="dashboard-actions">
                {onOpenCharacterSheet && <ActionButton label="View Character Sheet" icon={<MenuIcon definition={characterSheetIcon} />}
                  showLabel={showButtonLabels} disabled={areControlsDisabled} onClick={onOpenCharacterSheet} />}
                {onOpenInventory && <ActionButton label="Inventory" icon={<MenuIcon definition={inventoryIcon} />}
                  showLabel={showButtonLabels} disabled={areControlsDisabled} onClick={onOpenInventory} />}
                {liveView?.liveMap && <ActionButton label="View Map" icon={<MenuIcon definition={mapIcon} />}
                  showLabel={showButtonLabels} disabled={areControlsDisabled} onClick={openMap} />}
                {gameModule.missions && <ActionButton label="Quest Log" icon={<MenuIcon definition={questLogIcon} />}
                  showLabel={showButtonLabels} disabled={areControlsDisabled} onClick={() => setShowQuestLog(true)} />}
                {!pending && actions.filter((action) => !offeredDirection(action) && action.placement !== 'encounter')
                  .map((action) => renderAction(action, true))}
              </div>
            </div>
            {!pending && rollOffer && actionControls}
            {!rollOffer && playError && <p role="alert">{playError}</p>}
          </>}
        </section>
      )}
      {currentRoomId !== null && !map && <details className="module-content scene-log" open={isSceneLogOpen}
        onToggle={(event) => {
          const { open } = event.currentTarget;
          setIsSceneLogOpen(open);
          const viewport = logViewport.current;
          if (open && viewport) viewport.scrollTop = viewport.scrollHeight;
        }}>
        <summary>Scene Log</summary>
        <div className="scene-log-viewport" ref={logViewport} tabIndex={0}
          aria-label="Scene Log history" role="log">
          {sceneLog.slice(0, Math.max(0, latestDivider)).map(({ text, logDivider, emphasis }, index) =>
            <p className={logDivider ? 'scene-visit-divider' : emphasis ? 'module-text scene-log-' + emphasis : 'module-text'} key={index}>{text}</p>)}
          <div className="scene-current-visit">
            {sceneLog.slice(Math.max(0, latestDivider)).map(({ text, logDivider, emphasis }, index) =>
              <p className={logDivider ? 'scene-visit-divider' : emphasis ? 'module-text scene-log-' + emphasis : 'module-text'} key={index}
                data-live-highlight={index + Math.max(0, latestDivider) === pulsingLogIndex || undefined}>
                {text}
              </p>)}
          </div>
        </div>
      </details>}
      {choiceDismissed && <button type="button" onClick={() => setDismissedChoice(undefined)}>Resume Scene</button>}
      {showSceneDialog ? <ScenePrompt key={promptRevision}
        title={isManual && !scenePrompt?.narratesRoll ? 'Enter manual result'
          : scenePrompt?.title ?? gameplayNotice?.message ?? rollLabel ?? undefined}
        detail={isManual ? undefined : scenePrompt?.detail} facts={isManual ? undefined : scenePrompt?.facts}
        result={sceneResult ?? (!scenePrompt && !pending ? gameplayNotice : undefined)}
        durationSeconds={dicePreferences.durationSeconds} onDismiss={dismissToast} style={contentStyle}
        onDismissChoices={waitsForSceneChoice ? () => setDismissedChoice(promptRevision) : undefined}>
        {scenePrompt?.actionableItem ? <div className="roll-controls">
          {scenePrompt.actionableItem.actions.map((action) => <button key={action} type="button"
            disabled={areControlsDisabled} onClick={() => {
              if (scenePrompt.actionableItem) chooseItemAction(scenePrompt.actionableItem.id, action);
            }}>{itemActionLabels[action]}</button>)}
          {playError && <p role="alert">{playError}</p>}
        </div> : actionControls}
      </ScenePrompt> : !hideRollingPrompt && (map || currentRoomId === null) && actionControls}
      </>}
      </LiveMapLayout>
      {runtime && onConsumeRuntime && audio && <AchievementPresentation
        catalog={gameModule.achievements} history={state.achievements} events={runtime} audio={audio}
        blocked={Boolean(disabled || pending || isRolling || settledRoll || showSceneDialog || prompt || gameOver)}
        onConsume={onConsumeRuntime} />}
      {showQuestLog && gameModule.missions && <MissionJournal missions={gameModule.missions(state)}
        disabled={areControlsDisabled} notice={playError}
        onAction={(id) => { setShowQuestLog(false); handleAction(id); }}
        onClose={() => setShowQuestLog(false)} />}
      {gameOver && gameOverDismissed && <button type="button" onClick={() => setGameOverDismissed(false)}>Review Game Over</button>}
      {gameOver && !sceneResult && !gameOverDismissed && <GameOverDialog onDismiss={() => setGameOverDismissed(true)} message={gameOver.message} unavailable={gameOver.unavailable}
        disabled={disabled || isRolling} error={playError} onRespawn={() => {
          setGameOverDismissed(false);
          setSettledRoll(null);
          handleAction(gameOver.recoveryAction);
        }} onStartNewGame={onStartNewGame} />}
      {prompt && !gameOver && <TextPrompt form={prompt} error={promptError} disabled={areControlsDisabled}
        onChoice={(id) => { setPrompt(undefined); handleAction(id); }}
        onCancel={() => setPrompt(undefined)} onSave={(data) => {
          try {
            const result = submitForm(state, prompt.id, Object.fromEntries(
              [...data].map(([key, value]) => [key, String(value)]),
            ), gameModule);
            onSave({ ...initial, state: result.state });
            setPrompt(undefined);
          } catch (error) {
            setPromptError(error instanceof Error ? error.message : 'Could not save the edit.');
          }
        }} />}
    </div>
  );
}
