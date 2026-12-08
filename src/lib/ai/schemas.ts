import { z } from 'zod';

/**
 * Shapes of the four model replies. Field order matters: the model writes
 * fields in this order, so reasons come before the fix they justify.
 */

export const AuthorSchema = z.object({
  title: z.string(),
  summary: z.string(),
  paragraphs: z.array(z.array(z.string())),
  // Last, so it is chosen once the story exists.
  emoji: z.string(),
});
export type AuthorOutput = z.infer<typeof AuthorSchema>;

export const ISSUE_CATEGORIES = ['grammar', 'spelling', 'word_choice', 'unnatural', 'meaning', 'level', 'fact'] as const;

export const ProofSchema = z.object({
  issues: z.array(
    z.object({
      n: z.number().int(),
      category: z.enum(ISSUE_CATEGORIES),
      explanation: z.string(),
      corrected: z.string(),
    }),
  ),
  unsure: z.array(z.object({ n: z.number().int(), reason: z.string() })),
  level_fit: z.enum(['fits', 'slightly_hard', 'too_hard', 'too_easy']),
  confidence: z.enum(['high', 'medium', 'low']),
});
export type ProofOutput = z.infer<typeof ProofSchema>;

export const GlossSchema = z.object({
  sentences: z.array(
    z.object({
      n: z.number().int(),
      translation: z.string(),
      words: z.array(
        z.object({
          i: z.number().int(),
          gloss: z.string(),
          lemma: z.string(),
          note: z.string(),
          phrase: z.string(),
        }),
      ),
    }),
  ),
});
export type GlossOutput = z.infer<typeof GlossSchema>;

export const GlossCheckSchema = z.object({
  word_corrections: z.array(
    z.object({
      n: z.number().int(),
      i: z.number().int(),
      reason: z.string(),
      gloss: z.string(),
      lemma: z.string(),
      note: z.string(),
      phrase: z.string(),
    }),
  ),
  translation_corrections: z.array(z.object({ n: z.number().int(), translation: z.string() })),
  unsure: z.array(z.object({ n: z.number().int(), i: z.number().int(), reason: z.string() })),
  text_concerns: z.array(z.object({ n: z.number().int(), reason: z.string() })),
});
export type GlossCheckOutput = z.infer<typeof GlossCheckSchema>;

/** Comprehension questions, made on request once a story is finished. */
export const QuizSchema = z.object({
  questions: z.array(
    z.object({
      question: z.string(),
      question_translation: z.string(),
      answer: z.string(),
      answer_translation: z.string(),
    }),
  ),
});
export type QuizOutput = z.infer<typeof QuizSchema>;
