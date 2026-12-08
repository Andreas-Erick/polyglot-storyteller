/**
 * Everything that sits on top of a screen and can be dismissed (a sheet, the word card) registers here.
 * Escape and Android's back button close whichever was opened last, without knowing what it is.
 */

const stack: (() => void)[] = [];

/** Registers an open overlay. Call the returned function when it closes or unmounts. */
export function openOverlay(close: () => void): () => void {
  const entry = () => close();
  stack.push(entry);
  return () => {
    const i = stack.lastIndexOf(entry);
    if (i >= 0) stack.splice(i, 1);
  };
}

/** Closes the overlay opened last. Returns false when nothing was open. */
export function closeTopOverlay(): boolean {
  const top = stack.at(-1);
  if (!top) return false;
  top();
  return true;
}

/** Makes Escape close the top overlay. Installed once, at startup. */
export function closeOverlaysOnEscape(target: Pick<Document, 'addEventListener'> = document): void {
  target.addEventListener('keydown', (event) => {
    if ((event as KeyboardEvent).key === 'Escape' && closeTopOverlay()) event.preventDefault();
  });
}
