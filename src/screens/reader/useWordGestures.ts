import { useRef, type KeyboardEvent, type MouseEvent, type PointerEvent } from 'react';

/** How long a word must be held before the detailed card opens. */
const LONG_PRESS_MS = 450;
/** Finger movement that turns a press into a scroll. */
const MOVE_TOLERANCE = 10;

/** A word in the story: sentence number and token index (-1 for the note attached to a whole sentence). */
export interface WordAt {
  s: number;
  t: number;
}

function wordAt(target: EventTarget | null): WordAt | null {
  const el = target instanceof Element ? target.closest<HTMLElement>('[data-s][data-t]') : null;
  if (!el) return null;
  return { s: Number(el.dataset.s), t: Number(el.dataset.t) };
}

/**
 * Turns pointer, mouse and keyboard input on the story's words into two intents:
 * - tap: a click, or Enter / Space on a focused word;
 * - hold: a long press that did not turn into a scroll, a right click, or Shift+Enter.
 * A sentence note (t = -1) only ever opens as a hold. Spread the returned handlers on the element holding the words.
 */
export function useWordGestures({ onTap, onHold }: { onTap: (at: WordAt) => void; onHold: (at: WordAt) => void }) {
  const press = useRef<{ timer: number; x: number; y: number; fired: boolean } | null>(null);
  const clear = () => {
    if (press.current) window.clearTimeout(press.current.timer);
  };
  const tapOrNote = (at: WordAt) => (at.t === -1 ? onHold(at) : onTap(at));

  return {
    onPointerDown: (e: PointerEvent) => {
      const at = wordAt(e.target);
      clear();
      press.current = null;
      if (!at || at.t === -1 || e.button !== 0) return;
      const state = { timer: 0, x: e.clientX, y: e.clientY, fired: false };
      state.timer = window.setTimeout(() => {
        state.fired = true;
        onHold(at);
        navigator.vibrate?.(8);
      }, LONG_PRESS_MS);
      press.current = state;
    },
    onPointerMove: (e: PointerEvent) => {
      const state = press.current;
      if (state && Math.hypot(e.clientX - state.x, e.clientY - state.y) > MOVE_TOLERANCE) clear();
    },
    onPointerUp: clear,
    onPointerCancel: clear,
    onClick: (e: MouseEvent) => {
      const at = wordAt(e.target);
      if (!at) return;
      // The click that ends a long press must not also count as a tap.
      if (press.current?.fired) {
        press.current = null;
        return;
      }
      tapOrNote(at);
    },
    onContextMenu: (e: MouseEvent) => {
      const at = wordAt(e.target);
      if (!at) return;
      e.preventDefault();
      clear();
      if (press.current) press.current.fired = true;
      onHold(at);
    },
    onKeyDown: (e: KeyboardEvent) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      const at = wordAt(e.target);
      if (!at || at.t === -1) return;
      e.preventDefault();
      if (e.shiftKey) onHold(at);
      else onTap(at);
    },
  };
}
