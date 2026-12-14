import { expect, test } from 'vitest';
import { supportsNativeCapture } from './nativeCapture';

test.each([
  { userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 7)', platform: 'Linux', maxTouchPoints: 1 },
  { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0)', platform: 'iPhone', maxTouchPoints: 5 },
  { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15)', platform: 'MacIntel', maxTouchPoints: 5 },
])('shows native capture on supported mobile devices only when the browser implements it', (device) => {
  expect(supportsNativeCapture(device, true)).toBe(true);
  expect(supportsNativeCapture(device, false)).toBe(false);
});

test('a touchscreen does not opt desktop Windows into mobile capture', () => {
  expect(supportsNativeCapture({ userAgent: 'Mozilla/5.0 (Windows NT 10.0)',
    platform: 'Win32', maxTouchPoints: 10 }, true)).toBe(false);
});
