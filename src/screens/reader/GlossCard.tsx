import type { CSSProperties, RefObject } from 'react';
import { Icon } from '../../components/parts';
import { dictionaryLink } from '../../lib/dictionary';
import type { Shelf, Story } from '../../lib/types';

/** Which word (or sentence note) is open, and how much the card shows. */
export interface Selection {
  s: number;
  /** Token index, or -1 for the note attached to a whole sentence. */
  t: number;
  mode: 'quick' | 'detail';
}

/** The card for a tapped word: a one-line translation, or the details (grammar, sentence, dictionary links). */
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

export function GlossCard(props: {
  story: Story;
  shelf: Shelf;
  selection: Selection;
  sheet: boolean;
  /** True while the phone sheet slides away. */
  leaving?: boolean;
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
      className={`gloss-card detail${sheet ? ' sheet' : ''}${props.leaving ? ' leaving' : ''}`}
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
