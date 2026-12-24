import { useEffect, useRef, useState, type ReactElement } from 'react';
import { ImageDialog } from '../engine/controls/imagePicker/ImagePickerView';

type InstallPrompt = Event & {
  prompt: () => Promise<unknown>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
};
type InstallNavigator = Navigator & { standalone?: boolean };

/** Detects standalone launch, including Safari's home-screen flag. */
function runningInstalledApp(): boolean {
  if (typeof window === 'undefined') return false;
  return matchMedia('(display-mode: standalone)').matches ||
    (navigator as InstallNavigator).standalone === true;
}

/** Captures the browser offer for use from the menu, and tracks installation and offline readiness. */
export function useInstallApp() {
  const [installed, setInstalled] = useState(runningInstalledApp);
  const [offer, setOffer] = useState<InstallPrompt>();
  const [ready, setReady] = useState(() => Boolean(globalThis.navigator?.serviceWorker?.controller));
  const [message, setMessage] = useState('');
  const confirmed = useRef(false);
  const prompting = useRef(false);

  useEffect(() => {
    const mode = matchMedia('(display-mode: standalone)');
    const worker = navigator.serviceWorker;
    /** Keeps install guidance available in tabs unless this page observed a Sifu installation. */
    function updateInstalledMode(): void {
      setInstalled(runningInstalledApp() || confirmed.current);
    }
    /** Saves the one-use browser offer until the player chooses to install. */
    function capture(event: Event): void {
      event.preventDefault();
      confirmed.current = false;
      updateInstalledMode();
      setOffer(event as InstallPrompt);
      setMessage('');
    }
    /** Hides install actions once the browser confirms installation. */
    function installedApp(): void {
      confirmed.current = true;
      setInstalled(true);
      setOffer(undefined);
      setMessage('');
    }
    /** Reports offline readiness once the shell controls this page. */
    function controlled(): void {
      setReady(Boolean(worker?.controller));
    }
    updateInstalledMode();
    controlled();
    window.addEventListener('beforeinstallprompt', capture);
    window.addEventListener('appinstalled', installedApp);
    mode.addEventListener('change', updateInstalledMode);
    worker?.addEventListener('controllerchange', controlled);
    return () => {
      window.removeEventListener('beforeinstallprompt', capture);
      window.removeEventListener('appinstalled', installedApp);
      mode.removeEventListener('change', updateInstalledMode);
      worker?.removeEventListener('controllerchange', controlled);
    };
  }, []);

  /** Opens the browser confirmation directly during the player's click. */
  async function requestInstall(): Promise<void> {
    if (!offer || prompting.current) return;
    prompting.current = true;
    setOffer(undefined);
    setMessage('');
    try {
      await offer.prompt();
      const choice = await offer.userChoice;
      if (!confirmed.current) setMessage(choice.outcome === 'accepted'
        ? 'Installation requested. Follow the browser confirmation, then open Sifu from its icon.'
        : 'Installation canceled. You can keep playing here or install later from the browser menu.');
    } catch {
      setMessage('The browser could not open installation. Use Install App or Add to Home Screen from its menu.');
    } finally {
      prompting.current = false;
    }
  }

  return { installed, canPrompt: Boolean(offer), ready, message, requestInstall };
}

/** Shows the native install action or platform-specific manual instructions. */
export function InstallDialog({ install, onClose }: {
  readonly install: ReturnType<typeof useInstallApp>;
  readonly onClose: () => void;
}): ReactElement {
  const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  return <ImageDialog title="Install App" onClose={onClose}>
    {install.installed ? <p role="status">Already installed. Open Sifu from its home-screen or desktop icon.</p>
      : <>
        <p>Add Project Sifu to your home screen or desktop.</p>
        {install.canPrompt ? <button type="button" onClick={() => void install.requestInstall()}>Install Sifu</button>
          : apple ? <ol>
            <li>Open Project Sifu in Safari.</li>
            <li>Tap Share, then Add to Home Screen.</li>
            <li>Enable Open as Web App if shown, then tap Add.</li>
          </ol>
            : <p>On Windows, open Chrome or Edge and choose Install App from the browser menu.
              On Android, choose Install App or Add to Home Screen, then Install.</p>}
        {install.message && <p role="status">{install.message}</p>}
      </>}
    <p role="status">{import.meta.env.DEV ? 'Offline setup is available in the production build.'
      : install.ready ? 'Ready for offline use.'
        : 'Preparing offline use. Keep this page open while the app downloads.'}</p>
  </ImageDialog>;
}
