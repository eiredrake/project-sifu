import type { ReactNode } from 'react';
import { ActionButton } from '../actionButton/ActionButton';
import './directionGrid.css';

export const directions = ['NW', 'N', 'NE', 'W', 'Up', 'Down', 'E', 'SW', 'S', 'SE'] as const;
export type GridDirection = typeof directions[number];
export type DirectionExit = { direction: GridDirection; label: string; description?: string;
  status?: ReactNode; image?: string; unavailable?: boolean; onSelect: () => void };

const legacyDirections: Readonly<Record<string, GridDirection>> = {
  north: 'N', south: 'S', east: 'E', west: 'W',
  northeast: 'NE', northwest: 'NW', southeast: 'SE', southwest: 'SW', up: 'Up', down: 'Down',
};

/** Reads saved travel offers that predate compass metadata. */
export function offeredDirection(action: { direction?: GridDirection; actionId: string; label: string }): GridDirection | undefined {
  if (action.direction) return action.direction;
  if (!action.actionId.startsWith('travel:')) return undefined;
  const label = action.label.split(/ to | [—–] /i, 1)[0].trim().toLowerCase();
  return Object.hasOwn(legacyDirections, label) ? legacyDirections[label] :
    directions.find((direction) => direction.toLowerCase() === label);
}

/** Places module-supplied exits in a fixed compass matrix. */
export function DirectionGrid({ exits, disabled, renderVerticalMenu }: {
  exits: readonly DirectionExit[];
  disabled?: boolean;
  renderVerticalMenu: (choices: readonly DirectionExit[]) => ReactNode;
}) {
  const byDirection = new Map(exits.map((exit) => [exit.direction, exit]));
  const vertical = [byDirection.get('Up'), byDirection.get('Down')].filter(
    (exit): exit is DirectionExit => exit !== undefined);
  const slots = ['NW', 'N', 'NE', 'W', 'vertical', 'E', 'SW', 'S', 'SE'] as const;
  return <div className="engine-direction-grid" aria-label="Travel directions" role="group">
    {slots.map((slot) => {
      const exit = slot === 'vertical' ? vertical[0] : byDirection.get(slot);
      return <div className="engine-direction-cell" key={slot} data-direction={slot}>
        {slot === 'vertical' && vertical.length === 2 ? renderVerticalMenu(vertical) :
          <ActionButton label={exit?.direction ?? (slot === 'vertical' ? 'Up / Down' : slot)}
            tooltip={exit?.description ?? exit?.label}
            image={exit?.image} status={exit?.status} showLabel
            disabled={disabled || !exit || exit.unavailable} onClick={exit?.onSelect} />}
      </div>;
    })}
  </div>;
}
