import type { IconDefinition } from '@fortawesome/free-solid-svg-icons';
import type { ReactElement } from 'react';

/**
 * Draws the locally bundled glyph as a decorative icon.
 * @param props - The Font Awesome Solid icon definition to draw.
 * @returns An SVG hidden from assistive technology.
 */
export function MenuIcon({ definition }: { definition: IconDefinition }): ReactElement {
  const [width, height, , , paths] = definition.icon;
  return (
    <svg aria-hidden="true" viewBox={`0 0 ${width} ${height}`} focusable="false">
      {(typeof paths === 'string' ? [paths] : paths).map((path) => <path key={path} d={path} />)}
    </svg>
  );
}
