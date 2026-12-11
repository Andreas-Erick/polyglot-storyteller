import { tokenize, wordIndexes } from '../tokenize';
import { COUNTED_STAGES, STAGES, type GlossReport, type ReviewIssue, type Sentence, type Shelf, type Stage, type Story, type Token, type Usage, type WordGloss } from '../types';
import { StoryError, type AiCaller } from './caller';
import {
  authorPrompt,
  glossCheckPrompt,
  glossPrompt,
  proofPrompt,
  type GlossCheckSentenceInput,
  type GlossSentenceInput,
} from './prompts';
import { AuthorSchema, GlossCheckSchema, GlossSchema, ProofSchema, type GlossOutput } from './schemas';

/** Words per annotation request. Small enough to stay accurate, large enough to keep the number of calls down. */
const CHUNK_WORDS = 150;
/** Annotation requests running at once for one story. */
const CHUNK_CONCURRENCY = 3;
/** The proofreader runs a second time when its first pass changed something. */
const MAX_PROOF_ROUNDS = 2;

export interface PipelineContext {
  shelf: Shelf;
  /** Other stories on the shelf, so the writer avoids repeating a premise. */
  existing: { title: string; summary: string }[];
  ai: AiCaller;
  /** Called with a snapshot every time the story changes. */
  onUpdate: (story: Story) => void;
  signal?: AbortSignal;
}

function clean(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

const PICTOGRAPH = /\p{Extended_Pictographic}/u;

/** The first emoji in the writer's reply, or undefined when it sent none (a flag, letters, nothing). */
export function coverEmoji(text: string): string | undefined {
  const segments = new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text.trim());
  for (const { segment } of segments) {
    if (PICTOGRAPH.test(segment)) return segment;
  }
  return undefined;
}

function addUsage(story: Story, usage: Usage): void {
  story.usage = { input: story.usage.input + usage.input, output: story.usage.output + usage.output };
}

async function mapPool<T>(items: T[], limit: number, fn: (item: T) => Promise<void>): Promise<void> {
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const item = items[next++];
      await fn(item);
    }
  });
  await Promise.all(workers);
}

/** Group sentence numbers into chunks of roughly CHUNK_WORDS words. */
export function chunkByWords(entries: { n: number; words: number }[], maxWords = CHUNK_WORDS): number[][] {
  const chunks: number[][] = [];
  let current: number[] = [];
  let count = 0;
  for (const entry of entries) {
    if (current.length > 0 && count + entry.words > maxWords) {
      chunks.push(current);
      current = [];
      count = 0;
    }
    current.push(entry.n);
    count += entry.words;
  }
  if (current.length > 0) chunks.push(current);
  return chunks;
}

function wordCount(tokens: Token[]): number {
  return wordIndexes(tokens).length;
}

/** One stage: whether the story still needs it, and the work. Each stage saves its result on the story. */
interface Step {
  needed: (story: Story) => boolean;
  run: (story: Story, ctx: PipelineContext, update: () => void) => Promise<void>;
}

/** What each stage does. The order they run in is STAGES (types.ts). */
const STEPS: Record<Stage, Step> = {
  writing: { needed: (story) => story.sentences.length === 0, run: (story, ctx) => write(story, ctx) },
  proofreading: { needed: (story) => !story.review, run: (story, ctx, update) => proofread(story, ctx, update) },
  glossing: { needed: (story) => story.sentences.some((s) => !s.tokens), run: (story, ctx, update) => gloss(story, ctx, update) },
  checking: { needed: (story) => story.sentences.some((s) => !s.checked), run: (story, ctx, update) => checkGlosses(story, ctx, update) },
};

/**
 * Takes a story from wherever it stopped to "ready".
 *
 * Every stage saves its result on the story, and each stage only does the
 * work that is still missing, so a story that failed half-way (lost
 * connection, rate limit, closed app) resumes without paying again for the
 * parts that were already done.
 */
