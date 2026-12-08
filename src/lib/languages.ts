export interface Language {
  /** BCP 47 code, used for the lang attribute and word segmentation. */
  code: string;
  /** English name. */
  name: string;
  /** Name in the language itself. */
  native: string;
  /** dict.cc language code, when dict.cc covers the language. */
  dict?: string;
  rtl?: boolean;
  /** Extra instruction for the writer about which standard variety to use. */
  variety?: string;
}

export const LANGUAGES: Language[] = [
  { code: 'sq', name: 'Albanian', native: 'Shqip', dict: 'sq' },
  { code: 'ar', name: 'Arabic', native: 'العربية', rtl: true, variety: 'Modern Standard Arabic, fully vowelled only where a standard printed text would be' },
  { code: 'hy', name: 'Armenian', native: 'Հայերեն', variety: 'Eastern Armenian' },
  { code: 'eu', name: 'Basque', native: 'Euskara', variety: 'Euskara Batua (standard Basque)' },
  { code: 'bs', name: 'Bosnian', native: 'Bosanski', dict: 'bs' },
  { code: 'bg', name: 'Bulgarian', native: 'Български', dict: 'bg' },
  { code: 'ca', name: 'Catalan', native: 'Català' },
  { code: 'zh', name: 'Chinese (Mandarin)', native: '中文', variety: 'Standard Mandarin in simplified characters' },
  { code: 'hr', name: 'Croatian', native: 'Hrvatski', dict: 'hr' },
  { code: 'cs', name: 'Czech', native: 'Čeština', dict: 'cs' },
  { code: 'da', name: 'Danish', native: 'Dansk', dict: 'da' },
  { code: 'nl', name: 'Dutch', native: 'Nederlands', dict: 'nl' },
  { code: 'en', name: 'English', native: 'English', dict: 'en' },
  { code: 'eo', name: 'Esperanto', native: 'Esperanto', dict: 'eo' },
  { code: 'et', name: 'Estonian', native: 'Eesti' },
  { code: 'fo', name: 'Faroese', native: 'Føroyskt' },
  { code: 'fi', name: 'Finnish', native: 'Suomi', dict: 'fi', variety: 'standard written Finnish (yleiskieli)' },
  { code: 'fr', name: 'French', native: 'Français', dict: 'fr' },
  { code: 'ka', name: 'Georgian', native: 'ქართული' },
  { code: 'de', name: 'German', native: 'Deutsch', dict: 'de' },
  { code: 'el', name: 'Greek', native: 'Ελληνικά', dict: 'el', variety: 'Standard Modern Greek' },
  { code: 'he', name: 'Hebrew', native: 'עברית', rtl: true, variety: 'Modern Hebrew without vowel points' },
  { code: 'hi', name: 'Hindi', native: 'हिन्दी' },
  { code: 'hu', name: 'Hungarian', native: 'Magyar', dict: 'hu' },
  { code: 'is', name: 'Icelandic', native: 'Íslenska', dict: 'is' },
  { code: 'id', name: 'Indonesian', native: 'Bahasa Indonesia' },
  { code: 'ga', name: 'Irish', native: 'Gaeilge', variety: 'An Caighdeán Oifigiúil (the official standard)' },
  { code: 'it', name: 'Italian', native: 'Italiano', dict: 'it' },
  { code: 'ja', name: 'Japanese', native: '日本語', variety: 'standard Japanese in normal kanji-kana orthography' },
  { code: 'ko', name: 'Korean', native: '한국어' },
  { code: 'la', name: 'Latin', native: 'Latina', dict: 'la', variety: 'Classical Latin without macrons' },
  { code: 'lv', name: 'Latvian', native: 'Latviešu' },
  { code: 'lt', name: 'Lithuanian', native: 'Lietuvių' },
  { code: 'mk', name: 'Macedonian', native: 'Македонски' },
  { code: 'nb', name: 'Norwegian', native: 'Norsk', dict: 'no', variety: 'Bokmål' },
  { code: 'fa', name: 'Persian', native: 'فارسی', rtl: true },
  { code: 'pl', name: 'Polish', native: 'Polski', dict: 'pl' },
  { code: 'pt', name: 'Portuguese', native: 'Português', dict: 'pt' },
  { code: 'ro', name: 'Romanian', native: 'Română', dict: 'ro' },
  { code: 'ru', name: 'Russian', native: 'Русский', dict: 'ru' },
  { code: 'sr', name: 'Serbian', native: 'Српски', dict: 'sr', variety: 'standard Serbian in Cyrillic script' },
  { code: 'sk', name: 'Slovak', native: 'Slovenčina', dict: 'sk' },
  { code: 'sl', name: 'Slovenian', native: 'Slovenščina' },
  { code: 'es', name: 'Spanish', native: 'Español', dict: 'es' },
  { code: 'sw', name: 'Swahili', native: 'Kiswahili' },
  { code: 'sv', name: 'Swedish', native: 'Svenska', dict: 'sv' },
  { code: 'th', name: 'Thai', native: 'ไทย' },
  { code: 'tr', name: 'Turkish', native: 'Türkçe', dict: 'tr' },
  { code: 'uk', name: 'Ukrainian', native: 'Українська', dict: 'uk' },
  { code: 'vi', name: 'Vietnamese', native: 'Tiếng Việt' },
  { code: 'cy', name: 'Welsh', native: 'Cymraeg' },
];

const BY_CODE = new Map(LANGUAGES.map((l) => [l.code, l]));

export function lang(code: string): Language {
  return BY_CODE.get(code) ?? { code, name: code, native: code };
}

/** "Icelandic (Íslenska)" — how a language is named inside prompts. */
export function promptName(code: string): string {
  const l = lang(code);
  return l.name === l.native ? l.name : `${l.name} (${l.native})`;
}
