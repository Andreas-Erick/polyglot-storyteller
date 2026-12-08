import { estimateCost, modelInfo } from '../../lib/catalog';
import type { Shelf, Story } from '../../lib/types';

/** "How this story was checked": corrections, doubts, the model and the rough cost. */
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

export function CheckReport({ story, shelf }: { story: Story; shelf: Shelf }) {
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
        {story.usage.output.toLocaleString()} out, {cost === null ? 'price unknown to the app.' : `roughly $${cost.toFixed(2)} at list prices.`}
      </p>
    </details>
  );
}
