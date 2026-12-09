import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { coverEmblem, INTEREST_SUGGESTIONS, LEVEL_INFO } from '../lib/catalog';
import { LANGUAGES, lang } from '../lib/languages';
import { openOverlay } from '../lib/overlays';
import { useStore } from '../lib/store';
import { useCoverPicture } from './coverPicture';
import { isInProgress, isUnread, overallProgress, READING_INFO, readingOf, stageShort, stageText } from '../lib/status';
import { LEVELS, type Level, type Reading, type Story } from '../lib/types';

/* ------------------------------- basics ------------------------------- */

export function LevelChip({ level }: { level: Level }) {
  return (
    <span className={`chip lvl-${level.toLowerCase()}`} title={`${level}: ${LEVEL_INFO[level].name}`}>
      {level}
    </span>
  );
}

const ICONS = {
  back: 'M15 5l-7 7 7 7',
  more: 'M9 5l7 7-7 7',
  plus: 'M12 5v14M5 12h14',
  close: 'M6 6l12 12M18 6L6 18',
  out: 'M14 5h5v5M19 5l-8 8M11 7H6v11h11v-5',
  settings:
    'M12 15a3 3 0 100-6 3 3 0 000 6zM19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z',
  book: 'M4 19.5A2.5 2.5 0 016.5 17H20V3H6.5A2.5 2.5 0 004 5.5v14zM4 19.5A2.5 2.5 0 006.5 22H20v-5',
  sparkle: 'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3zM19 16l.7 1.8 1.8.7-1.8.7L19 21l-.7-1.8-1.8-.7 1.8-.7L19 16z',
  heart: 'M20.8 4.6a5.5 5.5 0 00-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 00-7.8 7.8l1 1.1L12 21l7.8-7.5 1-1.1a5.5 5.5 0 000-7.8z',
  pen: 'M12 20h9M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4 12.5-12.5z',
  shuffle: 'M16 3h5v5M4 20L21 3M21 16v5h-5M15 15l6 6M4 4l5 5',
  check: 'M5 12.5l4.5 4.5L19 7',
  key: 'M15 7a2 2 0 012 2M21 9a6 6 0 01-7.7 5.7L11 17H9v2H7v2H3v-3.6l6.3-6.3A6 6 0 1121 9z',
  trash: 'M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6',
  globe: 'M12 21a9 9 0 100-18 9 9 0 000 18zM3.6 9h16.8M3.6 15h16.8M12 3a14 14 0 010 18M12 3a14 14 0 000 18',
  swap: 'M7 16V4M3 8l4-4 4 4M17 8v12M21 16l-4 4-4-4',
  shield: 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z',
  phone: 'M7 2h10a1 1 0 011 1v18a1 1 0 01-1 1H7a1 1 0 01-1-1V3a1 1 0 011-1zM11 18h2',
  cpu: 'M9 9h6v6H9zM4 9h2M4 15h2M18 9h2M18 15h2M9 4v2M15 4v2M9 18v2M15 18v2M6 6h12v12H6z',
  arrow: 'M5 12h14M13 6l6 6-6 6',
  // Two upright books and one leaning against them.
  library: 'M4.5 4h3.5v16H4.5zM10 4h3.5v16H10zM15.6 5.4l3.2-.9 3.4 14.7-3.2.9z',
  play: 'M8 5.5v13l10.5-6.5z',
  flame: 'M12 3c.7 3.3 4.8 5.1 4.8 9.8a4.8 4.8 0 01-9.6 0c0-2.5 1.5-3.6 1.7-5.9 1.7.9 2.6 2.5 2.6 4.2 1-1.8 1.3-4.8.5-8.1z',
  dots: 'M5 12h.01M12 12h.01M19 12h.01',
  refresh: 'M20 12a8 8 0 1 1-2.34-5.66M20 4v5h-5',
  // An open book, for a story that has been read.
  read: 'M2 5.5c3-1.5 6.5-1.5 10 1v13c-3.5-2.5-7-2.5-10-1zM22 5.5c-3-1.5-6.5-1.5-10 1v13c3.5-2.5 7-2.5 10-1z',
  // A ring, for a story not read yet; with a tick inside, for a completed one.
  ring: 'M12 21a9 9 0 100-18 9 9 0 000 18z',
  done: 'M12 21a9 9 0 100-18 9 9 0 000 18zM8 12.3l2.8 2.8L16.2 9.6',
  // A speech bubble with a question mark, for the questions about a story.
  quiz: 'M21 12a8 8 0 01-11.6 7.1L4 20.5l1.4-4.9A8 8 0 1121 12zM9.6 9.6a2.5 2.5 0 014.8.9c0 1.6-2.4 2-2.4 3.4M12 16.6h.01',
  eye: 'M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12zM12 15a3 3 0 100-6 3 3 0 000 6z',
} as const;

