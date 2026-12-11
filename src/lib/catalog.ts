import type { Level, Settings, StoryLength, TopicSpec } from './types';
import { LEVELS } from './types';

export interface LevelInfo {
  level: Level;
  /** Short name shown in the interface. */
  name: string;
  /** One line for the level picker. */
  blurb: string;
  /** What the story writer and the proofreader are told about this level. */
  brief: string;
}

export const LEVEL_INFO: Record<Level, LevelInfo> = {
  A1: {
    level: 'A1',
    name: 'Beginner',
    blurb: 'First words and very short sentences.',
    brief:
      'A1 (beginner). The reader knows roughly the 500 most frequent words and only the most basic grammar. Write very short main clauses, mostly 4 to 9 words. Use the present tense and the simplest sentence patterns of the language; use another form only where the language cannot naturally avoid it. Join ideas with the most basic connectors (and, but, because). Stay with concrete, visible things: people, places, objects, actions, feelings named directly. Repeat key words often on purpose; repetition is how this reader learns.',
  },
  A2: {
    level: 'A2',
    name: 'Elementary',
    blurb: 'Simple everyday stories, basic past and future.',
    brief:
      'A2 (elementary). The reader knows roughly the 1,000 to 1,500 most frequent words. Write short sentences, mostly 6 to 12 words, with simple connectors (and, but, because, then, when, so). The basic past and future forms of the language are available, as are simple comparisons and the most common modal verbs. Keep to everyday situations and routine events, with direct description. Avoid idioms unless they are extremely common and clear from context.',
  },
  B1: {
    level: 'B1',
    name: 'Intermediate',
    blurb: 'Connected stories with feelings, plans and opinions.',
    brief:
      'B1 (intermediate). The reader knows roughly 2,500 to 3,000 word families. Write connected prose with the main narrative tenses and common subordinate clauses (because, when, that, if, relative clauses). Characters can have feelings, plans, opinions and reasons, expressed in straightforward language. A few common idiomatic expressions are welcome when context makes them clear. Avoid rare vocabulary, literary tenses and heavily nested sentences.',
  },
  B2: {
    level: 'B2',
    name: 'Upper intermediate',
    blurb: 'Natural, varied prose with some abstraction.',
    brief:
      'B2 (upper intermediate). The reader knows roughly 5,000 word families. Write natural, varied prose that uses the whole everyday tense and mood system of the language, including conditionals and reported speech. Abstract topics, implied meaning, common idioms and natural collocations are all appropriate. Keep away from deliberately obscure vocabulary and from literary or archaic forms.',
  },
  C1: {
    level: 'C1',
    name: 'Advanced',
    blurb: 'Sophisticated writing with nuance and idiom.',
    brief:
      'C1 (advanced). The reader handles demanding texts. Write sophisticated prose: long and complex sentences where they are natural, a wide vocabulary including lower-frequency and idiomatic words, shifts of register, nuance, irony and subtext. Literary forms of the language are available where a contemporary author would use them.',
  },
  C2: {
    level: 'C2',
    name: 'Mastery',
    blurb: 'Literary prose with no simplification.',
    brief:
      'C2 (mastery). Write as an accomplished contemporary author writes for native readers: the full range of the language, deliberate style, rare and precise vocabulary, cultural allusion. Do not simplify anything.',
  },
};

export function nextLevel(level: Level): Level | null {
  const i = LEVELS.indexOf(level);
  return i < LEVELS.length - 1 ? LEVELS[i + 1] : null;
}

export interface LengthInfo {
  length: StoryLength;
  label: string;
  /** Rough reading time shown next to the label. */
  hint: string;
  minWords: number;
  maxWords: number;
}

export const LENGTH_INFO: Record<StoryLength, LengthInfo> = {
  short: { length: 'short', label: 'Short', hint: 'about 100 words', minWords: 80, maxWords: 130 },
  normal: { length: 'normal', label: 'Normal', hint: 'about 250 words', minWords: 200, maxWords: 300 },
  long: { length: 'long', label: 'Long', hint: 'about 500 words', minWords: 430, maxWords: 600 },
  very_long: { length: 'very_long', label: 'Very long', hint: 'about 1,000 words', minWords: 850, maxWords: 1200 },
};