export async function runPipeline(input: Story, ctx: PipelineContext): Promise<Story> {
  const story: Story = structuredClone(input);
  let live = true;
  const update = () => {
    if (live) ctx.onUpdate(structuredClone(story));
  };
  const aborted = () => ctx.signal?.aborted ?? false;

  try {
    story.error = undefined;

    for (const stage of STAGES) {
      const step = STEPS[stage];
      if (!step.needed(story)) continue;
      story.status = stage;
      story.progress = COUNTED_STAGES.has(stage) ? 0 : undefined;
      update();
      await step.run(story, ctx, update);
    }

    if (aborted()) throw new StoryError('aborted', 'Cancelled.');
    story.glossReport = summariseGlosses(story);
    story.status = 'ready';
    story.progress = undefined;
    update();
    return story;
  } finally {
    // Requests that are still in flight after a failure must not touch the saved story.
    live = false;
  }
}

/* ------------------------------ 1. write ------------------------------ */

async function write(story: Story, ctx: PipelineContext): Promise<void> {
  const prompt = authorPrompt({
    target: ctx.shelf.targetLang,
    native: ctx.shelf.nativeLang,
    level: story.level,
    length: story.length,
    topic: story.topic,
    existing: ctx.existing,
  });
  const { data, usage } = await ctx.ai({ ...prompt, schema: AuthorSchema, effort: 'high', signal: ctx.signal });
  addUsage(story, usage);

  const title = clean(data.title);
  const sentences: Sentence[] = [{ p: -1, text: title }];
  let p = 0;
  for (const paragraph of data.paragraphs) {
    const texts = paragraph.map(clean).filter((t) => t.length > 0);
    if (texts.length === 0) continue;
    for (const text of texts) sentences.push({ p, text });
    p++;
  }
  if (title.length === 0 || sentences.length < 2) {
    throw new StoryError('invalid', 'The model returned an empty story. Resume to try again.');
  }
  story.title = title;
  story.summary = clean(data.summary);
  story.emoji = coverEmoji(data.emoji);
  story.sentences = sentences;
}

/* ---------------------------- 2. proofread ---------------------------- */

const CONFIDENCE_ORDER = ['low', 'medium', 'high'] as const;

async function proofread(story: Story, ctx: PipelineContext, update: () => void): Promise<void> {
  const issues: ReviewIssue[] = [];
  const flags = new Map<number, string>();
  let levelFit: 'fits' | 'slightly_hard' | 'too_hard' | 'too_easy' = 'fits';
  let confidence: (typeof CONFIDENCE_ORDER)[number] = 'high';
  let rounds = 0;
  let lastRoundChanged = false;

  for (let round = 1; round <= MAX_PROOF_ROUNDS; round++) {
    const prompt = proofPrompt({
      target: ctx.shelf.targetLang,
      native: ctx.shelf.nativeLang,
      level: story.level,
      sentences: story.sentences,
    });
    const { data, usage } = await ctx.ai({ ...prompt, schema: ProofSchema, effort: 'high', signal: ctx.signal });
    addUsage(story, usage);
    rounds = round;
    levelFit = data.level_fit;
    confidence = data.confidence;

    lastRoundChanged = false;
    const seen = new Set<number>();
    for (const issue of data.issues) {
      const sentence = story.sentences[issue.n];
      const corrected = clean(issue.corrected);
      if (!sentence || seen.has(issue.n) || corrected.length === 0 || corrected === sentence.text) continue;
      seen.add(issue.n);
      issues.push({
        n: issue.n,
        category: issue.category,
        before: sentence.text,
        after: corrected,
        explanation: clean(issue.explanation),
        round,
      });
      sentence.text = corrected;
      // A doubt raised about the old wording no longer applies.
      flags.delete(issue.n);
      lastRoundChanged = true;
    }
    for (const doubt of data.unsure) {
      if (story.sentences[doubt.n] && !seen.has(doubt.n)) flags.set(doubt.n, clean(doubt.reason));
    }
    story.title = story.sentences[0].text;
    update();
    if (!lastRoundChanged) break;
  }

  // Corrections from the final round were applied but not re-read by anyone,
  // so the story cannot claim full confidence.
  if (lastRoundChanged && confidence === 'high') confidence = 'medium';

  story.sentences.forEach((s, n) => {
    s.flag = flags.get(n);
  });
  story.review = { rounds, issues, levelFit, confidence };
}

