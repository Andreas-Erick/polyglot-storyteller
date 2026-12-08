import { memo, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type RefObject } from 'react';
import { Icon, LevelChip, Screen } from '../components/parts';
import { LENGTH_INFO, estimateCost, modelInfo, nextLevel, pick } from '../lib/catalog';
import { dictionaryLink } from '../lib/dictionary';
import { lang } from '../lib/languages';
import { openOverlay } from '../lib/overlays';
import { useStore } from '../lib/store';
import { placeCard } from './reader/placeCard';
import { useWordGestures, type WordAt } from './reader/useWordGestures';
import type { Sentence, Shelf, Story, TopicSpec } from '../lib/types';
import { go, href } from '../router';

const NO_SPACE_LANGUAGES = new Set(['ja', 'zh', 'th']);

/** Smooth scrolling, unless the reader asked for less motion. */
function scrollBehavior(): ScrollBehavior {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
}

interface Selection {
  s: number;
  /** Token index, or -1 for the note attached to a whole sentence. */
  t: number;
  mode: 'quick' | 'detail';
}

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

/* -------------------------------- card -------------------------------- */

function DictionaryButton({ shelf, word, primary }: { shelf: Shelf; word: string; primary?: boolean }) {
  const link = dictionaryLink(shelf.targetLang, shelf.nativeLang, word);
  return (
    <a className={`btn${primary ? ' primary' : ''}`} href={link.url} target="_blank" rel="noreferrer" title={`${link.pair} dictionary`}>
      <span>
        Look up <span lang={shelf.targetLang}>“{word}”</span> on {link.site}
      </span>
      <Icon name="out" />
    </a>
  );
}

function GlossCard(props: {
  story: Story;
  shelf: Shelf;
  selection: Selection;
  sheet: boolean;
  cardRef: RefObject<HTMLDivElement | null>;
  style: CSSProperties;
  onMore: () => void;
  onClose: () => void;
}) {
  const { story, shelf, selection, sheet } = props;
  const sentence = story.sentences[selection.s];
  const token = selection.t >= 0 ? sentence?.tokens?.[selection.t] : undefined;
  const gloss = token?.gloss;
  const detail = selection.mode === 'detail';
  const locale = shelf.targetLang;
  const lemmaDiffers = Boolean(gloss?.lemma) && gloss!.lemma.toLocaleLowerCase(locale) !== token!.t.toLocaleLowerCase(locale);

  if (!sentence) return null;

  if (!detail && token) {
    return (
      <div ref={props.cardRef} className="gloss-card quick" style={props.style} role="status" dir="ltr">
        <div className="quick-text" lang={shelf.nativeLang}>
          <strong>{gloss ? gloss.gloss : 'No translation saved'}</strong>
          {gloss && lemmaDiffers && (
            <span className="quick-lemma" lang={locale}>
              {gloss.lemma}
            </span>
          )}
        </div>
        {gloss?.unsure !== undefined && <span className="dot" title="Not fully verified" aria-label="Not fully verified" />}
        <button type="button" className="icon-btn" onClick={props.onMore} aria-label="More about this word">
          <Icon name="more" />
        </button>
      </div>
    );
  }

  return (
    <div
      ref={props.cardRef}
      className={`gloss-card detail${sheet ? ' sheet' : ''}`}
      style={props.style}
      dir="ltr"
      role="dialog"
      aria-label={token ? `About the word ${token.t}` : 'About this sentence'}
    >
      {sheet && <div className="sheet-grip" aria-hidden="true" />}
      <button type="button" className="icon-btn close" onClick={props.onClose} aria-label="Close">
        <Icon name="close" />
      </button>

      {token && (
        <>
          <p className="card-word" lang={locale}>
            {token.t}
          </p>
          {gloss ? (
            <>
              <p className="card-gloss" lang={shelf.nativeLang}>
                {gloss.gloss}
              </p>
              <dl className="card-facts">
                {gloss.lemma && (
                  <>
                    <dt>Dictionary form</dt>
                    <dd className="lemma" lang={locale}>{gloss.lemma}</dd>
                  </>
                )}
                {gloss.note && (
                  <>
                    <dt>Grammar</dt>
                    <dd lang={shelf.nativeLang}>{gloss.note}</dd>
                  </>
                )}
                {gloss.phrase && (
                  <>
                    <dt>Expression</dt>
                    <dd>{gloss.phrase}</dd>
                  </>
                )}
              </dl>
              {gloss.unsure !== undefined && (
                <p className="card-warning">
                  <strong>Not fully verified.</strong> {gloss.unsure || 'The translator was not certain about this word.'} Check it in
                  the dictionary.
                </p>
              )}
            </>
          ) : (
            <p className="card-warning">No translation was saved for this word. Look it up in the dictionary.</p>
          )}
        </>
      )}

      {sentence.flag && (
        <p className="card-warning">
          <strong>This sentence could not be fully verified.</strong> <span lang={shelf.nativeLang}>{sentence.flag}</span>
        </p>
      )}

      {sentence.translation && (
        <div className="card-sentence">
          <span className="card-label">{selection.s === 0 ? 'The title' : 'The whole sentence'}</span>
          <p lang={shelf.nativeLang}>{sentence.translation}</p>
        </div>
      )}

      {token && (
        <div className="card-actions">
          <DictionaryButton shelf={shelf} word={gloss?.lemma || token.t} primary />
          {lemmaDiffers && <DictionaryButton shelf={shelf} word={token.t} />}
        </div>
      )}
    </div>
  );
}

