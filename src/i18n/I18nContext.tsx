import React, { createContext, useContext } from 'react';
import { AppLanguage } from '../types/models';
import { TranslationSchema } from './types';
import { zhTW } from './zhTW';
import { zhCN } from './zhCN';
import { en } from './en';
import { ja } from './ja';
import { ko } from './ko';

const TRANSLATIONS: Record<AppLanguage, TranslationSchema> = {
  'zh-TW': zhTW,
  'zh-CN': zhCN,
  en,
  ja,
  ko,
};

export function getTranslations(language: AppLanguage = 'zh-TW'): TranslationSchema {
  return TRANSLATIONS[language] ?? zhTW;
}

interface I18nContextValue {
  language: AppLanguage;
  setLanguage: (lang: AppLanguage) => void;
  t: TranslationSchema;
}

const I18nContext = createContext<I18nContextValue>({
  language: 'zh-TW',
  setLanguage: () => {},
  t: zhTW,
});

export const I18nProvider: React.FC<{
  language: AppLanguage;
  onChangeLanguage: (lang: AppLanguage) => void;
  children: React.ReactNode;
}> = ({ language, onChangeLanguage, children }) => {
  const value: I18nContextValue = {
    language,
    setLanguage: onChangeLanguage,
    t: getTranslations(language),
  };

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
};

export function useI18n(): I18nContextValue {
  return useContext(I18nContext);
}