/** How many questions a story gets: enough to cover it, few enough to stay a quick check. */
export const QUIZ_SIZE: Record<StoryLength, number> = { short: 3, normal: 4, long: 5, very_long: 6 };

export interface PresetTopic {
  id: string;
  label: string;
  /** What the story writer is told. */
  brief: string;
}

export const PRESET_TOPICS: PresetTopic[] = [
  { id: 'meeting', label: 'A first meeting', brief: 'Two people meet for the first time and get to know each other; something small and unexpected happens.' },
  { id: 'everyday', label: 'Everyday life', brief: 'A small moment from ordinary daily life (home, neighbours, errands, the morning routine) that takes an unexpected turn.' },
  { id: 'food', label: 'Food and cafés', brief: 'A story set around food: a café, a kitchen, a market or a shared meal.' },
  { id: 'travel', label: 'Travel', brief: 'A journey or a trip: stations, airports, hotels, getting lost, asking the way.' },
  { id: 'family', label: 'Family and friends', brief: 'A story about family members or close friends.' },
  { id: 'work', label: 'Work and school', brief: 'A story set at a workplace, a school or a university.' },
  { id: 'city', label: 'City life', brief: 'A story set in a city where the language is spoken: streets, shops, public transport, strangers.' },
  { id: 'nature', label: 'Nature and weather', brief: 'A story set outdoors, shaped by landscape and weather.' },
  { id: 'animals', label: 'Animals', brief: 'A story in which an animal plays the main part.' },
  { id: 'mystery', label: 'Mystery', brief: 'A small mystery: something is missing, strange or unexplained, and the ending resolves it.' },
  { id: 'humor', label: 'A funny mishap', brief: 'A light, funny story built on a misunderstanding or a plan that goes wrong.' },
  { id: 'folktale', label: 'Folk tale', brief: 'A story told in the manner of the traditional folk tales of the culture, with an original plot.' },
  { id: 'scifi', label: 'Science fiction', brief: 'A science-fiction story on a human scale: one person, one strange situation.' },
  { id: 'love', label: 'Love story', brief: 'A tender, understated story about two people drawn to each other.' },
  { id: 'holiday', label: 'Holidays and traditions', brief: 'A story set during a holiday or tradition that is really celebrated where the language is spoken. Keep every cultural detail accurate.' },
  { id: 'history', label: 'A moment in history', brief: 'A fictional ordinary person living through a real historical moment of a place where the language is spoken. Keep every historical detail accurate.' },
];

/** One emoji per preset topic: in the topic picker, and on a cover until the writer has chosen its own. */
export const TOPIC_EMOJI: Record<string, string> = {
  meeting: '👋',
  everyday: '☕',
  food: '🥐',
  travel: '🧳',
  family: '🏡',
  work: '🎒',
  city: '🚋',
  nature: '🌦️',
  animals: '🦊',
  mystery: '🔍',
  humor: '🙃',
  folktale: '🧚',
  scifi: '🚀',
  love: '💌',
  holiday: '🎉',
  history: '🏛️',
};

/** What a cover shows: the writer's emoji, else the preset topic's, else nothing (an interest or own idea not yet written). */
export function coverEmblem(story: { emoji?: string; topic: TopicSpec }): string | undefined {
  return story.emoji ?? (story.topic.kind === 'preset' ? TOPIC_EMOJI[story.topic.id] : undefined);
}

const PRESET_BY_ID = new Map(PRESET_TOPICS.map((t) => [t.id, t]));

export function presetTopic(id: string): PresetTopic | undefined {
  return PRESET_BY_ID.get(id);
}

export function topicLabel(topic: TopicSpec): string {
  switch (topic.kind) {
    case 'preset':
      return presetTopic(topic.id)?.label ?? 'Story';
    case 'interest':
      return topic.text;
    case 'custom':
      return topic.text.length > 40 ? `${topic.text.slice(0, 39)}…` : topic.text;
    case 'surprise':
      return 'Surprise';
  }
}

