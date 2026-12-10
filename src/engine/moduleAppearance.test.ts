import { expect, test, vi } from 'vitest';
import type { GameModule } from './gameModule';
import { getModuleColors } from './moduleAppearance';
import type { ModuleRequest } from './moduleRequests';

const colorModule: GameModule = {
  roomIds: [],
  handleRequest(request) {
    return request.type === 'appearanceChanged' ? [{
      type: 'setContentColors',
      colors: { surface: request.appearance === 'dark' ? '#282039' : '#f0e5fa' },
    }] : [];
  },
};

/** Checks that a module responds to both appearances and leaves no colors after unload. */
function updatesModuleColors(): void {
  const dark = getModuleColors(colorModule, 'dark');
  const light = getModuleColors(colorModule, 'light');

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

  getModuleColors(colorModule, 'light');

  expect(getModuleColors(anotherModule, 'light')).toEqual({ accent: '#115599' });
  expect(handleRequest).toHaveBeenCalledWith({ type: 'appearanceChanged', appearance: 'light' });
}

test('updates module colors for both appearances and clears colors after unload', updatesModuleColors);
test('accepts only valid colors from the active module', limitsColorsToActiveModule);
