import '@fontsource-variable/literata/wght.css';
import '@fontsource-variable/literata/wght-italic.css';
import '@fontsource-variable/atkinson-hyperlegible-next/wght.css';
import '@fontsource-variable/bricolage-grotesque/wght.css';
import './styles.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Capacitor } from '@capacitor/core';
import { registerSW } from 'virtual:pwa-register';
import { App } from './App';
import { installCrashLogging, log } from './lib/log';
import { closeOverlaysOnEscape } from './lib/overlays';

installCrashLogging();
log.info('app.start', { version: __APP_VERSION__, platform: Capacitor.getPlatform() });

if (import.meta.env.DEV) {
  // Lets the library be inspected and seeded from the browser console during development.
  void import("./lib/store").then(({ useStore }) => {
    (window as unknown as { store: typeof useStore }).store = useStore;
  });
}

// Keeps the installed web app up to date and available offline.
// The Android app ships its files inside the APK, so it needs no service worker.
closeOverlaysOnEscape();

if (Capacitor.isNativePlatform()) {
  void import('./native').then(({ setupNative }) => setupNative());
} else {
  registerSW({ immediate: true });
}

createRoot(document.getElementById('root')!, {
  // Without these, a crash while rendering blanks the screen and leaves nothing behind to explain it.
  onUncaughtError: (error, info) => log.error('react.uncaught_error', error, { componentStack: info.componentStack }),
  onCaughtError: (error, info) => log.error('react.caught_error', error, { componentStack: info.componentStack }),
}).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
