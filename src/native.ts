import { App } from '@capacitor/app';
import { StatusBar, Style } from '@capacitor/status-bar';
import { closeTopOverlay } from './lib/overlays';

/** Android-only setup: status bar icons, and the hardware back button. */
export async function setupNative(): Promise<void> {
  // The app's frame is near-black in light and dark mode alike, so the status bar
  // always needs light icons (Style.Dark means "content for a dark background").
  void StatusBar.setStyle({ style: Style.Dark }).catch(() => {});
  void StatusBar.setBackgroundColor({ color: '#0E0E12' }).catch(() => {});

  // Back closes an open sheet first, then walks back through the screens, then leaves the app.
  await App.addListener('backButton', ({ canGoBack }) => {
    if (closeTopOverlay()) return;
    if (canGoBack && window.location.hash && window.location.hash !== '#/') window.history.back();
    else void App.exitApp();
  });
}
