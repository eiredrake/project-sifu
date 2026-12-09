import { expect, test, vi } from 'vitest';
import { demoModule } from '../modules/demoModule';
import type { GameModule } from './gameModule';
import { getModuleColors } from './moduleAppearance';
import type { ModuleRequest } from './moduleRequests';

/** Checks that the demo responds to both appearances and leaves no colors after unload. */
function updatesDemoColors(): void {
  const dark = getModuleColors(demoModule, 'dark');
  const light = getModuleColors(demoModule, 'light');

  expect(dark.surface).toBe('#282039');
  expect(light.surface).toBe('#f0e5fa');
  expect(getModuleColors(null, 'light')).toEqual({});
}

/** Checks the request and verifies another module receives a fresh token set. */
function limitsColorsToActiveModule(): void {
  const handleRequest = vi.fn((): ModuleRequest[] => [{
    type: 'setContentColors',
    colors: { text: 'url(https://example.com)', accent: '#115599' },
  }]);
  const anotherModule: GameModule = { roomIds: [], handleRequest };

  getModuleColors(demoModule, 'light');

  expect(getModuleColors(anotherModule, 'light')).toEqual({ accent: '#115599' });
  expect(handleRequest).toHaveBeenCalledWith({ type: 'appearanceChanged', appearance: 'light' });
}

test('updates demo colors for both appearances and clears colors after unload', updatesDemoColors);
test('accepts only valid colors from the active module', limitsColorsToActiveModule);
