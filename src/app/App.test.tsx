import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { App } from './App';

/** Verifies that the shell renders its main landmark and title. */
function rendersLandingScreen(): void {
  const markup = renderToStaticMarkup(<App />);

  expect(markup).toContain('<main>');
  expect(markup).toContain('<h1>Project Sifu</h1>');
}

test('renders the Project Sifu landing screen', rendersLandingScreen);
