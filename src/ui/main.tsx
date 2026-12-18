import { createRoot } from 'react-dom/client';
import { App } from './App';
import './styles.css';

const container = document.getElementById('root');
if (!container) {
  throw new Error('Project Sifu requires a root element.');
}

createRoot(container).render(<App />);

/** Registers the offline shell for production builds. */
async function registerOfflineShell(): Promise<void> {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) {
    return;
  }

  try {
    await navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`, { updateViaCache: 'none' });
  } catch (error) {
    console.error('Project Sifu could not enable offline access.', error);
  }
}

void registerOfflineShell();
