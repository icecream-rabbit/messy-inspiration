import { AppLanguage } from '../types/models';
import { getTranslations } from '../i18n/I18nContext';

export function formatRelativeOrDate(
  timestamp: number,
  language: AppLanguage = 'zh-TW'
): string {
  const t = getTranslations(language);
  const locale = language === 'en' ? 'en-US' : 'zh-TW';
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
  const locale = language === 'en' ? 'en-US' : 'zh-TW';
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
