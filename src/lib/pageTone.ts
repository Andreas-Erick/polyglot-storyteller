import type { PageTone } from './types';

export interface PageToneInfo {
  id: PageTone;
  label: string;
  /** The canvas colour, for the browser's theme colour and the Android status bar. Matches html[data-page] in styles.css. */
  ground: string;
  /** True when the canvas is light, so the system bars need dark icons. */
  light: boolean;
}

/** The reader's page colours, in the order the reader bar's button steps through them. */
export const PAGE_TONES: readonly PageToneInfo[] = [
  { id: 'night', label: 'Night', ground: '#0E0C0A', light: false },
  { id: 'sepia', label: 'Sepia', ground: '#EEE1CC', light: true },
  { id: 'paper', label: 'Paper', ground: '#F8F5F0', light: true },
];

export function toneInfo(tone: PageTone | undefined): PageToneInfo {
  return PAGE_TONES.find((t) => t.id === tone) ?? PAGE_TONES[0];
}

/** The tone after this one, wrapping round to Night. */
export function nextTone(tone: PageTone | undefined): PageTone {
  const i = PAGE_TONES.indexOf(toneInfo(tone));
  return PAGE_TONES[(i + 1) % PAGE_TONES.length].id;
}
