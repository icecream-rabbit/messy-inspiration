import React, { useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { useI18n } from '../../i18n/I18nContext';
import { usePWAInstall } from '../../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ compact = false }) => {
  const { t } = useI18n();
  const { isInstalled, isInstallable, isIOS, install } = usePWAInstall();
  const [iosGuideOpen, setIosGuideOpen] = useState(false);

  if (isInstalled || (!isInstallable && !isIOS)) {
    return null;
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          if (isInstallable) {
            void install();
          } else if (isIOS) {
            setIosGuideOpen(true);
          }
        }}
        title={isIOS ? t.sync.pwaInstallIosBtn : t.sync.pwaInstallBtn}
        className={`w-full flex items-center gap-2 rounded-lg border border-[#1E1F1C]/12 dark:border-white/15 bg-white/80 dark:bg-[#232421] hover:bg-white dark:hover:bg-[#2A2C29] text-[#1E1F1C] dark:text-[#ECEAE4] text-xs font-medium transition-colors cursor-pointer ${
          compact ? 'justify-center p-2' : 'px-3 py-2'
        }`}
      >
        <Download className="w-3.5 h-3.5 text-[#2F5E4E] dark:text-[#6BAF96] shrink-0" />
        {!compact && (
          <span className="truncate">
            {isIOS ? t.sync.pwaInstallIosBtn : t.sync.pwaInstallBtn}
          </span>
        )}
      </button>

      {iosGuideOpen && (
        <div
          className="fixed inset-0 z-[120] bg-black/45 backdrop-blur-[1px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-ios-guide-title"
        >
          <div className="w-full max-w-sm rounded-xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/15 shadow-xl p-5 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <Share className="w-4 h-4 text-[#2F5E4E] dark:text-[#6BAF96] shrink-0" />
                <h3
                  id="pwa-ios-guide-title"
                  className="text-sm font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]"
                >
                  {t.sync.pwaIosTitle}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIosGuideOpen(false)}
                aria-label={t.sync.close}
                className="p-1 rounded text-[#6E6C66] hover:text-[#1E1F1C] dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-[#4F4D47] dark:text-[#C2BEB5] leading-relaxed">
              {t.sync.pwaIosStep1}
            </p>
            <p className="text-xs text-[#4F4D47] dark:text-[#C2BEB5] leading-relaxed">
              {t.sync.pwaIosStep2}
            </p>
            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={() => setIosGuideOpen(false)}
                className="px-3.5 py-1.5 rounded-md bg-[#2F5E4E] text-white text-xs font-medium hover:bg-[#264D40] cursor-pointer"
              >
                {t.sync.close}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