export type IconName = keyof typeof ICONS;

/** A line icon. `filled` also fills the shape, for the selected tab and solid glyphs such as play. */
export function Icon({ name, size = 20, filled = false }: { name: IconName; size?: number; filled?: boolean }) {
  const solid = filled || name === 'play';
  const wide = name === 'dots';
  return (
    <svg className="icon" viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">
      <path
        d={ICONS[name]}
        fill={solid ? 'currentColor' : 'none'}
        fillOpacity={filled && name !== 'play' ? 0.22 : 1}
        stroke="currentColor"
        strokeWidth={wide ? 3.2 : 1.9}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function Screen(props: { children: ReactNode; className?: string; style?: CSSProperties }) {
  return (
    <div className={`screen ${props.className ?? ''}`} style={props.style}>
      {props.children}
    </div>
  );
}

/** A stable pseudo-random number from a string, so every book keeps its look. */
export function hashOf(text: string): number {
  let h = 0;
  for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) >>> 0;
  return h;
}

/* -------------------------------- cover ------------------------------- */

/**
 * A generated book cover: the level sets the colour and the story id the pattern. Depending on the cover setting it
 * also shows the story's emoji, or its drawn picture (with the emoji until the picture exists).
 */
export function Cover({
  story,
  size = 'md',
  lang: code,
  showState = true,
}: {
  story: Story;
  size?: 'sm' | 'md' | 'lg';
  lang?: string;
  /** False where the status is written next to the cover instead. */
  showState?: boolean;
}) {
  const h = hashOf(story.id);
  const busy = isInProgress(story);
  const failed = story.status === 'failed';
  const coverStyle = useStore((s) => s.settings.coverStyle);
  const picture = useCoverPicture(story.id, coverStyle === 'image' && story.cover?.state === 'ready');
  const emblem = coverStyle === 'color' || picture ? undefined : coverEmblem(story);
  const style = {
    '--px': `${15 + (h % 70)}%`,
    '--py': `${10 + ((h >> 3) % 60)}%`,
    '--rot': `${(h >> 5) % 360}deg`,
  } as CSSProperties;
  return (
    <div
      className={`cover lvl-${story.level.toLowerCase()} pat-${h % 4} ${size}${busy ? ' busy' : ''}${failed ? ' failed' : ''}${picture ? ' pictured' : ''}`}
      style={style}
      aria-hidden="true"
    >
      {picture && (
        <>
          <img className="cover-picture" src={picture} alt="" draggable={false} />
          <span className="cover-scrim" />
        </>
      )}
      <span className="cover-level">{story.level}</span>
      {isUnread(story) && <span className="cover-ribbon" />}
      {story.status === 'ready' && story.completedAt && (
        <span className="cover-done">
          <Icon name="check" size={size === 'sm' ? 11 : 14} />
        </span>
      )}
      {emblem && <span className="cover-emblem">{emblem}</span>}
      {size !== 'sm' && (
        <span className="cover-title" lang={story.title ? code : 'en'}>
          {story.title || story.topicLabel}
        </span>
      )}
      {showState && busy && size !== 'sm' && <span className="cover-state">{stageShort(story)}</span>}
      {showState && failed && size !== 'sm' && <span className="cover-state">Stopped</span>}
    </div>
  );
}

/* ------------------------------- reading ------------------------------ */

export const READING_ICON: Record<Reading, IconName> = { new: 'ring', read: 'read', completed: 'done' };

/**
 * Where the reader stands with a finished story, as large choices: read (there is more to get from it) or
 * completed (nothing left to get). The shelf also offers new, to undo a read by mistake.
 */
export function ReadingPicker(props: { story: Story; choices: Reading[]; onPick?: (reading: Reading) => void }) {
  const setReading = useStore((s) => s.setReading);
  const current = readingOf(props.story);
  // Only a choice the reader just made pops; the one already chosen appears still.
  const [picked, setPicked] = useState<Reading | null>(null);
  return (
    <div className={`reading-picker n${props.choices.length}`} role="radiogroup" aria-label="Where you are with this story">
      {props.choices.map((reading) => {
        const on = current === reading;
        return (
          <button
            key={reading}
            type="button"
            role="radio"
            aria-checked={on}
            className={`reading-opt ${reading}${on ? ' on' : ''}${on && picked === reading ? ' popped' : ''}`}
            onClick={() => {
              setPicked(reading);
              setReading(props.story.id, reading);
              props.onPick?.(reading);
            }}
          >
            <span className="reading-icon">
              <Icon name={READING_ICON[reading]} size={22} />
            </span>
            <span className="reading-text">
              <strong>{READING_INFO[reading].label}</strong>
              <span>{READING_INFO[reading].blurb}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

/* -------------------------------- sheet ------------------------------- */

/** How long a closing sheet animates out; matches .sheet-layer.closing in styles.css. */
const SHEET_EXIT_MS = 180;

const FOCUSABLE = 'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])';

/** A panel that slides up from the bottom on a phone and opens as a dialog on a wide screen. */
export function Sheet(props: {
  title: string;
  onClose: () => void;
  /** A function receives the sheet's own close, so a choice inside it can close it with the slide-out. */
  children: ReactNode | ((close: () => void) => ReactNode);
  footer?: ReactNode;
  /** Where focus goes on close when the button that opened the sheet is gone. */
  fallbackFocus?: () => HTMLElement | null | undefined;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(props.onClose);
  closeRef.current = props.onClose;
  const fallbackRef = useRef(props.fallbackFocus);
  fallbackRef.current = props.fallbackFocus;
  const [closing, setClosing] = useState(false);
  const exit = useRef<{ timer?: number; leaveStack?: () => void }>({});
  // Slide out, then tell the owner. The timer (not animationend) ends it, so it also closes with reduced motion.
  const close = () => {
    if (exit.current.timer !== undefined) return;
    exit.current.leaveStack?.();
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      closeRef.current();
      return;
    }
    setClosing(true);
    exit.current.timer = window.setTimeout(() => closeRef.current(), SHEET_EXIT_MS);
  };

  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const panel = panelRef.current;
    panel?.focus({ preventScroll: true });

    const closeOverlay = openOverlay(close);
    exit.current.leaveStack = closeOverlay;

    // Keep Tab inside the sheet while it is open. (Escape and Back go through the overlay stack.)
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Tab' || !panel) return;
      const focusable = [...panel.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.offsetParent !== null);
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (e.shiftKey && (document.activeElement === first || document.activeElement === panel)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    document.body.classList.add('locked');
    return () => {
      closeOverlay();
      window.clearTimeout(exit.current.timer);
      document.removeEventListener('keydown', onKey);
      document.body.classList.remove('locked');
      if (opener?.isConnected) opener.focus({ preventScroll: true });
      else fallbackRef.current?.()?.focus({ preventScroll: true });
    };
  }, []);

  return (
    <div className={`sheet-layer${closing ? ' closing' : ''}`}>
      <div className="sheet-backdrop" onClick={close} />
      <div ref={panelRef} className="sheet-panel" role="dialog" aria-modal="true" aria-label={props.title} tabIndex={-1}>
        <div className="sheet-grip" aria-hidden="true" />
        <header className="sheet-head">
          <h2>{props.title}</h2>
          <button type="button" className="round-btn" onClick={close} aria-label="Close">
            <Icon name="close" />
          </button>
        </header>
        <div className="sheet-body">{typeof props.children === 'function' ? props.children(close) : props.children}</div>
        {props.footer && <footer className="sheet-foot">{props.footer}</footer>}
      </div>
    </div>
  );
}

/* ------------------------------- pickers ------------------------------ */

export function LanguageSelect(props: { id: string; value: string; onChange: (code: string) => void; exclude?: string }) {
  return (
    <select id={props.id} value={props.value} onChange={(e) => props.onChange(e.target.value)}>
      {LANGUAGES.filter((l) => l.code !== props.exclude).map((l) => (
        <option key={l.code} value={l.code}>
          {l.name === l.native ? l.name : `${l.name} · ${l.native}`}
        </option>
      ))}
    </select>
  );
}

export function LevelPicker({ value, onChange, name }: { value: Level; onChange: (level: Level) => void; name: string }) {
  return (
    <div className="level-grid" role="radiogroup" aria-label="Level">
      {LEVELS.map((level) => (
        <label key={level} className={`level-tile lvl-${level.toLowerCase()}${value === level ? ' on' : ''}`}>
          <input type="radio" name={name} checked={value === level} onChange={() => onChange(level)} />
          <span className="level-code">{level}</span>
          <strong>{LEVEL_INFO[level].name}</strong>
          <span className="level-blurb">{LEVEL_INFO[level].blurb}</span>
        </label>
      ))}
    </div>
  );
}

/** A compact row of level pills. */
export function LevelPills({ value, onChange, name, mark }: { value: Level; onChange: (level: Level) => void; name: string; mark?: Level }) {
  return (
    <div className="level-pills" role="radiogroup" aria-label="Level">
      {LEVELS.map((level) => (
        <label key={level} className={`level-pill lvl-${level.toLowerCase()}${value === level ? ' on' : ''}`} title={LEVEL_INFO[level].name}>
          <input type="radio" name={name} checked={value === level} onChange={() => onChange(level)} />
          {level}
          {mark === level && (
            <span className="pill-dot">
              <span className="sr-only">(shelf level)</span>
            </span>
          )}
        </label>
      ))}
    </div>
  );
}

function guessNativeLanguage(): string {
  const preferred = (typeof navigator !== 'undefined' ? navigator.language : 'en').toLowerCase();
  const base = preferred.split('-')[0];
  const code = base === 'no' || base === 'nn' ? 'nb' : base;
  return LANGUAGES.some((l) => l.code === code) ? code : 'en';
}

/** Chooses the two languages and the level of a new shelf. */
export function ShelfForm(props: {
  submitLabel: string;
  onSubmit: (target: string, native: string, level: Level) => void;
  onCancel?: () => void;
  cancelLabel?: string;
}) {
  const [native, setNative] = useState(guessNativeLanguage);
  const [target, setTarget] = useState(() => (guessNativeLanguage() === 'is' ? 'en' : 'is'));
  const [level, setLevel] = useState<Level>('A1');
  const same = target === native;

  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        if (!same) props.onSubmit(target, native, level);
      }}
    >
      <div className="lang-pair">
        <label className="lang-box" htmlFor="target-lang">
          <span className="overline">I'm learning</span>
          <span className="lang-big" lang={target}>
            {lang(target).native}
          </span>
          <LanguageSelect id="target-lang" value={target} onChange={setTarget} />
        </label>
        <button
          type="button"
          className="round-btn swap"
          aria-label="Swap the languages"
          onClick={() => {
            setTarget(native);
            setNative(target);
          }}
        >
          <Icon name="swap" />
        </button>
        <label className="lang-box" htmlFor="native-lang">
          <span className="overline">Translate into</span>
          <span className="lang-big" lang={native}>
            {lang(native).native}
          </span>
          <LanguageSelect id="native-lang" value={native} onChange={setNative} />
        </label>
      </div>
      {same && <p className="error">Pick two different languages.</p>}

      <div className="stack-sm">
        <span className="overline">My level in {lang(target).name}</span>
        <LevelPicker name="shelf-level" value={level} onChange={setLevel} />
      </div>

      <div className="actions">
        <button type="submit" className="btn primary wide" disabled={same}>
          {props.submitLabel}
        </button>
        {props.onCancel && (
          <button type="button" className="btn ghost" onClick={props.onCancel}>
            {props.cancelLabel ?? 'Cancel'}
          </button>
        )}
      </div>
    </form>
  );
}

/** Pick interests from suggestions or type your own. */
export function InterestPicker({ value, onChange }: { value: string[]; onChange: (interests: string[]) => void }) {
  const [draft, setDraft] = useState('');
  const has = (item: string) => value.some((v) => v.toLowerCase() === item.toLowerCase());
  const toggle = (item: string) =>
    onChange(has(item) ? value.filter((v) => v.toLowerCase() !== item.toLowerCase()) : [...value, item]);
  const add = () => {
    const item = draft.trim().slice(0, 60);
    if (item && !has(item)) onChange([...value, item]);
    setDraft('');
  };
  const own = value.filter((v) => !INTEREST_SUGGESTIONS.some((s) => s.toLowerCase() === v.toLowerCase()));

  return (
    <div className="stack-sm">
      <div className="tags">
        {[...INTEREST_SUGGESTIONS, ...own].map((item) => (
          <button key={item} type="button" className={`tag${has(item) ? ' on' : ''}`} aria-pressed={has(item)} onClick={() => toggle(item)}>
            {has(item) && <Icon name="check" size={16} />}
            {item}
          </button>
        ))}
      </div>
      <div className="add-row">
        <input
          type="text"
          value={draft}
          placeholder="Add your own, e.g. Viking history"
          aria-label="Add your own interest"
          maxLength={60}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              add();
            }
          }}
        />
        <button type="button" className="round-btn filled" onClick={add} disabled={!draft.trim()} aria-label="Add interest">
          <Icon name="plus" />
        </button>
      </div>
    </div>
  );
}

