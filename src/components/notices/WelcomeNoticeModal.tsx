import React from 'react';
import {
  ArrowUpRight,
  BookOpen,
  Database,
  HardDrive,
  Scale,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { useI18n } from '../../i18n/I18nContext';
import { getLegalNoticeBundle } from '../../services/legalNotices';
import { LegalNoticeDocId } from '../../types/models';

interface WelcomeNoticeModalProps {
  isOpen: boolean;
  isVersionUpdate?: boolean;
  onDismiss: () => void;
  onOpenDocument: (docId: LegalNoticeDocId) => void;
}

export const WelcomeNoticeModal: React.FC<WelcomeNoticeModalProps> = ({
  isOpen,
  isVersionUpdate = false,
  onDismiss,
  onOpenDocument,
}) => {
  const { language, t } = useI18n();

  if (!isOpen) return null;

  const bundle = getLegalNoticeBundle(language);
  const w = bundle.welcome;

  const docButtons: Array<{
    id: LegalNoticeDocId;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'privacy', label: t.settings.notices.docTabs.privacy, icon: ShieldCheck },
    { id: 'terms', label: t.settings.notices.docTabs.terms, icon: Scale },
    { id: 'data_backup', label: t.settings.notices.docTabs.data_backup, icon: Database },
  ];

  const pointIcons = [HardDrive, Sparkles, Database];

  return (
    <div
      className="fixed inset-0 z-[120] bg-black/50 backdrop-blur-[1px] flex items-center justify-center p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="welcome-notice-title"
    >
      <div className="w-full max-w-2xl max-h-[90vh] flex flex-col rounded-2xl bg-[#FAF9F5] dark:bg-[#1E1F1D] border border-[#1E1F1C]/12 dark:border-white/15 shadow-2xl overflow-hidden">
        {/* Modal Header */}
        <div className="px-5 sm:px-6 pt-5 pb-4 bg-white dark:bg-[#232421] border-b border-[#1E1F1C]/10 dark:border-white/10 flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0 space-y-1.5">
            <div className="text-[11px] font-medium text-[#2F5E4E] dark:text-[#78C4A8]">
              {w.badge}
            </div>
            <h2
              id="welcome-notice-title"
              className="text-lg font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]"
            >
              {w.title}
            </h2>
            <p className="text-xs text-[#5D5B55] dark:text-[#A8A49B] leading-relaxed">
              {w.intro}
            </p>
          </div>
          <button
            type="button"
            onClick={onDismiss}
            aria-label={w.remindLaterBtn}
            title={w.remindLaterBtn}
            className="p-1.5 rounded-lg text-[#6E6C66] dark:text-[#9D9A93] hover:text-[#1E1F1C] dark:hover:text-white hover:bg-[#EFECE5] dark:hover:bg-white/10 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 min-h-0 overflow-y-auto px-5 sm:px-6 py-4 space-y-4">
          {isVersionUpdate && (
            <div className="rounded-lg bg-[#EBF2EF] dark:bg-[#22352E] border border-[#2F5E4E]/25 px-3.5 py-2.5 text-xs text-[#2F5E4E] dark:text-[#88C7B0] leading-relaxed">
              {w.updateNoticeNote}
            </div>
          )}

          {/* 3 Concise Welcome Sections */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {w.points.map((pt, idx) => {
              const Icon = pointIcons[idx] ?? BookOpen;
              return (
                <div
                  key={pt.title}
                  className="rounded-xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/10 p-3.5 space-y-1.5"
                >
                  <Icon className="w-4 h-4 text-[#2F5E4E] dark:text-[#78C4A8]" />
                  <div className="text-xs font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
                    {pt.title}
                  </div>
                  <p className="text-[11.5px] text-[#5D5B55] dark:text-[#A8A49B] leading-relaxed">
                    {pt.desc}
                  </p>
                </div>
              );
            })}
          </div>

          {/* Direct Links to About & Notices (No inline document duplication) */}
          <div className="rounded-xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/10 p-3.5 space-y-2.5">
            <div className="text-[11.5px] text-[#5D5B55] dark:text-[#A8A49B]">
              {w.readDocsHint}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {docButtons.map((btn) => {
                const Icon = btn.icon;
                return (
                  <button
                    key={btn.id}
                    type="button"
                    onClick={() => onOpenDocument(btn.id)}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-[#EFECE5] dark:bg-[#2A2C29] text-[#1E1F1C] dark:text-[#ECEAE4] hover:bg-[#E5E0D5] dark:hover:bg-[#353733] transition-colors cursor-pointer"
                  >
                    <Icon className="w-3.5 h-3.5 text-[#2F5E4E] dark:text-[#78C4A8] shrink-0" />
                    <span>{btn.label}</span>
                    <ArrowUpRight className="w-3 h-3 text-[#6E6C66] dark:text-[#9D9A93] shrink-0" />
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="px-5 sm:px-6 py-3.5 bg-white dark:bg-[#232421] border-t border-[#1E1F1C]/10 dark:border-white/10 flex flex-wrap items-center justify-end gap-2 shrink-0">
          <button
            type="button"
            onClick={onDismiss}
            className="w-full sm:w-auto px-4 py-2 rounded-lg text-xs font-medium bg-[#2F5E4E] hover:bg-[#264D40] text-white transition-colors cursor-pointer"
          >
            {w.acknowledgeBtn}
          </button>
        </div>
      </div>
    </div>
  );
};
