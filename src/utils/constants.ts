import type { LanguageOption } from '@/types';

export const THEME_STORAGE_KEY = 'uni-play-theme';
export const LANGUAGE_STORAGE_KEY = 'uni-play-lang';

export const SUPPORTED_LANGUAGES: LanguageOption[] = [
  {
    code: 'en',
    nativeLabel: 'English',
    englishLabel: 'English',
    shortLabel: 'EN',
  },
  {
    code: 'am',
    nativeLabel: 'አማርኛ',
    englishLabel: 'Amharic',
    shortLabel: 'አማ',
  },
  {
    code: 'om',
    nativeLabel: 'Afaan Oromoo',
    englishLabel: 'Afaan Oromo',
    shortLabel: 'OM',
  },
];