/** A delete button that asks once more before it acts. */
export function ConfirmButton(props: { label: string; confirmLabel: string; onConfirm: () => void; className?: string }) {
  const [asking, setAsking] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  if (!asking) {
    return (
      <button
        type="button"
        className={props.className ?? 'btn ghost small'}
        onClick={() => {
          setAsking(true);
          timer.current = window.setTimeout(() => setAsking(false), 5000);
        }}
      >
        {props.label}
      </button>
    );
  }
  // "Keep" takes the place of the button that was pressed, so a double tap can never confirm.
  return (
    <span className="confirm">
      <button
        type="button"
        className="btn ghost small"
        autoFocus
        onClick={() => {
          window.clearTimeout(timer.current);
          setAsking(false);
        }}
      >
        Keep
      </button>
      <button type="button" className="btn danger small" onClick={props.onConfirm}>
        {props.confirmLabel}
      </button>
    </span>
  );
}

/* ------------------------------ progress ------------------------------ */

/** A progress bar with the current step written under it. */
export function StageMeter({ story }: { story: Story }) {
  return (
    <span className="stage" role="status">
      <span className="bar" aria-hidden="true">
        {/* Slid in from the left rather than widened: moving it costs no layout, and the rounded end keeps its shape. */}
        <span style={{ transform: `translateX(${Math.round(overallProgress(story) * 100) - 100}%)` }} />
      </span>
      <span className="stage-text">{stageText(story)}</span>
    </span>
  );
}
