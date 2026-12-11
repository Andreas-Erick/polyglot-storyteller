export const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'] as const;
export type Level = (typeof LEVELS)[number];

export const LENGTHS = ['short', 'normal', 'long', 'very_long'] as const;
export type StoryLength = (typeof LENGTHS)[number];

export type TopicSpec =
  | { kind: 'preset'; id: string }
  | { kind: 'interest'; text: string }
  | { kind: 'custom'; text: string }
  | { kind: 'surprise' };

export interface Shelf {
  id: string;
  /** Language being learned (code from languages.ts). */
  targetLang: string;
  /** Language the translations are written in. */
  nativeLang: string;
  level: Level;
  createdAt: number;
}

/** What the reader sees when they tap a word. */
export interface WordGloss {
  /** Meaning of the word in this sentence, in the reader's language. */
  gloss: string;
  /** Dictionary form in the language being learned. */
  lemma: string;
  /** Short grammar note in the reader's language. May be empty. */
  note: string;
  /** "expression = meaning" when the word is part of a fixed expression. May be empty. */
  phrase: string;
  /** Set when the writer or the checker could not fully verify this entry. */
  unsure?: string;
}

export interface Token {
  /** Exact text as printed. */
  t: string;
  /** True for words (tappable), false for spaces and punctuation. */
  w: boolean;
  gloss?: WordGloss;
}

export interface Sentence {
  /** Paragraph index. The title is stored as sentence 0 with p = -1. */
  p: number;
  text: string;
  translation?: string;
  /** Present once the sentence has been glossed. */
  tokens?: Token[];
  /** True once the glosses were checked by the second pass. */
  checked?: boolean;
  /** Reason shown to the reader when a checker could not verify this sentence. */
  flag?: string;
}

/** The four model passes a story goes through, in the order they run (docs/adr/0002). */
export const STAGES = ['writing', 'proofreading', 'glossing', 'checking'] as const;
export type Stage = (typeof STAGES)[number];

/** Stages that work through the story in chunks and report how far along they are (Story.progress). */
export const COUNTED_STAGES: ReadonlySet<Stage> = new Set(['glossing', 'checking']);

/** Where a story is: waiting to start, in one of the stages, finished, or stopped. */
export type StoryStatus = 'queued' | Stage | 'ready' | 'failed';

export interface ReviewIssue {
  n: number;
  category: string;
  before: string;
  after: string;
  explanation: string;
  round: number;
}

export interface ReviewReport {
  rounds: number;
  issues: ReviewIssue[];
  levelFit: 'fits' | 'slightly_hard' | 'too_hard' | 'too_easy';
  confidence: 'high' | 'medium' | 'low';
}

export interface GlossReport {
  corrections: number;
  unsure: number;
  missing: number;
}

export interface Usage {
  input: number;
  output: number;
}

export interface Story {
  id: string;
  shelfId: string;
  level: Level;
  length: StoryLength;
  topic: TopicSpec;
  /** Human-readable topic label for lists. */
  topicLabel: string;
  title: string;
  /** One-line teaser in the reader's language. */
  summary: string;
  /** One emoji the writer chose for the cover. Missing on stories written before covers had one. */
  emoji?: string;
  /** The drawn cover picture, when pictures are on. The image itself is stored apart from the story (db.ts). */
  cover?: { state: 'drawing' | 'ready' | 'failed'; error?: string };
  sentences: Sentence[];
  status: StoryStatus;
  /** 0..1 progress within the current stage, when known. */
  progress?: number;
  error?: string;
  review?: ReviewReport;
  glossReport?: GlossReport;
  usage: Usage;
  model: string;
  createdAt: number;
  /** When the reader first reached the end, or marked it read. */
  readAt?: number;
  /** When the reader marked it completed: they got everything out of it. */
  completedAt?: number;
  /** Questions about the story, made when the reader asks for them. */
  quiz?: Quiz;
}

/** One question about a story, with the answer the reader can check theirs against. */
export interface QuizQuestion {
  /** In the language being learned. */
  question: string;
  /** The question in the reader's language. */
  questionTranslation: string;
  /** A short model answer in the language being learned. */
  answer: string;
  answerTranslation: string;
}

export interface Quiz {
  state: 'making' | 'ready' | 'failed';
  questions: QuizQuestion[];
  error?: string;
}

/** Where a finished story stands for the reader: not read yet, read once or a few times, or done with. */
export type Reading = 'new' | 'read' | 'completed';

/** What a book cover shows besides its level colour. */
export type CoverStyle = 'color' | 'emoji' | 'image';

/** The reader's page colour: the app's dark canvas, warm sepia, or light paper. */
export type PageTone = 'night' | 'sepia' | 'paper';

/** A drawn cover picture, as stored. */
export interface CoverImage {
  mimeType: string;
  bytes: Uint8Array;
}

export interface Settings {
  /** Claude API key. */
  apiKey: string;
  /** Gemini API key. */
  geminiKey: string;
  model: string;
  interests: string[];
  onboarded: boolean;
  /** Models each provider reported on the last "Refresh list", saved so the list survives a restart. */
  remoteModels: { claude?: { id: string; label: string }[]; gemini?: { id: string; label: string }[] };
  /** Reader text size multiplier. */
  textScale: number;
  /** Reader page colour. The rest of the app stays on the dark canvas. */
  pageTone: PageTone;
  /** Local days (YYYY-MM-DD) on which a story was read to the end, oldest first. Feeds the reading streak. */
  readingDays: string[];
  /** Colour only, the writer's emoji, or a picture drawn by Gemini. */
  coverStyle: CoverStyle;
}
