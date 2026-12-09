import { useEffect } from 'react';
import { Capacitor } from '@capacitor/core';
import { PAGE_TONES, toneInfo } from '../../lib/pageTone';
import type { PageTone } from '../../lib/types';

/** Paints the browser's theme colour and, in the Android app, the status bar to match the canvas. */
function paintSystemBars(ground: string, light: boolean): void {
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', ground);
  if (Capacitor.isNativePlatform()) void import('../../native').then(({ paintStatusBar }) => paintStatusBar(ground, light));
}

/**
 * While the reader is open, recolours the whole canvas to the reader's page tone (html[data-page] in styles.css),
 * so the bars, word cards and questions follow the page. Leaving the reader puts the dark canvas back.
 */
export function usePageTone(tone: PageTone): void {
  useEffect(() => {
    const info = toneInfo(tone);
    const root = document.documentElement;
    if (info.id === 'night') delete root.dataset.page;
    else root.dataset.page = info.id;
    paintSystemBars(info.ground, info.light);
  }, [tone]);

  useEffect(
    () => () => {
      delete document.documentElement.dataset.page;
      paintSystemBars(PAGE_TONES[0].ground, false);
    },
    [],
  );
}
