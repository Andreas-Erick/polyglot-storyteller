import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { Icon, LevelChip, ReadingPicker, Screen } from '../components/parts';
import { LENGTH_INFO, nextLevel, pick } from '../lib/catalog';
import { lang } from '../lib/languages';
import { openOverlay } from '../lib/overlays';
import { useStore } from '../lib/store';
import { streakOf } from '../lib/streak';
import { CheckReport } from './reader/CheckReport';
import { GlossCard, type Selection } from './reader/GlossCard';
import { placeCard } from './reader/placeCard';
import { QuizCard } from './reader/QuizCard';
import { usePageTone } from './reader/usePageTone';
import { useWordGestures, type WordAt } from './reader/useWordGestures';
import { nextTone, toneInfo } from '../lib/pageTone';
import type { Sentence, Story, TopicSpec } from '../lib/types';
import { go, href } from '../router';

const NO_SPACE_LANGUAGES = new Set(['ja', 'zh', 'th']);

const lessMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Smooth scrolling, unless the reader asked for less motion. */
function scrollBehavior(): ScrollBehavior {
  return lessMotion() ? 'auto' : 'smooth';
}

/** How long the phone word sheet takes to slide away; matches .gloss-card.sheet.leaving in styles.css. */
const SHEET_EXIT_MS = 180;


/* ------------------------------ sentence ------------------------------ */

const SentenceView = memo(function SentenceView(props: {
  sentence: Sentence;
  n: number;
  /** Token index of the open word in this sentence, -1 for its note, null for none. */
  active: number | null;
  /** True while the detailed card for this sentence is open. */
  lit: boolean;
}) {
  const { sentence, n, active, lit } = props;
  return (
    <span className={`sentence${lit ? ' lit' : ''}`}>
      {(sentence.tokens ?? [{ t: sentence.text, w: false }]).map((token, t) =>
        token.w ? (
          <span
            key={t}
            className={`w${active === t ? ' on' : ''}${token.gloss?.unsure !== undefined ? ' unsure' : ''}${token.gloss ? '' : ' bare'}`}
            data-s={n}
            data-t={t}
            role="button"
            tabIndex={0}
          >
            {token.t}
          </span>
        ) : (
          token.t
        ),
      )}
      {sentence.flag && (
        <button
          type="button"
          className={`flag${active === -1 ? ' on' : ''}`}
          data-s={n}
          data-t={-1}
          aria-label="Note about this sentence"
        >
          ?
        </button>
      )}
    </span>
  );
});

/* ------------------------------- reader ------------------------------- */

function useNarrowScreen(): boolean {
  const query = '(max-width: 640px)';
  const [narrow, setNarrow] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const media = window.matchMedia(query);
    const listener = () => setNarrow(media.matches);
    media.addEventListener('change', listener);
    return () => media.removeEventListener('change', listener);
  }, []);
  return narrow;
}

