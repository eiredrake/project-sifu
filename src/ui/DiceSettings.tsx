import { moduleDicePreferences, type DicePreferences, type DiceSettingsApi } from './dicePreferences';

/** Shows shared dice controls for the app or an installed module. */
export function DiceSettings({ api, moduleId, runMenuAction = (action) => action() }: {
  api: DiceSettingsApi; moduleId?: string; runMenuAction?: (action: () => void) => void;
}) {
  const values = moduleDicePreferences(api.settings, moduleId);
  const change = (changes: Partial<DicePreferences>) => moduleId
    ? api.setModule(moduleId, changes) : api.setGlobal(changes);
  return <fieldset className="theme-settings">
    <legend>Dice</legend>
    <label>Auto-Roll Adversary Dice
      <select value={values.autoRollAdversary ? 'on' : 'off'} onChange={(event) =>
        change({ autoRollAdversary: event.currentTarget.value === 'on' })}>
        <option value="on">On</option><option value="off">Off</option>
      </select>
    </label>
    <label>Dice Result Duration
      <select value={values.durationSeconds} onChange={(event) =>
        change({ durationSeconds: Number(event.currentTarget.value) })}>
        {[...new Set([1, 2, 3, 5, 10, 15, 30, 60, values.durationSeconds])].sort((a, b) => a - b)
          .map((seconds) => <option key={seconds} value={seconds}>{seconds} seconds</option>)}
      </select>
    </label>
    <label>Player Dice Color <input type="color" value={values.playerColor}
      onChange={(event) => change({ playerColor: event.currentTarget.value })} /></label>
    <label>Adversary Dice Color <input type="color" value={values.adversaryColor}
      onChange={(event) => change({ adversaryColor: event.currentTarget.value })} /></label>
    {moduleId && <button type="button" onClick={() => runMenuAction(() => api.inherit(moduleId))}>Use application defaults</button>}
  </fieldset>;
}