/**
 * The stories a new shelf starts with: two standard topics that suit the
 * level, plus one built on the reader's interests when they gave any.
 */
export function starterTopics(level: Level, interests: string[]): TopicSpec[] {
  const beginner = level === 'A1' || level === 'A2';
  const topics: TopicSpec[] = beginner
    ? [
        { kind: 'preset', id: 'meeting' },
        { kind: 'preset', id: 'food' },
      ]
    : [
        { kind: 'preset', id: 'city' },
        { kind: 'preset', id: 'mystery' },
      ];
  if (interests.length > 0) {
    topics.push({ kind: 'interest', text: pick(interests) });
  } else {
    topics.push({ kind: 'preset', id: beginner ? 'everyday' : 'humor' });
  }
  return topics;
}

/** The topic of a story asked for in one tap (another one, or one level up): one of the reader's interests, else a surprise. */
export function followUpTopic(interests: string[]): TopicSpec {
  return interests.length > 0 ? { kind: 'interest', text: pick(interests) } : { kind: 'surprise' };
}

export function pick<T>(items: T[]): T {
  return items[Math.floor(Math.random() * items.length)];
}

export const INTEREST_SUGGESTIONS = [
  'Cooking',
  'Football',
  'Hiking',
  'Music',
  'Film',
  'Technology',
  'History',
  'Science',
  'Travel',
  'Video games',
  'Art',
  'Photography',
  'Animals',
  'Space',
  'Books',
  'Gardening',
  'Fitness',
  'Mythology',
  'Crime stories',
  'Sailing',
  'Cycling',
  'Architecture',
  'Fashion',
  'Cars',
];

export type Provider = 'claude' | 'gemini';

export interface ProviderInfo {
  id: Provider;
  name: string;
  /** Where the reader creates a key. */
  keyUrl: string;
  keySite: string;
  keyPlaceholder: string;
  /** Who the key is sent to, for the privacy line. */
  company: string;
  /** The model picked when the reader switches to this provider. */
  defaultModel: string;
}

export const PROVIDERS: Record<Provider, ProviderInfo> = {
  claude: {
    id: 'claude',
    name: 'Claude',
    keyUrl: 'https://platform.claude.com/settings/keys',
    keySite: 'Claude Console',
    keyPlaceholder: 'sk-ant-…',
    company: 'Anthropic',
    defaultModel: 'claude-opus-5-5',
  },
  gemini: {
    id: 'gemini',
    name: 'Gemini',
    keyUrl: 'https://aistudio.google.com/apikey',
    keySite: 'Google AI Studio',
    keyPlaceholder: 'AIza…',
    company: 'Google',
    defaultModel: 'gemini-4-carbon',
  },
};

export interface ModelInfo {
  id: string;
  provider: Provider;
  label: string;
  blurb: string;
  /** US dollars per million tokens, for the rough cost shown with each story. */
  inputPrice: number;
  outputPrice: number;
}

