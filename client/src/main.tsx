import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { initDeepLinks } from './deepLinks';
import { setupLocateAuto } from './locateAuto';
import { watchForNewVersion } from './freshness';
import { SessionProvider } from './session';
import './styles.css';
import { applyStoredTheme } from './themes';

// Vor dem ersten Zeichnen, damit nichts in der falschen Farbe aufblitzt
applyStoredTheme();
initDeepLinks();
setupLocateAuto();
watchForNewVersion();

// Offline: Oberfläche zwischenspeichern (nur im fertigen Build, nicht beim Entwickeln)
if (import.meta.env.PROD && 'serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
  window.addEventListener('load', () => void navigator.serviceWorker.register('/sw.js').catch(() => undefined));
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <SessionProvider>
      <App />
    </SessionProvider>
  </StrictMode>
);