/* ------------------------------ 3. gloss ------------------------------ */

function applyGlosses(tokens: Token[], words: GlossOutput['sentences'][number]['words']): void {
  const indexes = wordIndexes(tokens);
  for (const word of words) {
    const tokenIndex = indexes[word.i - 1];
    if (tokenIndex === undefined) continue;
    const gloss = clean(word.gloss);
    if (gloss.length === 0) continue;
    let note = clean(word.note);
    const entry: WordGloss = { gloss, lemma: clean(word.lemma), note, phrase: clean(word.phrase) };
    if (note.startsWith('(?)')) {
      note = note.slice(3).trim();
      entry.note = note;
      entry.unsure = '';
    }
    tokens[tokenIndex].gloss = entry;
  }
}

function missingWords(tokens: Token[]): number {
  return tokens.filter((t) => t.w && !t.gloss).length;
}

async function gloss(story: Story, ctx: PipelineContext, update: () => void): Promise<void> {
  const locale = ctx.shelf.targetLang;
  const pending = new Map<number, Token[]>();
  story.sentences.forEach((s, n) => {
    if (s.tokens) return;
    const tokens = tokenize(s.text, locale);
    if (wordCount(tokens) === 0) {
      // Nothing to translate (for example a lone "…").
      s.tokens = tokens;
      s.checked = true;
    } else {
      pending.set(n, tokens);
    }
  });

  const chunks = chunkByWords([...pending].map(([n, tokens]) => ({ n, words: wordCount(tokens) })));
  let done = 0;

  const request = async (numbers: number[], translations: Map<number, string>) => {
    const chunk: GlossSentenceInput[] = numbers.map((n) => ({
      n,
      text: story.sentences[n].text,
      tokens: pending.get(n)!,
    }));
    const prompt = glossPrompt({
      target: ctx.shelf.targetLang,
      native: ctx.shelf.nativeLang,
      story: story.sentences,
      chunk,
    });
    const { data, usage } = await ctx.ai({ ...prompt, schema: GlossSchema, effort: 'medium', signal: ctx.signal });
    addUsage(story, usage);
    for (const entry of data.sentences) {
      const tokens = pending.get(entry.n);
      if (!tokens || !numbers.includes(entry.n)) continue;
      applyGlosses(tokens, entry.words);
      const translation = clean(entry.translation);
      if (translation) translations.set(entry.n, translation);
    }
  };

  await mapPool(chunks, CHUNK_CONCURRENCY, async (numbers) => {
    const translations = new Map<number, string>();
    await request(numbers, translations);
    // Ask once more for any sentence that came back incomplete.
    const incomplete = numbers.filter((n) => missingWords(pending.get(n)!) > 0 || !translations.has(n));
    if (incomplete.length > 0) await request(incomplete, translations);

    for (const n of numbers) {
      const sentence = story.sentences[n];
      sentence.tokens = pending.get(n)!;
      sentence.translation = translations.get(n);
    }
    done++;
    story.progress = done / chunks.length;
    update();
  });
}

/* --------------------------- 4. check glosses -------------------------- */