export const MODELS: ModelInfo[] = [
  { id: 'claude-opus-5-5', provider: 'claude', label: 'Claude Opus 5.5', blurb: 'Recommended. Strong accuracy, also in smaller languages.', inputPrice: 4, outputPrice: 20 },
  { id: 'claude-fable-5-2', provider: 'claude', label: 'Claude Fable 5.2', blurb: 'Most capable and most expensive. Slower.', inputPrice: 8, outputPrice: 40 },
  { id: 'claude-sonnet-5-5', provider: 'claude', label: 'Claude Sonnet 5.5', blurb: 'Faster and about half the price. Fine for widely spoken languages.', inputPrice: 2, outputPrice: 10 },
  { id: 'claude-haiku-5-5', provider: 'claude', label: 'Claude Haiku 5.5', blurb: 'Cheapest. More mistakes are likely, especially in smaller languages.', inputPrice: 0.1, outputPrice: 0.5 },
  { id: 'gemini-4-carbon', provider: 'gemini', label: 'Gemini 4 Carbon', blurb: "Recommended. Google's strongest reasoning model.", inputPrice: 4, outputPrice: 20 },
  { id: 'gemini-4-neon', provider: 'gemini', label: 'Gemini 4 Neon', blurb: 'Between Carbon and Hydrogen in price, with the deepest thinking setting.', inputPrice: 3, outputPrice: 15 },
  { id: 'gemini-4-hydrogen', provider: 'gemini', label: 'Gemini 4 Hydrogen', blurb: 'Newest everyday model, at well under half the price.', inputPrice: 1.5, outputPrice: 7.5 },
  { id: 'gemini-3.8-flash', provider: 'gemini', label: 'Gemini 3.8 Flash', blurb: 'Fast and inexpensive. Fine for widely spoken languages.', inputPrice: 1.5, outputPrice: 7.5 },
  { id: 'gemini-3.5-flash-lite', provider: 'gemini', label: 'Gemini 3.5 Flash-Lite', blurb: 'Cheapest. More mistakes are likely, especially in smaller languages.', inputPrice: 0.3, outputPrice: 2.5 },
];

export const DEFAULT_MODEL = 'claude-opus-5-5';

/** A model the provider reports that the app has no details for (see Settings, "Refresh list"). */
export interface RemoteModel {
  id: string;
  label: string;
}

/** The catalogue entry for a model, or what can be said about one the app does not know (no price). */
export function modelInfo(id: string): ModelInfo | (Omit<ModelInfo, 'inputPrice' | 'outputPrice'> & { inputPrice?: undefined; outputPrice?: undefined }) {
  return MODELS.find((m) => m.id === id) ?? { id, provider: providerOf(id), label: id, blurb: '' };
}

export type ModelChoice = (ModelInfo | (RemoteModel & { provider: Provider; blurb: string })) & {
  /** listed: offered as far as the app knows; new: reported by the provider, not in the catalogue; gone: no longer reported. */
  status: 'listed' | 'new' | 'gone';
};

/**
 * The models to offer for a provider: the catalogue's, in its order, then any the provider reported that the
 * catalogue does not know. Without a fetched list (`remote` undefined) the catalogue is taken as it is.
 */
export function modelChoices(provider: Provider, remote?: RemoteModel[]): ModelChoice[] {
  const known = MODELS.filter((m) => m.provider === provider);
  if (!remote) return known.map((m) => ({ ...m, status: 'listed' }));
  const reported = new Set(remote.map((r) => r.id));
  const extra = remote
    .filter((r) => !known.some((m) => m.id === r.id))
    .map((r) => ({ ...r, provider, blurb: 'Reported by the provider. The app does not know its price.', status: 'new' as const }));
  return [...known.map((m) => ({ ...m, status: reported.has(m.id) ? ('listed' as const) : ('gone' as const) })), ...extra];
}

/** Which provider runs a model. Unknown ids count as Claude, the original provider. */
export function providerOf(modelId: string): Provider {
  return MODELS.find((m) => m.id === modelId)?.provider ?? (modelId.startsWith('gemini-') ? 'gemini' : 'claude');
}

/** Where each provider's key is kept in the settings. */
export const KEY_FIELD: Record<Provider, 'apiKey' | 'geminiKey'> = { claude: 'apiKey', gemini: 'geminiKey' };

/** The saved key for a provider. */
export function keyOf(settings: Pick<Settings, 'apiKey' | 'geminiKey'>, provider: Provider): string {
  return settings[KEY_FIELD[provider]];
}

/** The key the selected model needs, or '' when it has not been added. */
export function activeKey(settings: Pick<Settings, 'apiKey' | 'geminiKey' | 'model'>): string {
  return keyOf(settings, providerOf(settings.model));
}

/** Rough cost in US dollars, or null for a model whose price the app does not know. */
export function estimateCost(model: string, usage: { input: number; output: number }): number | null {
  const m = MODELS.find((x) => x.id === model);
  if (!m) return null;
  return (usage.input * m.inputPrice + usage.output * m.outputPrice) / 1_000_000;
}
