import { fr, type TranslationDictionary } from './fr';
import { en } from './en';

export type Locale = 'fr' | 'en';

export function getDictionary(locale: Locale | string | undefined): TranslationDictionary {
  return locale === 'en' ? (en as TranslationDictionary) : fr;
}

export { fr, en };
export type { TranslationDictionary };
