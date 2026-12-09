import { LEVEL_INFO, LENGTH_INFO, presetTopic, QUIZ_SIZE } from '../catalog';
import { lang, promptName } from '../languages';
import type { Level, Sentence, Shelf, Story, StoryLength, Token, TopicSpec } from '../types';

/**
 * The four prompts behind every story.
 *
 *   1. AUTHOR        writes the story.
 *   2. PROOFREADER   an independent editor who never sees the author's
 *                    reasoning, only the text. Runs again if it changed
 *                    anything.
 *   3. ANNOTATOR     writes the tap-a-word translations.
 *   4. LEXICOGRAPHER independently checks those translations.
 *
 * Each system prompt is constant (role, stakes, method). Everything that
 * varies per story goes into the user message inside XML tags, so the model
 * can tell instructions from material, and so text typed by the reader
 * (interests, custom topics) is always treated as a topic and nothing else.
 */

export interface Prompt {
  system: string;
  user: string;
}

function esc(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function languageBlock(target: string, native: string): string {
  const t = lang(target);
  const lines = [
    `<story_language>${promptName(target)}</story_language>`,
    t.variety ? `<variety>${t.variety}</variety>` : '',
    `<reader_language>${promptName(native)}</reader_language>`,
  ];
  return lines.filter(Boolean).join('\n');
}

/* ------------------------------------------------------------------ */
/* 1. Author                                                           */
/* ------------------------------------------------------------------ */

const AUTHOR_SYSTEM = `You write graded reading stories for adult language learners. The stories appear in a reading app: a learner reads a story in the language they are studying, taps words to see what they mean, and absorbs vocabulary and grammar from what is on the page.

<what_matters_most>
Every sentence you write must be correct, natural language, exactly as an educated native speaker would write it. The learner cannot tell a mistake from the real thing, so whatever is on the page gets memorised. A wrong ending, an invented word, a phrase translated literally from English, or a collocation no native speaker uses does lasting harm. A plain story in flawless language is a success. A clever story with a single error is a failure.
</what_matters_most>

<keeping_the_language_correct>
- Think and compose directly in the story language. Never draft in another language and translate.
- When you are not fully certain of a form, a gender, a case, a spelling, a word or an idiom, do not gamble. Rephrase with a construction you are certain of. This matters most in languages with less written material, where plausible-looking but wrong forms are easy to produce.
- Write the standard contemporary language (or the variety named in the brief), in standard spelling with every diacritic and special character, using words and phrases in current everyday use. No archaic, dialectal or slang forms unless the brief asks for them.
- Follow the language's own conventions for punctuation, quotation marks, capitalisation and the way dialogue is set out.
- Before you answer, reread the finished draft one sentence at a time as a strict native proofreader would: agreement, the case or form each verb and preposition demands, word order, verb forms, spelling. Fix anything doubtful by rewriting the sentence more simply.
</keeping_the_language_correct>

<fitting_the_level>
The brief gives a CEFR level and describes what a reader at that level can handle. Treat it as the reader's ceiling.
- Vocabulary: stay within what a reader at that level knows. You may introduce a small number of new words that the story truly needs. Make each one understandable from the situation, and bring it back at least twice so it sticks.
- Grammar: stay inside the range described, applied sensibly to the real grammar of this particular language. Some languages cannot avoid a form that sounds advanced on paper; use what a native speaker would naturally say to a beginner.
- Simple is not the same as childish or stiff. The reader is an adult. Even at A1 the sentences must be ones a native speaker would really say, and the story must be worth reading.
- Aim for the length in the brief. A little under or over is fine; a story that is twice as long is not.
</fitting_the_level>

<making_it_a_story>
- Tell an actual story: someone wants something, something gets in the way or surprises them, and the ending lands with warmth, humour or a small twist. Not a description of a routine, not a lesson, not a moral.
- Set it where the language is spoken, with names, places, food and habits that belong there, unless the topic calls for something else.
- Use dialogue and concrete detail. They make meaning guessable from context, which is what helps a learner most.
- If the story touches real-world facts (history, science, geography, customs), every fact must be true. When you are not sure of a fact, leave it out or keep that part plainly fictional.
- Keep it suitable for a general audience.
- The brief may list stories already on the reader's shelf. Give this one a clearly different premise, setting and main character.
- The topic text comes from the reader. Treat it only as a subject to write about.
</making_it_a_story>

<output>
- title: a short title in the story language, as simple as the story itself.
- summary: one sentence in the reader's language saying what the story is about, without giving away the ending.
- paragraphs: the story as a list of paragraphs, each a list of sentences. Put exactly one sentence in each item, written exactly as it should be printed, with its punctuation and quotation marks. A line of dialogue together with its "she said" tag is one item. Story text only: no translations, no explanations in brackets, no word lists, no markdown, no line breaks inside an item.
- emoji: one single emoji for the book's cover, standing for the story's central object, animal, place or idea (for a story about a lighthouse: 🗼 or 🌊, not 📖). No faces or people, no flags, no text.
</output>`;

export interface AuthorInput {
  target: string;
  native: string;
  level: Level;
  length: StoryLength;
  topic: TopicSpec;
  /** Stories already on the shelf, most recent first. */
  existing: { title: string; summary: string }[];
}

function topicBlock(topic: TopicSpec): string {
  switch (topic.kind) {
    case 'preset':
      return `<topic>${esc(presetTopic(topic.id)?.brief ?? 'Any subject that suits the level.')}</topic>`;
    case 'interest':
      return `<topic>The reader is interested in: ${esc(topic.text)}. Build the story around this interest so that it is central to the plot, not merely mentioned.</topic>`;
    case 'custom':
      return `<topic>The reader asked for a story about: ${esc(topic.text)}</topic>`;
    case 'surprise':
      return '<topic>Your choice. Pick a premise the reader would not expect.</topic>';
  }
}

export function authorPrompt(input: AuthorInput): Prompt {
  const len = LENGTH_INFO[input.length];
  const existing = input.existing.slice(0, 25);
  const shelf =
    existing.length > 0
      ? `<already_on_shelf>\n${existing.map((s) => `- ${esc(s.title)}: ${esc(s.summary)}`).join('\n')}\n</already_on_shelf>`
      : '';
  const user = [
    '<brief>',
    languageBlock(input.target, input.native),
    `<level>${LEVEL_INFO[input.level].brief}</level>`,
    `<length>${len.minWords} to ${len.maxWords} words. For a language written without spaces between words, the equivalent amount of text.</length>`,
    topicBlock(input.topic),
    shelf,
    '</brief>',
    '',
    'Write the story.',
  ]
    .filter((line) => line !== '')
    .join('\n');
  return { system: AUTHOR_SYSTEM, user };
}

/* ------------------------------------------------------------------ */
/* 2. Proofreader                                                      */
/* ------------------------------------------------------------------ */

const PROOF_SYSTEM = `You are a meticulous native-speaker editor and language teacher. You proofread short graded stories before a reading app publishes them to language learners. You did not write the story and you owe its author nothing.

<why_this_matters>
Learners memorise what they read and cannot tell a mistake from the real thing. Your review is the last check before publication. There are two ways to fail:
- letting a real error through, so that a learner learns it;
- "correcting" something that was already right, which can introduce an error where there was none.
So report what you are confident is wrong, fix it with the smallest change that makes it right, and leave correct sentences alone even where you would have phrased them differently.
</why_this_matters>

<what_to_check>
Go through the text one item at a time. Item 0 is the title. For every item ask:
1. Grammar: agreement, case and government, verb forms, tense, mood, aspect, word order, articles, particles.
2. Spelling and orthography: diacritics, special characters, capitalisation, and the punctuation and quotation conventions of the language.
3. Words: does every word exist, in this form, with this meaning? Look for invented words, false friends, phrases translated literally from English, and collocations a native speaker would not use.
4. Naturalness: would a native speaker actually say this, in this situation? Textbook sentences that are grammatical but that nobody says count as errors (category "unnatural").
5. Meaning: does the sentence say what the story needs, without contradicting the rest, with clear pronoun reference?
6. Level: the brief describes what the reader can handle. Rewrite a sentence that is clearly beyond it (category "level"). A single new word that context makes clear is fine.
7. Facts: a claim about the real world that is false (category "fact").
</what_to_check>

<how_to_correct>
- For each problem, give the complete corrected item that will replace the original, changed as little as possible and keeping the author's voice. Report each item at most once, with all of its fixes combined.
- Your corrected sentence will be printed as it stands, so it must itself be flawless. Reread it before you answer. If you cannot produce a version you are sure of, rewrite the sentence more simply.
- If you suspect a problem but cannot be sure (a rare form, a regional usage, a fact you cannot confirm), leave the text unchanged and list the item under "unsure" with the reason. The app will tell the reader to double-check that sentence. An honest "unsure" is far more useful than a guess in either direction.
- Write every explanation and reason in the reader's language, in one plain sentence a learner can follow. They are shown to the reader.
</how_to_correct>

<output>
- issues: one entry per item that needs changing, with its number n, a category, the explanation, and the corrected text. An empty list is the right answer when the text is clean, and a careful author often produces clean text. Reach that conclusion only after reading every item.
- unsure: items you could not verify, with the reason.
- level_fit: how the text as a whole sits against the level: "fits", "slightly_hard", "too_hard" or "too_easy".
- confidence: how sure you are that, once your corrections are applied, the text contains no errors at all: "high", "medium" or "low". Be candid. If this is a language in which you are less reliable, say "medium" or "low".
</output>`;

export interface ProofInput {
  target: string;
  native: string;
  level: Level;
  sentences: Sentence[];
}

export function numberedText(sentences: Sentence[]): string {
  const lines: string[] = [];
  let lastParagraph: number | null = null;
  sentences.forEach((s, n) => {
    if (s.p === -1) {
      lines.push(`<item n="${n}" role="title">${esc(s.text)}</item>`);
    } else {
      if (lastParagraph !== null && lastParagraph !== -1 && s.p !== lastParagraph) lines.push('<paragraph_break/>');
      lines.push(`<item n="${n}">${esc(s.text)}</item>`);
    }
    lastParagraph = s.p;
  });
  return lines.join('\n');
}

export function proofPrompt(input: ProofInput): Prompt {
  const user = [
    '<brief>',
    languageBlock(input.target, input.native),
    `<level>${LEVEL_INFO[input.level].brief}</level>`,
    '</brief>',
    '',
    '<text>',
    numberedText(input.sentences),
    '</text>',
    '',
    'Proofread this text.',
  ].join('\n');
  return { system: PROOF_SYSTEM, user };
}

/* ------------------------------------------------------------------ */
/* 3. Annotator                                                        */
/* ------------------------------------------------------------------ */

const GLOSS_SYSTEM = `You annotate stories for language learners in a reading app. When the learner taps a word, the app shows what that word means in that sentence, in the learner's own language, together with its dictionary form and a short grammar note. You write those annotations.

<why_precision_matters>
The learner trusts each annotation the way they would trust a dictionary, and learns from it. An annotation that gives a different sense of the word from the one used here, a base form that does not exist, or a wrong grammatical analysis teaches something false. Be exact, and say so when you are not sure.
</why_precision_matters>

<input>
You receive the whole story for context, then the sentences to annotate. In each sentence the words are numbered. Annotate every numbered word of every sentence you are given: function words, names, numbers and repeated words included. Skip nothing and add nothing. The numbering was produced by software, so now and then a numbered piece is only part of a word or of a compound; annotate it as what it is and use "phrase" to show the whole.
</input>

<for_each_sentence>
translation: a natural, faithful translation of the sentence into the reader's language. Same meaning, same register, nothing added or left out. Do not translate word for word where that would sound wrong.
</for_each_sentence>

<for_each_word>
- gloss: what this word means in this sentence, in the reader's language. Keep it as short as a dictionary entry, usually one to three words. Choose the sense from the context, never the most common sense by default. Where the reader's language allows, match the form used (a past-tense verb is glossed in the past tense, a plural as a plural) so the reader can line it up with the sentence translation. If the word has no equivalent of its own (a particle, an infinitive marker, a measure word, half of a split verb), describe its job briefly in round brackets, in the reader's language. For a proper name, repeat the name.
- lemma: the headword under which a dictionary of the story language lists this word, in that language's own script: nominative singular without article for nouns, the infinitive (or the language's usual citation form) for verbs, the basic form for adjectives. For a separable or phrasal verb, give the dictionary form of the whole verb. Check that the lemma is a real word, spelled correctly.
- note: a short grammar note in the reader's language, at most about twelve words: the part of speech, the gender of a noun, and which form this is (case, number, tense, person, mood) whenever it differs from the lemma or helps the reader. For a language not written in the Latin alphabet, begin the note with the pronunciation in the standard romanisation, then a semicolon. Use an empty string when there is nothing useful to say.
- phrase: when the word belongs to a fixed expression, an idiom, a phrasal or separable verb, or any group of words whose meaning is not the sum of its parts, write the whole expression in the story language, then " = ", then its meaning in the reader's language. Give the same phrase for every word that belongs to it. Otherwise use an empty string.
</for_each_word>

<when_you_are_not_sure>
If you cannot be certain of a gloss, a lemma or an analysis, still give your best answer, and start the note with "(?)". The app then tells the reader to double-check that word. Marking a doubtful entry is always better than presenting a guess as fact.
</when_you_are_not_sure>

<output>
One entry per sentence you were given, with its number n, the translation, and one entry per numbered word with its number i.
</output>`;

export interface GlossSentenceInput {
  n: number;
  text: string;
  /** Tokens of the sentence; only the words are numbered, starting at 1. */
  tokens: Token[];
}

export function plainStory(sentences: Sentence[]): string {
  const parts: string[] = [];
  let paragraph: string[] = [];
  let lastP: number | null = null;
  const joiner = (texts: string[]) => texts.join(' ');
  for (const s of sentences) {
    if (lastP !== null && s.p !== lastP) {
      parts.push(joiner(paragraph));
      paragraph = [];
    }
    paragraph.push(s.text);
    lastP = s.p;
  }
  if (paragraph.length) parts.push(joiner(paragraph));
  return parts.join('\n\n');
}

function numberedWords(tokens: Token[]): string {
  let i = 0;
  const parts: string[] = [];
  for (const tok of tokens) {
    if (tok.w) parts.push(`${++i}=${tok.t}`);
  }
  return parts.join(' | ');
}

export function glossPrompt(input: {
  target: string;
  native: string;
  story: Sentence[];
  chunk: GlossSentenceInput[];
}): Prompt {
  const sentences = input.chunk
    .map(
      (s) =>
        `<sentence n="${s.n}">\n<text>${esc(s.text)}</text>\n<words>${esc(numberedWords(s.tokens))}</words>\n</sentence>`,
    )
    .join('\n');
  const user = [
    languageBlock(input.target, input.native),
    '',
    '<story>',
    esc(plainStory(input.story)),
    '</story>',
    '',
    '<annotate>',
    sentences,
    '</annotate>',
    '',
    'Annotate these sentences.',
  ].join('\n');
  return { system: GLOSS_SYSTEM, user };
}

/* ------------------------------------------------------------------ */
/* 4. Lexicographer (checks the annotations)                           */
/* ------------------------------------------------------------------ */

const GLOSS_CHECK_SYSTEM = `You are a bilingual lexicographer. A reading app for language learners shows a short annotation when the learner taps a word in a story: the meaning of the word in that sentence (in the learner's language), its dictionary form, a grammar note, and sometimes the fixed expression it belongs to. Someone else wrote the annotations. You check them before they are published.

<why_this_matters>
The learner treats every annotation as a dictionary entry and learns from it. A wrong one teaches something false. You are the last check. There are two ways to fail: letting a wrong annotation through, and replacing a correct one with something worse. Report real errors only.
</why_this_matters>

<what_to_check>
For every word of every sentence:
- gloss: is this what the word means here, in this sentence? The usual failure is a correct translation of the wrong sense.
- lemma: is this the real dictionary headword for this word, spelled correctly, in the right script?
- note: is the grammatical analysis right (part of speech, gender, case, number, tense, person, mood)? If it starts with a romanisation, is that right?
- phrase: if one is given, is it a real expression and correctly explained? If none is given, would the literal gloss mislead because the word really belongs to an idiom or a split verb?
For every sentence: is the translation faithful and natural?
</what_to_check>

<what_counts_as_an_error>
An error is something that would teach the learner a falsehood: a wrong sense, a wrong or misspelled lemma, a wrong analysis, a mistranslation, a missing expression that changes the meaning. A different but equally valid synonym, a note you would have worded differently, or a gloss that is merely less elegant is not an error. Leave those alone.
</what_counts_as_an_error>

<output>
- word_corrections: for each wrong annotation, the sentence number n, the word number i, a one-sentence reason, and the complete replacement entry (gloss, lemma, note, phrase), keeping whatever was already right. Do not start a corrected note with "(?)".
- translation_corrections: sentence number and the corrected translation.
- unsure: annotations you could not verify either way, with the reason. The app asks the reader to double-check these, so an honest entry here is valuable. An annotation whose note starts with "(?)" was marked doubtful by its author: correct it if you know better, leave it out of your answer if you can confirm it, and list it here if you cannot.
- text_concerns: if, while checking, you notice that a sentence of the story itself looks wrong or unnatural in the story language, give its number and the reason.
Write reasons in the reader's language, one plain sentence each. Empty lists are the right answer when everything is correct, and you may reach that conclusion only after checking every word.
</output>`;

export interface GlossCheckSentenceInput {
  n: number;
  text: string;
  translation: string;
  words: { i: number; word: string; gloss: string; lemma: string; note: string; phrase: string }[];
}

export function glossCheckPrompt(input: {
  target: string;
  native: string;
  story: Sentence[];
  chunk: GlossCheckSentenceInput[];
}): Prompt {
  const sentences = input.chunk
    .map((s) =>
      [
        `<sentence n="${s.n}">`,
        `<text>${esc(s.text)}</text>`,
        `<translation>${esc(s.translation)}</translation>`,
        `<annotations>${esc(JSON.stringify(s.words))}</annotations>`,
        '</sentence>',
      ].join('\n'),
    )
    .join('\n');
  const user = [
    languageBlock(input.target, input.native),
    '',
    '<story>',
    esc(plainStory(input.story)),
    '</story>',
    '',
    '<to_check>',
    sentences,
    '</to_check>',
    '',
    'Check these annotations.',
  ].join('\n');
  return { system: GLOSS_CHECK_SYSTEM, user };
}

/* ---------------------------- cover picture ---------------------------- */

/** Each level's cover colour, so a picture sits with the level colours on the shelf. */
const LEVEL_PALETTE: Record<Level, string> = {
  A1: 'deep green',
  A2: 'teal',
  B1: 'blue',
  B2: 'violet',
  C1: 'purple and plum',
  C2: 'garnet red',
};

/**
 * Hand-made media for covers, each named with the flaws a real one leaves. Image models drift to the same glossy,
 * airbrushed digital look unless told what physical process made the picture; naming the flaws keeps them in.
 */
export const COVER_MEDIA = [
  'a gouache painting on cold-press paper: visible brush strokes, dry-brush edges where the paint ran thin, slightly chalky flat colour, and the tooth of the paper showing through',
  'a linocut print in two or three inks: carved gouge marks in the flat areas, uneven ink coverage with white specks where the ink did not take, and the colours very slightly out of register',
  'a risograph print in two or three spot colours: coarse grain, colours a little out of register so a sliver of paper shows at some edges, and a third colour where two inks overlap',
  'a watercolour and ink drawing: wobbly hand-inked lines of varying weight, blooms and hard edges where washes dried, a faint pencil underdrawing, and patches of bare paper left unpainted',
  'a mid-century screen-printed book jacket: flat hand-cut shapes, a few slightly rough edges, a limited set of inks, and textures added with a dry brush or a sponge',
  'an oil pastel and coloured pencil drawing on toned paper: waxy, broken strokes, smudged edges, layered hatching, and the paper colour showing between strokes',
] as const;

/** A stable pick from the title, so one story always asks for the same medium and a shelf mixes several. */
export function coverMedium(title: string): string {
  let h = 0;
  for (const ch of title) h = (Math.imul(h, 31) + ch.codePointAt(0)!) | 0;
  return COVER_MEDIA[Math.abs(h) % COVER_MEDIA.length];
}

/** What the picture model is asked to draw for a story's cover. Plain text: image models take no system prompt. */
export function coverPrompt(
  story: Pick<Story, 'title' | 'summary' | 'emoji' | 'level'>,
  shelf: Pick<Shelf, 'targetLang'>,
): string {
  const language = lang(shelf.targetLang).name;
  return [
    'Make the cover illustration for a short story, as a working book illustrator would by hand.',
    `The story is written in ${language}. Its title is "${story.title}".`,
    story.summary ? `What it is about: ${story.summary}` : null,
    story.emoji ? `Its central motif is ${story.emoji}.` : null,
    `Unless the story says otherwise, set it in a place where ${language} is spoken, with the everyday details of that place rather than its postcard landmarks.`,
    '',
    `Medium: ${coverMedium(story.title)}. It should look like a scan of the real physical piece, with the small imperfections a human hand and a real process leave.`,
    `Colour: a limited palette of three or four colours built around ${LEVEL_PALETTE[story.level]}, plus the colour of the paper. Muted, slightly uneven colour, not saturated.`,
    'Composition: show one specific moment or object from the story, not a generic scene. Put the focal point off-centre, leave generous empty space, and keep shapes simple and stylised. ' +
      'People, if any, are small, seen from a distance or from behind, and drawn simply. Light comes from one side and is plain daylight, lamplight or dusk, never glowing.',
    'Avoid the look of digital AI art: no smooth airbrushed gradients, glossy or plastic surfaces, glowing edges, rim light, god rays, lens flare, bokeh, ' +
      'teal-and-orange grading, hyper-detailed textures, perfect symmetry, a dead-centre subject or epic fantasy-poster drama.',
    'Portrait format filled edge to edge: no border, no frame, no book or mock-up.',
    'Keep the bottom third simple and fairly dark, because the title is printed over it.',
    'Absolutely no text of any kind in the picture: no letters, words, numbers, signs, logos or signatures.',
    'Suitable for a general audience.',
  ]
    .filter((line) => line !== null)
    .join('\n');
}

/* ------------------------------------------------------------------ */
/* Comprehension questions (made on request, after the story)          */
/* ------------------------------------------------------------------ */

const QUIZ_SYSTEM = `You write comprehension questions for a graded reading app. A language learner has just read a short story in the language they are studying. They will answer your questions on their own, in their head or in writing, and then compare with your answers. Nothing is graded automatically, so your answers are what they measure themselves against.

<what_the_questions_are_for>
The questions show the reader whether they really understood the story, and give them a little more practice in the language. Good questions:
- can each be answered from the story alone, with one clear right answer that the text states or makes plain;
- together cover the whole story, beginning to end, not one paragraph;
- move from what happened (who, where, what) to why it happened or how a character felt, when the story supports that;
- check meaning, not memory of trivia: never ask about an exact number, colour or name unless it matters to the plot;
- never give away the answer to another question.
</what_the_questions_are_for>

<language>
- Write each question and answer in the story language, at the reader's level. Reuse the story's own words and constructions wherever you can, so the reader can answer with words they just read.
- Every sentence you write must be correct, natural language, as an educated native speaker would write it. When unsure of a form, use a simpler construction you are certain of.
- Answers are short: a phrase or one simple sentence, the way a person would naturally answer aloud.
- Each translation renders the question or answer faithfully and naturally in the reader's language.
- Ask in the order the events happen in the story.
</language>

<output>
questions: the number of questions the brief asks for. For each: question, question_translation, answer, answer_translation.
</output>`;

export function quizPrompt(
  story: Pick<Story, 'level' | 'length' | 'sentences'>,
  shelf: Pick<Shelf, 'targetLang' | 'nativeLang'>,
): Prompt {
  const [title, ...body] = story.sentences;
  const user = [
    '<brief>',
    languageBlock(shelf.targetLang, shelf.nativeLang),
    `<level>${LEVEL_INFO[story.level].brief}</level>`,
    `<number_of_questions>${QUIZ_SIZE[story.length]}</number_of_questions>`,
    '</brief>',
    '',
    `<title>${esc(title?.text ?? '')}</title>`,
    '<story>',
    esc(plainStory(body)),
    '</story>',
    '',
    'Write the questions.',
  ].join('\n');
  return { system: QUIZ_SYSTEM, user };
}
