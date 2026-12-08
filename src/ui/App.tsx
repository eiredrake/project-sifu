import type { ReactElement } from 'react';

/**
 * Renders the Project Sifu landing screen.
 * @returns The landing page content.
 */
export function App(): ReactElement {
  return (
    <main>
      <p className="eyebrow">Solo tabletop RPG</p>
      <h1>Project Sifu</h1>
      <p className="description">A modular roleplaying game for a table of one.</p>
    </main>
  );
}
