import { describe, expect, it } from 'vitest';
import { coverMedium, coverPrompt } from '../src/lib/ai/prompts';
import { coverEmblem } from '../src/lib/catalog';
import { closeTopOverlay, openOverlay } from '../src/lib/overlays';
import { beingMade, isUnread, nextToRead, readingOf, overallProgress, shelfSummary, stageText } from '../src/lib/status';
import type { Story } from '../src/lib/types';
import { nextTone, PAGE_TONES, toneInfo } from '../src/lib/pageTone';
import { placeCard } from '../src/screens/reader/placeCard';

function story(over: Partial<Story>): Story {
  return {
    id: 'x', shelfId: 'a', level: 'A1', length: 'short', topic: { kind: 'surprise' }, topicLabel: 'Surprise',
    title: 'T', summary: '', sentences: [], status: 'ready', usage: { input: 0, output: 0 }, model: 'm', createdAt: 0,
    ...over,
  };
}

describe('placeCard', () => {
  const page = { left: 100, top: 50, bottom: 2000, width: 600 };
  const card = { width: 200, height: 80 };

  it('centres the card above the word', () => {
    const anchor = { left: 390, top: 400, bottom: 420, width: 20 };
    expect(placeCard({ anchor, page, card, barBottom: 60 })).toEqual({ left: 200, top: 400 - 50 - 80 - 8 });
  });

  it('keeps the card inside the page at both edges', () => {
    const atLeft = { left: 102, top: 400, bottom: 420, width: 10 };
    const atRight = { left: 690, top: 400, bottom: 420, width: 10 };
    expect(placeCard({ anchor: atLeft, page, card, barBottom: 60 }).left).toBe(8);
    expect(placeCard({ anchor: atRight, page, card, barBottom: 60 }).left).toBe(600 - 200 - 8);
  });

  it('opens below the word when the sticky bar leaves too little room above it', () => {
    const anchor = { left: 390, top: 140, bottom: 160, width: 20 };
    expect(placeCard({ anchor, page, card, barBottom: 0 }).top).toBe(140 - 50 - 80 - 8);
    expect(placeCard({ anchor, page, card, barBottom: 80 }).top).toBe(160 - 50 + 8);
  });
});

describe('overlays', () => {
  it('closes the overlay opened last, then the one beneath it', () => {
    const closed: string[] = [];
    const offSheet = openOverlay(() => closed.push('sheet'));
    const offCard = openOverlay(() => closed.push('card'));
    expect(closeTopOverlay()).toBe(true);
    offCard();
    expect(closeTopOverlay()).toBe(true);
    offSheet();
    expect(closed).toEqual(['card', 'sheet']);
    expect(closeTopOverlay()).toBe(false);
  });

  it('forgets an overlay that unmounted without being on top', () => {
    const closed: string[] = [];
    const offA = openOverlay(() => closed.push('a'));
    const offB = openOverlay(() => closed.push('b'));
    offA();
    closeTopOverlay();
    offB();
    expect(closed).toEqual(['b']);
    expect(closeTopOverlay()).toBe(false);
  });
});

describe('story status', () => {
  it('shows progress through the four stages and never looks stuck', () => {
    expect(overallProgress(story({ status: 'queued' }))).toBeCloseTo(0.03);
    expect(overallProgress(story({ status: 'writing' }))).toBeCloseTo(0.35 / 4);
    expect(overallProgress(story({ status: 'glossing', progress: 0 }))).toBeCloseTo(2.08 / 4);
    expect(overallProgress(story({ status: 'checking', progress: 1 }))).toBe(1);
    expect(overallProgress(story({ status: 'ready' }))).toBe(1);
  });

  it('adds a percentage only to the stages that report one', () => {
    expect(stageText(story({ status: 'glossing', progress: 0.42 }))).toBe('Translating every word, 42%');
    expect(stageText(story({ status: 'proofreading', progress: 0.42 }))).toBe('Proofreading');
  });

  it('summarises a shelf and finds the next story to read', () => {
    const stories = {
      a: story({ id: 'a', createdAt: 1, readAt: 5 }),
      b: story({ id: 'b', createdAt: 2 }),
      c: story({ id: 'c', createdAt: 3, status: 'writing' }),
      d: story({ id: 'd', createdAt: 4, shelfId: 'other' }),
      e: story({ id: 'e', createdAt: 0, readAt: 1, completedAt: 2 }),
    };
    const summary = shelfSummary(stories, 'a');
    expect(summary.stories.map((s) => s.id)).toEqual(['c', 'b', 'a', 'e']);
    expect(summary).toMatchObject({ unread: 1, read: 1, completed: 1 });
    expect(['b', 'a', 'e'].map((id) => readingOf(stories[id as 'a']))).toEqual(['new', 'read', 'completed']);
    expect(nextToRead(stories)?.id).toBe('d');
    expect(beingMade(stories).map((s) => s.id)).toEqual(['c']);
    expect(isUnread(stories.a)).toBe(false);
  });
});

describe('coverEmblem', () => {
  it("prefers the writer's emoji, then the preset topic's, else shows none", () => {
    expect(coverEmblem({ emoji: '🗼', topic: { kind: 'preset', id: 'travel' } })).toBe('🗼');
    expect(coverEmblem({ topic: { kind: 'preset', id: 'travel' } })).toBe('🧳');
    expect(coverEmblem({ topic: { kind: 'custom', text: 'Vikings' } })).toBeUndefined();
  });
});

describe('coverPrompt', () => {
  it('describes the story, ties the palette to the level, and forbids text in the picture', () => {
    const prompt = coverPrompt({ title: 'Vitinn', summary: 'A keeper finds a letter.', emoji: '🗼', level: 'B1' }, { targetLang: 'is' });
    expect(prompt).toContain('"Vitinn"');
    expect(prompt).toContain('A keeper finds a letter.');
    expect(prompt).toContain('🗼');
    expect(prompt).toContain('blue');
    expect(prompt).toMatch(/no text/i);
    // Optional lines leave no gaps.
    expect(coverPrompt({ title: 'T', summary: '', level: 'A1' }, { targetLang: 'is' })).not.toMatch(/\n\n\n/);
  });

  it('asks for a hand-made medium that is stable per story and varies across a shelf', () => {
    expect(coverMedium('Vitinn')).toBe(coverMedium('Vitinn'));
    const titles = ['Vitinn', 'Der Brief', 'La casa azul', 'Le marché', 'Il gatto', 'O farol', 'Kotka', 'Ulica'];
    expect(new Set(titles.map(coverMedium)).size).toBeGreaterThan(2);
    const prompt = coverPrompt({ title: 'Vitinn', summary: '', level: 'B1' }, { targetLang: 'is' });
    expect(prompt).toContain(coverMedium('Vitinn'));
    expect(prompt).toMatch(/imperfections/);
  });
});

describe('page tones', () => {
  it('steps Night, Sepia, Paper and back to Night', () => {
    expect(nextTone('night')).toBe('sepia');
    expect(nextTone('sepia')).toBe('paper');
    expect(nextTone('paper')).toBe('night');
  });

  it('treats a missing or unknown saved tone as Night', () => {
    expect(toneInfo(undefined).id).toBe('night');
    expect(toneInfo('dusk' as never).id).toBe('night');
    expect(nextTone(undefined)).toBe('sepia');
  });

  it('asks for dark system-bar icons only on the light pages', () => {
    expect(PAGE_TONES.filter((tone) => tone.light).map((tone) => tone.id)).toEqual(['sepia', 'paper']);
  });
});
