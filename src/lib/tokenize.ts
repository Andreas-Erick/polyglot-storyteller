import type { Token } from './types';

const FALLBACK_WORD = /[\p{L}\p{M}\p{N}]+(?:['’‑-][\p{L}\p{M}\p{N}]+)*/gu;

function fallbackTokenize(text: string): Token[] {
  const tokens: Token[] = [];
  let last = 0;
  for (const m of text.matchAll(FALLBACK_WORD)) {
    const start = m.index ?? 0;
    if (start > last) tokens.push({ t: text.slice(last, start), w: false });
    tokens.push({ t: m[0], w: true });
    last = start + m[0].length;
  }
  if (last < text.length) tokens.push({ t: text.slice(last), w: false });
  return tokens;
}

/**
 * Split a sentence into words and the punctuation/space between them.
 * Joining every token's text gives back the sentence exactly.
 *
 * Uses the browser's word segmenter so that languages written without
 * spaces (Japanese, Chinese, Thai) are split too. The result is stored with
 * the story, so a story is never re-split after it has been glossed.
 */
export function tokenize(text: string, locale: string): Token[] {
  if (typeof Intl === 'undefined' || typeof Intl.Segmenter !== 'function') {
    return fallbackTokenize(text);
  }
  let segmenter: Intl.Segmenter;
  try {
    segmenter = new Intl.Segmenter(locale, { granularity: 'word' });
  } catch {
    return fallbackTokenize(text);
  }
  const tokens: Token[] = [];
  for (const seg of segmenter.segment(text)) {
    const w = Boolean(seg.isWordLike);
    const prev = tokens[tokens.length - 1];
    // Merge runs of punctuation/space into one token to keep the DOM small.
    if (!w && prev && !prev.w) prev.t += seg.segment;
    else tokens.push({ t: seg.segment, w });
  }
  return tokens;
}

/** Indexes (into the token list) of the tappable words. */
export function wordIndexes(tokens: Token[]): number[] {
  const out: number[] = [];
  tokens.forEach((tok, i) => {
    if (tok.w) out.push(i);
  });
  return out;
}

export function countWords(tokens: Token[]): number {
  let n = 0;
  for (const tok of tokens) if (tok.w) n++;
  return n;
}