export function Reader({ storyId }: { storyId: string }) {
  const story = useStore((s) => s.stories[storyId]);
  const shelf = useStore((s) => s.shelves.find((x) => x.id === story?.shelfId));
  const textScale = useStore((s) => s.settings.textScale);
  const pageTone = useStore((s) => s.settings.pageTone);
  const readingDays = useStore((s) => s.settings.readingDays);
  const allStories = useStore((s) => s.stories);
  const interests = useStore((s) => s.settings.interests);
  const updateSettings = useStore((s) => s.updateSettings);
  const markRead = useStore((s) => s.markRead);
  const requestStory = useStore((s) => s.requestStory);

  const [selection, setSelection] = useState<Selection | null>(null);
  const [cardStyle, setCardStyle] = useState<CSSProperties>({ visibility: 'hidden' });
  const pageRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const narrow = useNarrowScreen();
  usePageTone(pageTone);
  const sheet = narrow && selection?.mode === 'detail';

  // The phone sheet slides away before it unmounts; the short card and the desktop card close at once.
  const [leaving, setLeaving] = useState(false);
  const leaveTimer = useRef<number | undefined>(undefined);
  const sheetNow = useRef(sheet);
  sheetNow.current = sheet;
  const stopLeaving = () => {
    window.clearTimeout(leaveTimer.current);
    leaveTimer.current = undefined;
    setLeaving(false);
  };
  const closeCard = useCallback(() => {
    if (leaveTimer.current !== undefined) return;
    if (!sheetNow.current || lessMotion()) {
      setSelection(null);
      return;
    }
    setLeaving(true);
    leaveTimer.current = window.setTimeout(() => {
      leaveTimer.current = undefined;
      setLeaving(false);
      setSelection(null);
    }, SHEET_EXIT_MS);
  }, []);
  useEffect(() => () => window.clearTimeout(leaveTimer.current), []);

  // Place the card above the word, or below it when there is no room.
  // On a phone the detailed card is a sheet at the bottom of the screen.
  useLayoutEffect(() => {
    if (!selection) {
      setCardStyle({ visibility: 'hidden' });
      return;
    }
    const find = () => ({
      page: pageRef.current,
      card: cardRef.current,
      anchor: pageRef.current?.querySelector(`[data-s="${selection.s}"][data-t="${selection.t}"]`),
    });
    if (sheet) {
      setCardStyle({});
      // Keep the word visible above the sheet.
      const { card, anchor } = find();
      if (card && anchor) {
        const limit = window.innerHeight - card.offsetHeight - 16;
        const bottom = anchor.getBoundingClientRect().bottom;
        if (bottom > limit) window.scrollBy({ top: bottom - limit + 24, behavior: scrollBehavior() });
      }
      return;
    }
    const place = () => {
      const { page, card, anchor } = find();
      if (!page || !card || !anchor) return;
      const word = anchor.getBoundingClientRect();
      const pageBox = page.getBoundingClientRect();
      const at = placeCard({
        anchor: word,
        page: pageBox,
        card: { width: card.offsetWidth, height: card.offsetHeight },
        barBottom: document.querySelector('.reader-bar')?.getBoundingClientRect().bottom ?? 0,
      });
      // The card grows out of the word: from its centre, rising when above it and dropping when below.
      const below = at.top > word.top - pageBox.top;
      const originX = word.left + word.width / 2 - pageBox.left - at.left;
      setCardStyle({
        ...at,
        transformOrigin: `${Math.round(originX)}px ${below ? 'top' : 'bottom'}`,
        '--pop-y': below ? '-6px' : '6px',
      } as CSSProperties);
    };
    place();
    // A tall card that opens below the word may run off the screen.
    const frame = requestAnimationFrame(() => cardRef.current?.scrollIntoView({ block: 'nearest', behavior: scrollBehavior() }));
    window.addEventListener('resize', place);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', place);
    };
  }, [selection, sheet, textScale]);

  // Close with Escape or Back (through the overlay stack), or on a tap outside the card and the words.
  const hasSelection = selection !== null;
  useEffect(() => (hasSelection ? openOverlay(closeCard) : undefined), [hasSelection, closeCard]);
  useEffect(() => {
    if (!selection) return;
    const onPointer = (e: PointerEvent) => {
      const target = e.target instanceof Element ? e.target : null;
      if (target?.closest('.gloss-card') || target?.closest('[data-s][data-t]')) return;
      closeCard();
    };
    document.addEventListener('pointerdown', onPointer);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
    };
  }, [selection, closeCard]);

  const open = (at: WordAt, mode: Selection['mode']) => {
    // A word tapped while the sheet slides away opens straight away.
    stopLeaving();
    setCardStyle({ visibility: 'hidden' });
    setSelection({ ...at, mode });
  };
  const gestures = useWordGestures({
    // Tapping the word whose short card is open closes it again.
    onTap: (at) =>
      selection?.s === at.s && selection.t === at.t && selection.mode === 'quick' ? closeCard() : open(at, 'quick'),
    onHold: (at) => open(at, 'detail'),
  });

  // Reaching the end of the story marks it as read.
  const ready = story?.status === 'ready';
  useEffect(() => {
    const end = endRef.current;
    if (!end || !ready) return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) markRead(storyId);
    });
    observer.observe(end);
    return () => observer.disconnect();
  }, [storyId, ready, markRead]);

  if (!story || !shelf || story.status !== 'ready') {
    return (
      <Screen>
        <div className="p-empty">
          <h1>{story ? 'This story is still being written' : 'This story no longer exists'}</h1>
          <p className="muted">{story ? 'It opens here as soon as the last check is done.' : 'It may have been deleted on this device.'}</p>
          <a className="btn primary" href={href(story ? { name: 'shelf', id: story.shelfId } : { name: 'home' })}>
            {story ? 'Back to the shelf' : 'Back to the library'}
          </a>
        </div>
      </Screen>
    );
  }

  const target = lang(shelf.targetLang);
  const joiner = NO_SPACE_LANGUAGES.has(target.code) ? '' : ' ';

  const paragraphs: { n: number; sentence: Sentence }[][] = [];
  story.sentences.forEach((sentence, n) => {
    if (sentence.p < 0) return;
    (paragraphs[sentence.p] ??= []).push({ n, sentence });
  });

  const activeFor = (n: number) => (selection?.s === n ? selection.t : null);
  const litFor = (n: number) => selection?.s === n && selection.mode === 'detail';
  const setScale = (delta: number) =>
    updateSettings({ textScale: Math.min(1.5, Math.max(0.85, Math.round((textScale + delta) * 100) / 100)) });

  const tone = toneInfo(pageTone);
  const toneAfter = toneInfo(nextTone(pageTone));

  const streak = streakOf(readingDays ?? [], Object.values(allStories), Date.now());

  const up = nextLevel(story.level);
  const another = (level: Story['level']) => {
    const topic: TopicSpec = interests.length > 0 ? { kind: 'interest', text: pick(interests) } : { kind: 'surprise' };
    requestStory(shelf.id, { level, length: level === story.level ? story.length : 'short', topic });
    go({ name: 'shelf', id: shelf.id });
  };

  return (
    // The text size reaches the questions after the story too, not only the story itself.
    <Screen className="reader" style={{ '--scale': textScale } as CSSProperties}>
      <header className="appbar reader-bar">
        <a className="round-btn" href={href({ name: 'shelf', id: shelf.id })} aria-label={`Back to the ${target.name} shelf`}>
          <Icon name="back" />
        </a>
        <span className="reader-bar-title">{target.native}</span>
        <div className="text-size" role="group" aria-label="Page colour and text size">
          <button
            type="button"
            className="tone-btn"
            onClick={() => updateSettings({ pageTone: toneAfter.id })}
            aria-label={`Page colour: ${tone.label}. Switch to ${toneAfter.label}`}
            title={`Page colour: ${tone.label}`}
          >
            <span className={`tone-swatch ${tone.id}`} aria-hidden="true" />
          </button>
          <button type="button" onClick={() => setScale(-0.1)} disabled={textScale <= 0.85} aria-label="Smaller text">
            A
          </button>
          <button type="button" className="big-a" onClick={() => setScale(0.1)} disabled={textScale >= 1.5} aria-label="Larger text">
            A
          </button>
        </div>
      </header>

      <div
        ref={pageRef}
        className="page"
        style={{ '--scale': textScale } as CSSProperties}
        dir={target.rtl ? 'rtl' : undefined}
        {...gestures}
      >
        <h1 className="story-heading" lang={target.code}>
          <SentenceView sentence={story.sentences[0]} n={0} active={activeFor(0)} lit={litFor(0)} />
        </h1>
        <p className="story-facts" dir="ltr">
          <LevelChip level={story.level} />
          <span>
            {LENGTH_INFO[story.length].label} story, {story.topicLabel}
          </span>
        </p>
        <p className="how-to" dir="ltr">
          <span className="how-chip">Tap</span> a word for its meaning · <span className="how-chip">Hold</span> for grammar and the whole sentence
        </p>

        <div className="story-text" lang={target.code}>
          {paragraphs.map((paragraph, p) => (
            <p key={p}>
              {paragraph.map(({ n, sentence }, i) => (
                <span key={n}>
                  {i > 0 && joiner}
                  <SentenceView sentence={sentence} n={n} active={activeFor(n)} lit={litFor(n)} />
                </span>
              ))}
            </p>
          ))}
        </div>

        {selection && (
          <GlossCard
            // A new word or a switch to the details opens a new card from its word, instead of moving the old one.
            key={`${selection.s}:${selection.t}:${selection.mode}`}
            story={story}
            shelf={shelf}
            selection={selection}
            sheet={Boolean(sheet)}
            cardRef={cardRef}
            style={sheet ? {} : cardStyle}
            onMore={() => open({ s: selection.s, t: selection.t }, 'detail')}
            leaving={leaving}
            onClose={closeCard}
          />
        )}
      </div>

      <div ref={endRef} className="story-end">
        <div className="card finish-card">
          <span className="big-emoji" aria-hidden="true">🎉</span>
          <h2>You finished the story</h2>
          {streak.readToday && streak.days > 0 && (
            <p className="finish-streak">
              <Icon name="flame" size={18} filled />
              {streak.days === 1 ? 'Day one of a new reading streak.' : `That's ${streak.days} days in a row.`}
            </p>
          )}
          <p className="finish-ask">Is there more to get from it?</p>
          <ReadingPicker story={story} choices={['read', 'completed']} />
          <div className="finish-actions">
            <button type="button" className="btn primary wide" onClick={() => another(story.level)}>
              <Icon name="sparkle" /> Another {story.level} story
            </button>
            {up && (
              <button type="button" className="btn wide" onClick={() => another(up)}>
                Level up: try {up}
              </button>
            )}
            <a className="btn ghost wide" href={href({ name: 'shelf', id: shelf.id })}>
              Back to the shelf
            </a>
          </div>
        </div>
        <QuizCard story={story} shelf={shelf} />
        <CheckReport story={story} shelf={shelf} />
      </div>
    </Screen>
  );
}
