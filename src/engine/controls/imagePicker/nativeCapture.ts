type CaptureDevice = Pick<Navigator, 'userAgent' | 'platform' | 'maxTouchPoints'>;

/** Matches mobile platforms that can offer native rear-camera file capture. */
export function supportsNativeCapture(device: CaptureDevice, hasCaptureInput: boolean): boolean {
  // Match Workshop's Apple device check, including iPads reporting desktop Safari.
  const appleMobile = /iPhone|iPad|iPod/.test(device.userAgent) ||
    (device.platform === 'MacIntel' && device.maxTouchPoints > 1);
  return hasCaptureInput && (appleMobile || /Android/i.test(device.userAgent));
}
