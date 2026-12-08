import { AppLanguage } from '../types/models';
import { getTranslations } from '../i18n/I18nContext';

export const SUPPORTED_LANGUAGES: AppLanguage[] = [
  'zh-TW',
  'zh-CN',
  'en',
  'ja',
  'ko',
];

export function isSupportedLanguage(value: unknown): value is AppLanguage {
  return (
    value === 'zh-TW' ||
    value === 'en' ||
    value === 'zh-CN' ||
    value === 'ja' ||
    value === 'ko'
  );
}

export function getIntlLocale(language: AppLanguage = 'zh-TW'): string {
  switch (language) {
    case 'en':
      return 'en-US';
    case 'zh-CN':
      return 'zh-CN';
    case 'ja':
      return 'ja-JP';
    case 'ko':
      return 'ko-KR';
    case 'zh-TW':
    default:
      return 'zh-TW';
  }
}

export function getHtmlLangTag(language: AppLanguage = 'zh-TW'): string {
  switch (language) {
    case 'en':
      return 'en';
    case 'zh-CN':
      return 'zh-Hans';
    case 'ja':
      return 'ja';
    case 'ko':
      return 'ko';
    case 'zh-TW':
    default:
      return 'zh-Hant';
  }
}

export function suggestInitialLanguageFromBrowser(): AppLanguage {
  if (typeof navigator === 'undefined') return 'zh-TW';
  const candidates =
    Array.isArray(navigator.languages) && navigator.languages.length > 0
      ? navigator.languages
      : navigator.language
        ? [navigator.language]
        : [];

  for (const raw of candidates) {
    const tag = raw.toLowerCase();
    if (tag.startsWith('ja')) return 'ja';
    if (tag.startsWith('ko')) return 'ko';
    if (
      tag.startsWith('zh-hans') ||
      tag.startsWith('zh-cn') ||
      tag.startsWith('zh-sg')
    ) {
      return 'zh-CN';
    }
    if (tag.startsWith('zh')) {
      return 'zh-TW';
    }
    if (tag.startsWith('en')) return 'en';
  }
  return 'zh-TW';
}

export function formatRelativeOrDate(
  timestamp: number,
  language: AppLanguage = 'zh-TW'
): string {
  const t = getTranslations(language);
  const locale = getIntlLocale(language);
  const date = new Date(timestamp);
  const now = new Date();
  const diffMs = now.getTime() - timestamp;
  const diffMins = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMs / 3600000);

  if (diffMins < 1) return t.formatters.justNow;
  if (diffMins < 60) return t.formatters.minutesAgo(diffMins);
  if (diffHours < 24 && date.getDate() === now.getDate()) {
    return t.formatters.todayAt(
      date.toLocaleTimeString(locale, {
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      })
    );
  }

  return date.toLocaleDateString(locale, {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
}

export function formatFullDateTime(
  timestamp: number,
  language: AppLanguage = 'zh-TW'
): string {
  const locale = getIntlLocale(language);
  return new Date(timestamp).toLocaleString(locale, {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

export function formatFileSize(
  bytes?: number,
  language: AppLanguage = 'zh-TW'
): string {
  const t = getTranslations(language);
  if (!bytes || bytes <= 0) return t.formatters.unknownSize;
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function normalizeUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}
