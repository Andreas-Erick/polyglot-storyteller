import { useState } from 'react';
import { Icon } from '../../components/parts';
import { QUIZ_SIZE } from '../../lib/catalog';
import { lang } from '../../lib/languages';
import { useStore } from '../../lib/store';
import type { QuizQuestion, Shelf, Story } from '../../lib/types';

/**
 * "Check your understanding": questions about the story, written on request. The reader answers each one on their
 * own (typing is optional), shows the answer when ready, and says whether they got it. Nothing is graded by the app,
 * and the answers typed here are not kept.
 */

type Verdict = 'right' | 'wrong';

function QuestionItem(props: {
  question: QuizQuestion;
  n: number;
  target: string;
  native: string;
  rtl: boolean;
  revealed: boolean;
  verdict?: Verdict;
  onReveal: () => void;
  onVerdict: (verdict: Verdict) => void;
}) {
  const { question, n, target, native, revealed, verdict } = props;
  const [translated, setTranslated] = useState(false);
  const [typed, setTyped] = useState('');
  const dir = props.rtl ? 'rtl' : undefined;
  return (
    <li className={`quiz-q${verdict ? ` ${verdict}` : ''}`}>
      <span className="quiz-num" aria-hidden="true">
        {verdict === 'right' ? <Icon name="check" size={16} /> : n}
      </span>
      <div className="quiz-body">
        <p className="quiz-question" lang={target} dir={dir}>
          {question.question}
        </p>
        {question.questionTranslation &&
          (translated ? (
            <p className="quiz-tr" lang={native}>
              {question.questionTranslation}
            </p>
          ) : (
            <button type="button" className="quiz-link" onClick={() => setTranslated(true)}>
              Translate
            </button>
          ))}
        <textarea
          className="quiz-input"
          rows={2}
          lang={target}
          dir={dir}
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          placeholder="Your answer (optional)"
          aria-label={`Your answer to question ${n}`}
        />
        {revealed ? (
          <div className="quiz-answer">
            <span className="quiz-answer-label">Answer</span>
            <p lang={target} dir={dir}>
              {question.answer}
            </p>
            {question.answerTranslation && (
              <p className="quiz-tr" lang={native}>
                {question.answerTranslation}
              </p>
            )}
            <div className="quiz-verdict" role="group" aria-label="Did you get it?">
              <button type="button" className={`quiz-pill right${verdict === 'right' ? ' on' : ''}`} aria-pressed={verdict === 'right'} onClick={() => props.onVerdict('right')}>
                <Icon name="check" size={16} /> I got it
              </button>
              <button type="button" className={`quiz-pill wrong${verdict === 'wrong' ? ' on' : ''}`} aria-pressed={verdict === 'wrong'} onClick={() => props.onVerdict('wrong')}>
                Not quite
              </button>
            </div>
          </div>
        ) : (
          <button type="button" className="btn small quiz-reveal" onClick={props.onReveal}>
            <Icon name="eye" size={17} /> Show answer
          </button>
        )}
      </div>
    </li>
  );
}

/** One set of questions. Remounted when the questions change, so new questions start unanswered. */
function QuestionList(props: { story: Story; shelf: Shelf; questions: QuizQuestion[] }) {
  const { story, shelf, questions } = props;
  const setReading = useStore((s) => s.setReading);
  const [revealed, setRevealed] = useState<Set<number>>(new Set());
  const [verdicts, setVerdicts] = useState<Record<number, Verdict>>({});
  const target = lang(shelf.targetLang);
  const marked = Object.keys(verdicts).length;
  const right = Object.values(verdicts).filter((v) => v === 'right').length;
  const allMarked = marked === questions.length;

  return (
    <>
      <ol className="quiz-list">
        {questions.map((question, i) => (
          <QuestionItem
            key={i}
            question={question}
            n={i + 1}
            target={shelf.targetLang}
            native={shelf.nativeLang}
            rtl={Boolean(target.rtl)}
            revealed={revealed.has(i)}
            verdict={verdicts[i]}
            onReveal={() => setRevealed((r) => new Set(r).add(i))}
            onVerdict={(v) => setVerdicts((all) => ({ ...all, [i]: v }))}
          />
        ))}
      </ol>
      <div className="quiz-foot">
        {revealed.size < questions.length && (
          <button type="button" className="quiz-link" onClick={() => setRevealed(new Set(questions.map((_, i) => i)))}>
            Show all answers
          </button>
        )}
        {allMarked && (
          <div className={`quiz-score${right === questions.length ? ' perfect' : ''}`} role="status">
            <strong>
              {right} of {questions.length}
            </strong>{' '}
            {right === questions.length ? 'You understood all of it.' : right === 0 ? 'Worth another read.' : 'Reread the parts you missed.'}
            {right === questions.length && !story.completedAt && (
              <button type="button" className="btn small quiz-complete" onClick={() => setReading(story.id, 'completed')}>
                <Icon name="done" size={17} /> Mark Completed
              </button>
            )}
          </div>
        )}
      </div>
    </>
  );
}

export function QuizCard({ story, shelf }: { story: Story; shelf: Shelf }) {
  const makeQuiz = useStore((s) => s.makeQuiz);
  const quiz = story.quiz;
  const questions = quiz?.questions ?? [];
  const making = quiz?.state === 'making';
  const target = lang(shelf.targetLang);

  return (
    <section className="quiz" aria-labelledby="quiz-title">
      <header className="quiz-head">
        <span className="quiz-badge" aria-hidden="true">
          <Icon name="quiz" size={22} />
        </span>
        <div>
          <h2 id="quiz-title">Check your understanding</h2>
          <p>
            {questions.length > 0
              ? `Answer in ${target.name} on your own, then compare.`
              : `${QUIZ_SIZE[story.length]} short questions about the story, in ${target.name}. Answer them on your own, then show the answers.`}
          </p>
        </div>
      </header>

      {questions.length > 0 && !making && (
        <QuestionList key={questions.map((q) => q.question).join('\n')} story={story} shelf={shelf} questions={questions} />
      )}

      {making && (
        <div className="quiz-making" role="status">
          <span className="quiz-shimmer" />
          <span className="quiz-shimmer short" />
          <span className="quiz-making-text">Writing questions…</span>
        </div>
      )}

      {quiz?.state === 'failed' && quiz.error && <p className="quiz-error">{quiz.error}</p>}

      {!making &&
        (questions.length === 0 ? (
          <button type="button" className="btn primary wide" onClick={() => makeQuiz(story.id)}>
            <Icon name="sparkle" /> {quiz?.state === 'failed' ? 'Try again' : 'Write the questions'}
          </button>
        ) : (
          <button type="button" className="quiz-link quiz-again" onClick={() => makeQuiz(story.id)}>
            <Icon name="refresh" size={16} /> New questions
          </button>
        ))}
    </section>
  );
}
