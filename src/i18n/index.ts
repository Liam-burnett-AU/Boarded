/**
 * The app's words. English is written in the code and is the key; other
 * languages are looked up. Stop names and TransLink's alerts stay as sent.
 */
import zh from './zh.json' with { type: 'json' };

export const LANGUAGES = [
  ['en', 'English'],
  ['zh', '中文（简体）'],
] as const;
export type Language = (typeof LANGUAGES)[number][0];

const KEY = 'boarded:language';

export const language: Language =
  typeof localStorage !== 'undefined' && localStorage.getItem(KEY) === 'zh' ? 'zh' : 'en';

/** Words are read as screens load, so changing language starts the app again. */
export function setLanguage(next: Language): void {
  localStorage.setItem(KEY, next);
  location.reload();
}

const words: Record<string, string> = language === 'zh' ? zh : {};

/** Looks the text up and fills {0}, {1}. Values that are themselves words are looked up too. */
export function tr(text: string, ...values: unknown[]): string {
  const [, lead, key, tail] = /^(\s*)([\s\S]*?)(\s*)$/.exec(text)!;
  return (
    lead +
    (words[key!] ?? key!).replace(/\{(\d)\}/g, (_, i: string) => {
      const value = values[+i];
      if (value === false || value === null || value === undefined) return '';
      return words[String(value)] ?? String(value);
    }) +
    tail
  );
}
