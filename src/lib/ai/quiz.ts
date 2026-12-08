import type { QuizQuestion, Shelf, Story, Usage } from '../types';
import { StoryError, type AiCaller } from './caller';
import { QUIZ_SIZE } from '../catalog';
import { quizPrompt } from './prompts';
import { QuizSchema } from './schemas';

const clean = (text: string) => text.replace(/\s+/g, ' ').trim();

/** Asks the model for comprehension questions about a finished story. Loaded on demand, like the pipeline. */
export async function writeQuiz(
  story: Story,
  shelf: Shelf,
  ai: AiCaller,
  signal?: AbortSignal,
): Promise<{ questions: QuizQuestion[]; usage: Usage }> {
  const prompt = quizPrompt(story, shelf);
  const { data, usage } = await ai({ ...prompt, schema: QuizSchema, effort: 'medium', signal });
  const questions = data.questions
    .map((q) => ({
      question: clean(q.question),
      questionTranslation: clean(q.question_translation),
      answer: clean(q.answer),
      answerTranslation: clean(q.answer_translation),
    }))
    .filter((q) => q.question && q.answer)
    // A model that writes too many still gives a quick check.
    .slice(0, QUIZ_SIZE[story.length] + 2);
  if (questions.length === 0) {
    throw new StoryError('invalid', 'The model sent no questions. Try again.', { cause: new Error('empty quiz') });
  }
  return { questions, usage };
}