async function checkGlosses(story: Story, ctx: PipelineContext, update: () => void): Promise<void> {
  const pending: { n: number; words: number }[] = [];
  story.sentences.forEach((s, n) => {
    if (s.checked || !s.tokens) return;
    const glossed = s.tokens.filter((t) => t.w && t.gloss).length;
    if (glossed === 0) {
      // Nothing was annotated, so there is nothing to check.
      s.checked = true;
      return;
    }
    pending.push({ n, words: glossed });
  });

  const chunks = chunkByWords(pending);
  let done = 0;
  let corrections = story.glossReport?.corrections ?? 0;

  await mapPool(chunks, CHUNK_CONCURRENCY, async (numbers) => {
    const chunk: GlossCheckSentenceInput[] = numbers.map((n) => {
      const sentence = story.sentences[n];
      const tokens = sentence.tokens!;
      const words: GlossCheckSentenceInput['words'] = [];
      wordIndexes(tokens).forEach((tokenIndex, k) => {
        const g = tokens[tokenIndex].gloss;
        if (!g) return;
        words.push({
          i: k + 1,
          word: tokens[tokenIndex].t,
          gloss: g.gloss,
          lemma: g.lemma,
          note: g.unsure !== undefined ? `(?) ${g.note}` : g.note,
          phrase: g.phrase,
        });
      });
      return { n, text: sentence.text, translation: sentence.translation ?? '', words };
    });
    const prompt = glossCheckPrompt({
      target: ctx.shelf.targetLang,
      native: ctx.shelf.nativeLang,
      story: story.sentences,
      chunk,
    });
    const { data, usage } = await ctx.ai({ ...prompt, schema: GlossCheckSchema, effort: 'high', signal: ctx.signal });
    addUsage(story, usage);

    const inChunk = (n: number) => numbers.includes(n);
    const tokenAt = (n: number, i: number): Token | undefined => {
      if (!inChunk(n)) return undefined;
      const tokens = story.sentences[n].tokens!;
      const tokenIndex = wordIndexes(tokens)[i - 1];
      return tokenIndex === undefined ? undefined : tokens[tokenIndex];
    };

    // The annotator's own "(?)" marks are settled here: the checker was told
    // to correct them, to list them under "unsure", or to stay silent when it
    // can confirm them. So clear them first, then apply what it reported.
    for (const n of numbers) {
      for (const token of story.sentences[n].tokens!) {
        if (token.gloss?.unsure === '') delete token.gloss.unsure;
      }
    }
    for (const fix of data.word_corrections) {
      const token = tokenAt(fix.n, fix.i);
      const gloss = clean(fix.gloss);
      if (!token || gloss.length === 0) continue;
      token.gloss = {
        gloss,
        lemma: clean(fix.lemma),
        note: clean(fix.note).replace(/^\(\?\)\s*/, ''),
        phrase: clean(fix.phrase),
      };
      corrections++;
    }
    for (const fix of data.translation_corrections) {
      const translation = clean(fix.translation);
      if (inChunk(fix.n) && translation) {
        story.sentences[fix.n].translation = translation;
        corrections++;
      }
    }
    for (const doubt of data.unsure) {
      const token = tokenAt(doubt.n, doubt.i);
      if (token?.gloss) token.gloss.unsure = clean(doubt.reason);
    }
    for (const concern of data.text_concerns) {
      if (!inChunk(concern.n)) continue;
      const sentence = story.sentences[concern.n];
      sentence.flag = sentence.flag ?? clean(concern.reason);
    }
    for (const n of numbers) story.sentences[n].checked = true;

    done++;
    story.progress = done / chunks.length;
    story.glossReport = { corrections, unsure: 0, missing: 0 };
    update();
  });

  story.glossReport = { corrections, unsure: 0, missing: 0 };
}

function summariseGlosses(story: Story): GlossReport {
  let unsure = 0;
  let missing = 0;
  for (const sentence of story.sentences) {
    for (const token of sentence.tokens ?? []) {
      if (!token.w) continue;
      if (!token.gloss) missing++;
      else if (token.gloss.unsure !== undefined) unsure++;
    }
  }
  return { corrections: story.glossReport?.corrections ?? 0, unsure, missing };
}
