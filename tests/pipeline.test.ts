import { describe, expect, it } from 'vitest';
import { StoryError, type AiCaller } from '../src/lib/ai/caller';
import { coverEmoji, runPipeline } from '../src/lib/ai/pipeline';
import { GlossSchema } from '../src/lib/ai/schemas';
import { cleanCheck, cleanProof, fakeAi, glossEverything } from './fake-model';
import type { Shelf, Story } from '../src/lib/types';

const shelf: Shelf = { id: 'shelf', targetLang: 'is', nativeLang: 'de', level: 'A1', createdAt: 0 };

function blankStory(): Story {
  return {
    id: 'story',
    shelfId: 'shelf',
    level: 'A1',
    length: 'short',
    topic: { kind: 'surprise' },
    topicLabel: 'Surprise',
    title: '',
    summary: '',
    sentences: [],
    status: 'queued',
    usage: { input: 0, output: 0 },
    model: 'test-model',
    createdAt: 0,
  };
}

function run(story: Story, ai: AiCaller, updates: Story[] = []) {
  return runPipeline(story, { shelf, existing: [], ai, onUpdate: (s) => updates.push(s) });
}

describe('runPipeline', () => {
  it('takes a new story through all four stages', async () => {
    const { ai, calls } = fakeAi({});
    const updates: Story[] = [];
    const story = await run(blankStory(), ai, updates);

    expect(story.status).toBe('ready');
    expect(story.title).toBe('Kaffi');
    expect(story.emoji).toBe('☕');
    // Title is sentence 0; empty paragraphs are dropped; whitespace is tidied.
    expect(story.sentences.map((s) => [s.p, s.text])).toEqual([
      [-1, 'Kaffi'],
      [0, 'Anna drekkur kaffi.'],
      [0, 'Hún er glöð.'],
      [1, '„Takk!“ segir hún.'],
    ]);
    expect(story.sentences.every((s) => s.tokens && s.checked)).toBe(true);
    expect(story.sentences[1].translation).toBe('Übersetzung 1');
    const words = story.sentences[1].tokens!.filter((t) => t.w);
    expect(words.map((t) => t.gloss?.gloss)).toEqual(['de:Anna', 'de:drekkur', 'de:kaffi']);
    expect(story.review).toMatchObject({ rounds: 1, issues: [], confidence: 'high' });
    expect(story.glossReport).toEqual({ corrections: 0, unsure: 0, missing: 0 });
    expect(calls).toEqual({ author: 1, proof: 1, gloss: 1, check: 1 });
    expect(story.usage).toEqual({ input: 40, output: 20 });
    expect(updates.map((u) => u.status)).toContain('proofreading');
    expect(updates[updates.length - 1].status).toBe('ready');
  });

  it('applies proofreading corrections and reads the text again', async () => {
    const { ai, calls } = fakeAi({
      proof: (round, user) => {
        if (round === 1) {
          return {
            issues: [
              { n: 2, category: 'grammar', explanation: 'Falsche Endung.', corrected: 'Hún er mjög glöð.' },
              { n: 99, category: 'grammar', explanation: 'Gibt es nicht.', corrected: 'x' },
            ],
            unsure: [
              { n: 2, reason: 'Zweifel am alten Satz.' },
              { n: 3, reason: 'Seltene Form.' },
            ],
            level_fit: 'fits',
            confidence: 'high',
          };
        }
        // The second round must see the corrected sentence.
        expect(user).toContain('<item n="2">Hún er mjög glöð.</item>');
        return cleanProof;
      },
    });
    const story = await run(blankStory(), ai);

    expect(calls.proof).toBe(2);
    expect(story.sentences[2].text).toBe('Hún er mjög glöð.');
    expect(story.review?.issues).toEqual([
      {
        n: 2,
        category: 'grammar',
        before: 'Hún er glöð.',
        after: 'Hún er mjög glöð.',
        explanation: 'Falsche Endung.',
        round: 1,
      },
    ]);
    expect(story.review?.confidence).toBe('high');
    // The doubt about the rewritten sentence is dropped, the other one is kept.
    expect(story.sentences[2].flag).toBeUndefined();
    expect(story.sentences[3].flag).toBe('Seltene Form.');
    // Glosses are made for the corrected text.
    expect(story.sentences[2].tokens!.filter((t) => t.w).map((t) => t.t)).toEqual(['Hún', 'er', 'mjög', 'glöð']);
  });

  it('does not claim high confidence when the last round still changed something', async () => {
    const { ai } = fakeAi({
      proof: (round) => ({
        issues: [{ n: 1, category: 'spelling', explanation: 'x', corrected: `Anna drekkur kaffi ${round}.` }],
        unsure: [],
        level_fit: 'slightly_hard',
        confidence: 'high',
      }),
    });
    const story = await run(blankStory(), ai);
    expect(story.review).toMatchObject({ rounds: 2, confidence: 'medium', levelFit: 'slightly_hard' });
    expect(story.review?.issues).toHaveLength(2);
    expect(story.title).toBe('Kaffi');
  });

  it('updates the title when the proofreader corrects it', async () => {
    const { ai } = fakeAi({
      proof: (round) =>
        round === 1
          ? { ...cleanProof, issues: [{ n: 0, category: 'spelling', explanation: 'x', corrected: 'Kaffið' }] }
          : cleanProof,
    });
    const story = await run(blankStory(), ai);
    expect(story.title).toBe('Kaffið');
    expect(story.sentences[0].tokens![0].t).toBe('Kaffið');
  });

  it('asks again for words the annotator skipped', async () => {
    const { ai, calls } = fakeAi({
      gloss: (call, user) => {
        const full = glossEverything(user);
        if (call === 1) {
          // Drop one word of sentence 1 and the whole of sentence 3.
          full.sentences = full.sentences.filter((s) => s.n !== 3);
          full.sentences.find((s) => s.n === 1)!.words.pop();
        } else {
          expect(user).not.toContain('<sentence n="2">');
        }
        return full;
      },
    });
    const story = await run(blankStory(), ai);
    expect(calls.gloss).toBe(2);
    expect(story.glossReport?.missing).toBe(0);
    expect(story.sentences[3].translation).toBe('Übersetzung 3');
  });

  it('keeps the story readable when some words never get a gloss', async () => {
    const { ai } = fakeAi({
      gloss: (_call, user) => {
        const full = glossEverything(user);
        full.sentences.find((s) => s.n === 1)?.words.pop();
        return full;
      },
    });
    const story = await run(blankStory(), ai);
    expect(story.status).toBe('ready');
    expect(story.glossReport?.missing).toBe(1);
  });

  it('applies the checker’s corrections and doubts', async () => {
    const { ai } = fakeAi({
      gloss: (_call, user) => {
        const full = glossEverything(user);
        // The annotator marks one of its own entries as doubtful, and another that the checker will confirm.
        full.sentences.find((s) => s.n === 1)!.words[0].note = '(?) Name';
        full.sentences.find((s) => s.n === 2)!.words[0].note = '(?) Pronomen';
        return full;
      },
      check: (user) => {
        expect(user).toContain('(?) Name');
        return {
          word_corrections: [
            { n: 1, i: 2, reason: 'Falscher Sinn.', gloss: 'trinkt', lemma: 'drekka', note: 'Verb, 3. Person', phrase: '' },
            { n: 50, i: 1, reason: 'x', gloss: 'x', lemma: 'x', note: '', phrase: '' },
          ],
          translation_corrections: [{ n: 2, translation: 'Sie ist froh.' }],
          unsure: [
            { n: 1, i: 1, reason: 'Nicht prüfbar.' },
            { n: 3, i: 1, reason: 'Unsicher.' },
          ],
          text_concerns: [{ n: 3, reason: 'Klingt ungewöhnlich.' }],
        };
      },
    });
    const story = await run(blankStory(), ai);
    const words = (n: number) => story.sentences[n].tokens!.filter((t) => t.w);

    expect(words(1)[1].gloss).toEqual({ gloss: 'trinkt', lemma: 'drekka', note: 'Verb, 3. Person', phrase: '' });
    expect(words(1)[0].gloss).toMatchObject({ note: 'Name', unsure: 'Nicht prüfbar.' });
    // Marked doubtful by the annotator, not mentioned by the checker: confirmed.
    expect(words(2)[0].gloss?.unsure).toBeUndefined();
    expect(words(2)[0].gloss?.note).toBe('Pronomen');
    expect(words(3)[0].gloss?.unsure).toBe('Unsicher.');
    expect(story.sentences[2].translation).toBe('Sie ist froh.');
    expect(story.sentences[3].flag).toBe('Klingt ungewöhnlich.');
    expect(story.glossReport).toEqual({ corrections: 2, unsure: 2, missing: 0 });
  });

  it('resumes after a failure without redoing finished stages', async () => {
    const updates: Story[] = [];
    let fail = true;
    const first = fakeAi({
      check: () => {
        if (fail) throw new StoryError('network', 'offline');
        return cleanCheck;
      },
    });
    await expect(run(blankStory(), first.ai, updates)).rejects.toThrow('offline');
    const saved = updates[updates.length - 1];
    expect(saved.status).toBe('checking');
    expect(saved.sentences.every((s) => s.tokens)).toBe(true);

    fail = false;
    const second = fakeAi({});
    const story = await run({ ...saved, status: 'queued' }, second.ai);
    expect(story.status).toBe('ready');
    expect(second.calls).toEqual({ author: 0, proof: 0, gloss: 0, check: 1 });
  });

  it('ignores replies that arrive after the story failed', async () => {
    // Two sentences of 100 words each make two annotation chunks that run at the same time.
    const long = (word: string) => `${Array(100).fill(word).join(' ')}.`;
    const { ai: fake } = fakeAi({
      author: () => ({ title: 'Löng', summary: 'Lang.', paragraphs: [[long('orð'), long('saga')]], emoji: '📖' }),
      gloss: (call, user) => {
        if (call === 1) throw new StoryError('network', 'offline');
        return glossEverything(user);
      },
    });
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    let glossCalls = 0;
    const ai: AiCaller = async (request) => {
      // Hold the second chunk until the first one has already failed the story.
      if (request.schema === (GlossSchema as unknown) && ++glossCalls === 2) await gate;
      return fake(request);
    };

    const updates: Story[] = [];
    await expect(run(blankStory(), ai, updates)).rejects.toThrow('offline');
    expect(glossCalls).toBe(2);
    const seen = updates.length;

    release();
    for (let i = 0; i < 5; i++) await new Promise((resolve) => setTimeout(resolve, 0));
    expect(updates).toHaveLength(seen);
  });

  it('rejects an empty story', async () => {
    const { ai } = fakeAi({ author: () => ({ title: 'x', summary: '', paragraphs: [[' ']], emoji: '' }) });
    await expect(run(blankStory(), ai)).rejects.toThrow(/empty story/);
  });
});

describe('coverEmoji', () => {
  it('keeps the first emoji whole, including joined and variant forms', () => {
    expect(coverEmoji(' 🌦️ ')).toBe('🌦️');
    expect(coverEmoji('🐻‍❄️ and 🦊')).toBe('🐻‍❄️');
    expect(coverEmoji('lighthouse 🗼')).toBe('🗼');
  });

  it('gives nothing for text, flags or an empty reply', () => {
    expect(coverEmoji('lighthouse')).toBeUndefined();
    expect(coverEmoji('🇫🇷')).toBeUndefined();
    expect(coverEmoji('')).toBeUndefined();
  });
});
