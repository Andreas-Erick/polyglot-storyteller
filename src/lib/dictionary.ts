import { lang } from './languages';

export interface DictionaryLink {
  /** Site name shown on the button. */
  site: 'dict.cc' | 'Wiktionary';
  /** Which dictionary this opens, e.g. "German–Icelandic". */
  pair: string;
  url: string;
}

/**
 * dict.cc only has dictionaries that pair German or English with another
 * language. The subdomain is the two language codes in alphabetical order
 * (deis, enis, bgde, elen, …); German–English lives on www.
 */
function dictCcSubdomain(a: string, b: string): string {
  const pair = [a, b].sort();
  if (pair[0] === 'de' && pair[1] === 'en') return 'www';
  return pair.join('');
}

function dictCcPair(target: string, native: string): [string, string] | null {
  const t = lang(target).dict;
  const n = lang(native).dict;
  if (!t) return null;
  const isHub = (c: string | undefined) => c === 'de' || c === 'en';
  // Best case: dict.cc has a dictionary between the two languages of the shelf.
  if (n && t !== n && (isHub(t) || isHub(n))) return [t, n];
  // Otherwise fall back to the language being learned paired with English.
  if (t !== 'en') return [t, 'en'];
  return null;
}

const DICT_NAMES: Record<string, string> = { de: 'German', en: 'English' };

function dictName(dictCode: string, fallbackLangCode: string): string {
  return DICT_NAMES[dictCode] ?? lang(fallbackLangCode).name;
}

/**
 * Where the reader can double-check a word. dict.cc when it covers the
 * language being learned, Wiktionary otherwise.
 */
export function dictionaryLink(target: string, native: string, word: string): DictionaryLink {
  const query = encodeURIComponent(word.trim());
  const pair = dictCcPair(target, native);
  if (pair) {
    const [t, other] = pair;
    const otherLangCode = other === lang(native).dict ? native : 'en';
    return {
      site: 'dict.cc',
      pair: `${dictName(other, otherLangCode)}–${dictName(t, target)}`,
      url: `https://${dictCcSubdomain(t, other)}.dict.cc/?s=${query}`,
    };
  }
  return {
    site: 'Wiktionary',
    pair: lang(target).name,
    url: `https://en.wiktionary.org/wiki/${query}`,
  };
}
