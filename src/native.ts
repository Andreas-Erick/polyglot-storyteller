import { App } from '@capacitor/app';
import { StatusBar, Style } from '@capacitor/status-bar';
import { closeTopOverlay } from './lib/overlays';

/** Colours the status bar to the canvas under it. Style.Dark means "content for a dark background". */
export function paintStatusBar(color: string, lightCanvas: boolean): void {
  void StatusBar.setStyle({ style: lightCanvas ? Style.Light : Style.Dark }).catch(() => {});
  void StatusBar.setBackgroundColor({ color }).catch(() => {});
}

/** Android-only setup: status bar icons, and the hardware back button. */
export async function setupNative(): Promise<void> {
  // The app's frame is near-black in light and dark mode alike, so the status bar
  // starts with light icons; only the reader's Sepia and Paper pages switch them (paintStatusBar).
  paintStatusBar('#0E0C0A', false);

  // Back closes an open sheet first, then walks back through the screens, then leaves the app.
  await App.addListener('backButton', ({ canGoBack }) => {
    if (closeTopOverlay()) return;
    if (canGoBack && window.location.hash && window.location.hash !== '#/') window.history.back();
    else void App.exitApp();
  });
}