/* ---------------------------- check report ---------------------------- */

const CATEGORY_TEXT: Record<string, string> = {
  grammar: 'Grammar',
  spelling: 'Spelling',
  word_choice: 'Word choice',
  unnatural: 'Naturalness',
  meaning: 'Meaning',
  level: 'Level',
  fact: 'Fact',
};

const LEVEL_FIT_TEXT: Record<string, string> = {
  fits: 'fits the level',
  slightly_hard: 'runs slightly hard for the level',
  too_hard: 'is too hard for the level',
  too_easy: 'is easy for the level',
};

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

function CheckReport({ story, shelf }: { story: Story; shelf: Shelf }) {
  const review = story.review;
  const glosses = story.glossReport;
  const flagged = story.sentences.filter((s) => s.flag).length;
  const cost = estimateCost(story.model, story.usage);
  return (
    <details className="report">
      <summary>How this story was checked</summary>
      {review && (
        <>
          <p>
            A second pass proofread the text{review.rounds > 1 ? ' twice' : ''} and corrected{' '}
            {plural(review.issues.length, 'sentence', 'sentences')}. Its confidence that no errors remain is{' '}
            <strong>{review.confidence}</strong>, and it found that the story {LEVEL_FIT_TEXT[review.levelFit]}.
            {flagged > 0 && ` ${plural(flagged, 'sentence is', 'sentences are')} marked with a question mark because the checkers could not verify ${flagged === 1 ? 'it' : 'them'}.`}
          </p>
          {review.issues.length > 0 && (
            <ul className="fixes">
              {review.issues.map((issue, i) => (
                <li key={i}>
                  <span className="fix-kind">{CATEGORY_TEXT[issue.category] ?? issue.category}</span>
                  <del lang={shelf.targetLang}>{issue.before}</del>
                  <ins lang={shelf.targetLang}>{issue.after}</ins>
                  <span className="fix-why" lang={shelf.nativeLang}>
                    {issue.explanation}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      {glosses && (
        <p>
          A separate pass checked every word translation: {plural(glosses.corrections, 'correction', 'corrections')},{' '}
          {plural(glosses.unsure, 'word', 'words')} marked for double-checking (dotted underline)
          {glosses.missing > 0 ? `, ${plural(glosses.missing, 'word', 'words')} without a translation` : ''}.
        </p>
      )}
      <p>
        Two checks catch most mistakes, not all of them. When a word matters to you, hold it and open the dictionary.
      </p>
      <p className="muted">
        Written with {modelInfo(story.model).label}. {story.usage.input.toLocaleString()} tokens in,{' '}
        {story.usage.output.toLocaleString()} out, roughly ${cost.toFixed(2)} at list prices.
      </p>
    </details>
  );
}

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
  const sheet = narrow && selection?.mode === 'detail';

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
      setCardStyle(
        placeCard({
          anchor: anchor.getBoundingClientRect(),
          page: page.getBoundingClientRect(),
          card: { width: card.offsetWidth, height: card.offsetHeight },
          barBottom: document.querySelector('.reader-bar')?.getBoundingClientRect().bottom ?? 0,
        }),
      );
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
  useEffect(() => (hasSelection ? openOverlay(() => setSelection(null)) : undefined), [hasSelection]);
  useEffect(() => {
    if (!selection) return;
    const onPointer = (e: PointerEvent) => {
      const target = e.target instanceof Element ? e.target : null;
      if (target?.closest('.gloss-card') || target?.closest('[data-s][data-t]')) return;
      setSelection(null);
    };
    document.addEventListener('pointerdown', onPointer);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
    };
  }, [selection]);

  const open = (at: WordAt, mode: Selection['mode']) => {
    setCardStyle({ visibility: 'hidden' });
    setSelection({ ...at, mode });
  };
  const gestures = useWordGestures({
    // Tapping the word whose short card is open closes it again.
    onTap: (at) =>
      selection?.s === at.s && selection.t === at.t && selection.mode === 'quick' ? setSelection(null) : open(at, 'quick'),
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

  const up = nextLevel(story.level);
  const another = (level: Story['level']) => {
    const topic: TopicSpec = interests.length > 0 ? { kind: 'interest', text: pick(interests) } : { kind: 'surprise' };
    requestStory(shelf.id, { level, length: level === story.level ? story.length : 'short', topic });
    go({ name: 'shelf', id: shelf.id });
  };

  return (
    <Screen className="reader">
      <header className="appbar reader-bar">
        <a className="round-btn" href={href({ name: 'shelf', id: shelf.id })} aria-label={`Back to the ${target.name} shelf`}>
          <Icon name="back" />
        </a>
        <span className="reader-bar-title">{target.native}</span>
        <div className="text-size" role="group" aria-label="Text size">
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
            story={story}
            shelf={shelf}
            selection={selection}
            sheet={Boolean(sheet)}
            cardRef={cardRef}
            style={sheet ? {} : cardStyle}
            onMore={() => open({ s: selection.s, t: selection.t }, 'detail')}
            onClose={() => setSelection(null)}
          />
        )}
      </div>

      <div ref={endRef} className="story-end">
        <div className="card finish-card">
          <span className="big-emoji" aria-hidden="true">🎉</span>
          <h2>You finished the story</h2>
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
        <CheckReport story={story} shelf={shelf} />
      </div>
    </Screen>
  );
}
