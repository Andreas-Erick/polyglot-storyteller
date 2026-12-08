import type { Reading, Story, StoryStatus } from './types';

/**
 * What a story's status means to the reader: whether it is still being made, whether it is waiting to be
 * read, which stage it is in and how far along it is. Screens ask here instead of comparing statuses.
 */

/** Statuses of a story that is still being made. */
export const IN_PROGRESS: ReadonlySet<StoryStatus> = new Set(['queued', 'writing', 'proofreading', 'glossing', 'checking']);

export const isInProgress = (story: Story): boolean => IN_PROGRESS.has(story.status);

/** Finished and not opened to the end yet. */
export const isUnread = (story: Story): boolean => story.status === 'ready' && !story.readAt;

/** Where the reader stands with a story: new, read, or completed. */
export function readingOf(story: Story): Reading {
  if (story.completedAt) return 'completed';
  return story.readAt ? 'read' : 'new';
}

/** How each reading state is named and explained to the reader. */
export const READING_INFO: Record<Reading, { label: string; blurb: string }> = {
  new: { label: 'New', blurb: 'Not read to the end yet' },
  read: { label: 'Read', blurb: 'Read it once or a few times, with more to get from it' },
  completed: { label: 'Completed', blurb: 'Got everything out of it' },
};

const STAGE_TEXT: Record<StoryStatus, string> = {
  queued: 'Waiting to start',
  writing: 'Writing the story',
  proofreading: 'Proofreading',
  glossing: 'Translating every word',
  checking: 'Checking the translations',
  ready: 'Ready',
  failed: 'Stopped',
};

const STAGE_SHORT: Record<StoryStatus, string> = {
  queued: 'Queued',
  writing: 'Writing…',
  proofreading: 'Proofreading…',
  glossing: 'Translating…',
  checking: 'Checking…',
  ready: '',
  failed: 'Stopped',
};

/** The four stages in the order they run. */
const STAGE_ORDER: StoryStatus[] = ['writing', 'proofreading', 'glossing', 'checking'];

/** The current stage in a sentence, with a percentage when the stage reports one. */
export function stageText(story: Story): string {
  const base = STAGE_TEXT[story.status];
  if ((story.status === 'glossing' || story.status === 'checking') && story.progress !== undefined && story.progress > 0) {
    return `${base}, ${Math.round(story.progress * 100)}%`;
  }
  return base;
}

/** The current stage in one or two words, for small spaces such as a cover. */
export const stageShort = (story: Story): string => STAGE_SHORT[story.status];

/**
 * Progress through all four stages, 0..1. A stage without its own progress counts as about a third done,
 * and every running stage shows at least a sliver, so the bar never looks stuck at a stage boundary.
 */
export function overallProgress(story: Story): number {
  const i = STAGE_ORDER.indexOf(story.status);
  if (i < 0) return story.status === 'ready' ? 1 : 0.03;
  return Math.min(1, (i + Math.max(0.08, story.progress ?? 0.35)) / STAGE_ORDER.length);
}

/* ------------------------------ library views ----------------------------- */

type StoryMap = Record<string, Story>;

const oldestFirst = (a: Story, b: Story) => a.createdAt - b.createdAt;

/** A shelf's stories, newest first, with the counts shown next to the shelf. */
export interface ShelfSummary {
  stories: Story[];
  unread: number;
  /** Read, but not completed. */
  read: number;
  completed: number;
}

export function shelfSummary(stories: StoryMap, shelfId: string): ShelfSummary {
  const list = Object.values(stories)
    .filter((s) => s.shelfId === shelfId)
    .sort(oldestFirst)
    .reverse();
  const ready = list.filter((s) => s.status === 'ready');
  return {
    stories: list,
    unread: list.filter(isUnread).length,
    read: ready.filter((s) => readingOf(s) === 'read').length,
    completed: ready.filter((s) => readingOf(s) === 'completed').length,
  };
}

/** The newest story waiting to be read, on any shelf. */
export function nextToRead(stories: StoryMap): Story | undefined {
  return Object.values(stories)
    .filter(isUnread)
    .sort(oldestFirst)
    .at(-1);
}

/** Stories being made, in the order they were asked for. */
export function beingMade(stories: StoryMap): Story[] {
  return Object.values(stories).filter(isInProgress).sort(oldestFirst);
}

/** Titles and summaries of a shelf's other stories, newest first, so the writer avoids repeating a premise. */
export function otherStoriesOnShelf(stories: StoryMap, story: Story): { title: string; summary: string }[] {
  return Object.values(stories)
    .filter((s) => s.shelfId === story.shelfId && s.id !== story.id && s.title)
    .sort(oldestFirst)
    .reverse()
    .map((s) => ({ title: s.title, summary: s.summary }));
}
