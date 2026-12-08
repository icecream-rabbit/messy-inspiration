import React, { useEffect, useState } from 'react';
import {
  Database,
  Info,
  Scale,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { useI18n } from '../../i18n/I18nContext';
import { getLegalNoticeBundle } from '../../services/legalNotices';
import { LegalNoticeDocId } from '../../types/models';

interface LegalNoticesPanelProps {
  initialDoc?: LegalNoticeDocId;
  docJumpNonce?: number;
  onOpenWelcomeModal?: () => void;
}

export const LegalNoticesPanel: React.FC<LegalNoticesPanelProps> = ({
  initialDoc = 'privacy',
  docJumpNonce = 0,
  onOpenWelcomeModal,
}) => {
  const { language, t } = useI18n();
  const [activeDoc, setActiveDoc] = useState<LegalNoticeDocId>(initialDoc);

  useEffect(() => {
    setActiveDoc(initialDoc);
  }, [initialDoc, docJumpNonce]);

  const bundle = getLegalNoticeBundle(language);
  const currentDoc = bundle.docs[activeDoc];

  const docTabs: Array<{
    id: LegalNoticeDocId;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'privacy', label: t.settings.notices.docTabs.privacy, icon: ShieldCheck },
    { id: 'terms', label: t.settings.notices.docTabs.terms, icon: Scale },
    { id: 'data_backup', label: t.settings.notices.docTabs.data_backup, icon: Database },
  ];

  return (
    <div className="space-y-5">
      {/* Header & Welcome Trigger */}
      <section className="@container rounded-xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/10 p-4 sm:p-6 space-y-4">
        <div className="flex flex-col items-start gap-3 @lg:flex-row @lg:items-start @lg:justify-between @lg:gap-4">
          <div className="w-full min-w-0 @lg:w-auto @lg:flex-1">
            <h3 className="text-base font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
              {t.settings.notices.title}
            </h3>
            <p className="text-xs text-[#6E6C66] dark:text-[#9D9A93] mt-1 leading-relaxed">
              {t.settings.notices.desc}
            </p>
          </div>
          {onOpenWelcomeModal && (
            <button
              type="button"
              onClick={onOpenWelcomeModal}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-[#EFECE5] dark:bg-[#2A2C29] text-[#1E1F1C] dark:text-[#ECEAE4] hover:bg-[#E5E0D5] dark:hover:bg-[#353733] transition-colors cursor-pointer shrink-0"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#2F5E4E] dark:text-[#78C4A8] shrink-0" />
              <span>{t.settings.notices.openWelcomeBtn}</span>
            </button>
          )}
        </div>

        {/* Informational Draft Banner */}
        <div className="rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/10 dark:border-white/10 p-3.5 flex items-start gap-2.5">
          <Info className="w-4 h-4 text-[#2F5E4E] dark:text-[#78C4A8] mt-0.5 shrink-0" />
          <div className="min-w-0 space-y-1">
            <div className="text-xs font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
              {bundle.draftBannerTitle}
            </div>
            <p className="text-[11.5px] text-[#5D5B55] dark:text-[#A8A49B] leading-relaxed">
              {bundle.draftBannerBody}
            </p>
          </div>
        </div>

        {/* Document Tabs */}
        <div
          role="tablist"
          aria-label={t.settings.notices.title}
          className="flex flex-wrap items-center gap-1.5 pt-1"
        >
          {docTabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeDoc === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveDoc(tab.id)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#2F5E4E] text-white'
                    : 'bg-[#EFECE5] dark:bg-[#2A2C29] text-[#4F4D47] dark:text-[#C2BEB5] hover:text-[#1E1F1C] dark:hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Active Notice Document */}
      <article className="rounded-xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/10 p-4 sm:p-6 space-y-5">
        <header className="border-b border-[#1E1F1C]/8 dark:border-white/8 pb-4">
          <h4 className="text-base font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
            {currentDoc.title}
          </h4>
          <p className="text-xs text-[#6E6C66] dark:text-[#9D9A93] mt-1 leading-relaxed">
            {currentDoc.subtitle}
          </p>
        </header>

        <div className="space-y-5">
          {currentDoc.sections.map((section, idx) => (
            <section key={`${currentDoc.id}_${idx}`} className="space-y-2">
              <h5 className="text-[13px] font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
                {section.heading}
              </h5>
              {section.paragraphs?.map((p, pIdx) => (
                <p
                  key={pIdx}
                  className="text-xs text-[#3C3B36] dark:text-[#D1CEC6] leading-relaxed"
                >
                  {p}
                </p>
              ))}
              {section.bullets && section.bullets.length > 0 && (
                <ul className="list-disc pl-5 space-y-1.5 text-xs text-[#4F4D47] dark:text-[#C2BEB5] leading-relaxed">
                  {section.bullets.map((b, bIdx) => (
                    <li key={bIdx}>{b}</li>
                  ))}
                </ul>
              )}
            </section>
          ))}
        </div>
      </article>

      {/* Lightweight About This Project */}
      <section className="rounded-xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/10 p-4 sm:p-6 space-y-3">
        <h4 className="text-xs font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
          {bundle.aboutProjectTitle}
        </h4>
        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
          {bundle.aboutProjectItems.map((item) => (
            <div
              key={item.label}
              className="rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/8 dark:border-white/10 p-3"
            >
              <dt className="text-[11px] text-[#6E6C66] dark:text-[#9D9A93]">
                {item.label}
              </dt>
              <dd className="text-xs font-medium text-[#1E1F1C] dark:text-[#ECEAE4] mt-0.5 break-words">
                {item.value}
              </dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  );
};
