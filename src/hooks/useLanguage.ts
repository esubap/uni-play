import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { changeAppLanguage } from '@/locales/i18n';
import type { LanguageCode } from '@/types';
import { SUPPORTED_LANGUAGES } from '@/utils/constants';

export function useLanguage() {
  const { i18n } = useTranslation();
  const currentLanguage = (
    SUPPORTED_LANGUAGES.some((item) => item.code === i18n.language) ? i18n.language : 'en'
  ) as LanguageCode;

  const setLanguage = useCallback((lang: LanguageCode) => {
    changeAppLanguage(lang);
  }, []);

  return {
    currentLanguage,
    setLanguage,
    languages: SUPPORTED_LANGUAGES,
  };
}
