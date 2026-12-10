import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import enTranslation from '@/locales/en/translation.json';
import amTranslation from '@/locales/am/translation.json';
import omTranslation from '@/locales/om/translation.json';
import type { LanguageCode } from '@/types';
import { LANGUAGE_STORAGE_KEY } from '@/utils/constants';

const SUPPORTED_CODES: LanguageCode[] = ['en', 'am', 'om'];

function getSavedLanguage(): LanguageCode {
  try {
    const saved = localStorage.getItem(LANGUAGE_STORAGE_KEY);
    if (saved && SUPPORTED_CODES.includes(saved as LanguageCode)) {
      return saved as LanguageCode;
    }
  } catch {
    // Ignore storage access issues
  }
  return 'en';
}

void i18n.use(initReactI18next).init({
  resources: {
    en: { translation: enTranslation },
    am: { translation: amTranslation },
    om: { translation: omTranslation },
  },
  lng: getSavedLanguage(),
  fallbackLng: 'en',
  interpolation: {
    escapeValue: false,
  },
});

export function changeAppLanguage(lang: LanguageCode): void {
  void i18n.changeLanguage(lang);
  try {
    localStorage.setItem(LANGUAGE_STORAGE_KEY, lang);
    document.documentElement.lang = lang;
  } catch {
    // Ignore storage access issues
  }
}

export default i18n;
