import { useState } from 'react';
import { moduleDicePreferences, type DicePreferences, type DiceSettingsApi } from './dicePreferences';

/** Shows shared dice controls for the app or an installed module. */
export function DiceSettings({ api, modules }: { api: DiceSettingsApi;
  modules: readonly { id: string; name: string }[] }) {
  const [moduleId, setModuleId] = useState('');
  const selected = modules.find(({ id }) => id === moduleId);
  const values = moduleDicePreferences(api.settings, selected?.id);
  const change = (changes: Partial<DicePreferences>) => selected
    ? api.setModule(selected.id, changes) : api.setGlobal(changes);
  return <fieldset className="theme-settings">
    <legend>Dice</legend>
    <label>Dice settings for
      <select value={selected?.id ?? ''} onChange={(event) => setModuleId(event.currentTarget.value)}>
        <option value="">Application defaults</option>
        {modules.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
      </select>
    </label>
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
    {selected && <button type="button" onClick={() => api.inherit(selected.id)}>Use application defaults</button>}
  </fieldset>;
}
