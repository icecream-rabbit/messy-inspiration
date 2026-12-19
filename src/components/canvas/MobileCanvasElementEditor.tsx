import React, { useEffect, useRef, useState } from 'react';
import { Check, X } from 'lucide-react';
import { useI18n } from '../../i18n/I18nContext';
import { CreativeCanvasElement } from '../../types/models';

export interface MobileCanvasElementEditorProps {
  element: CreativeCanvasElement;
  onCommit: (updated: CreativeCanvasElement) => void;
  onClose: () => void;
}

export const MobileCanvasElementEditor: React.FC<MobileCanvasElementEditorProps> = ({
  element,
  onCommit,
  onClose,
}) => {
  const { t } = useI18n();
  const c = t.creativeCanvas;

  const isFrame = element.kind === 'frame';
  const [draftText, setDraftText] = useState(
    isFrame ? element.title ?? '' : element.text ?? ''
  );
  const [viewportStyle, setViewportStyle] = useState<React.CSSProperties>({});
  const inputRef = useRef<HTMLInputElement | null>(null);
  const areaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    const updateViewport = () => {
      const vv = window.visualViewport;
      if (!vv) {
        setViewportStyle({});
        return;
      }
      setViewportStyle({
        height: `${Math.round(vv.height)}px`,
        top: `${Math.round(vv.offsetTop)}px`,
      });
    };
    updateViewport();
    const vv = window.visualViewport;
    if (vv) {
      vv.addEventListener('resize', updateViewport);
      vv.addEventListener('scroll', updateViewport);
    }
    window.addEventListener('orientationchange', updateViewport);
    return () => {
      if (vv) {
        vv.removeEventListener('resize', updateViewport);
        vv.removeEventListener('scroll', updateViewport);
      }
      window.removeEventListener('orientationchange', updateViewport);
    };
  }, []);

  useEffect(() => {
    const id = window.setTimeout(() => {
      if (isFrame) {
        inputRef.current?.focus();
      } else {
        areaRef.current?.focus();
      }
    }, 50);
    return () => window.clearTimeout(id);
  }, [isFrame]);

  const handleDone = () => {
    const currentVal = isFrame ? element.title ?? '' : element.text ?? '';
    if (draftText !== currentVal) {
      onCommit({
        ...element,
        ...(isFrame ? { title: draftText } : { text: draftText }),
        updatedAt: Date.now(),
      });
    }
    onClose();
  };

  return (
    <div
      style={viewportStyle}
      className="md:hidden fixed inset-x-0 top-0 z-[140] h-[100dvh] bg-black/50 flex flex-col justify-end"
      onClick={handleDone}
      role="dialog"
      aria-modal="true"
      aria-label={c.mobileEditTitle}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-h-[82%] flex flex-col rounded-t-3xl bg-[#FAF9F5] dark:bg-[#1E201D] border-t border-[#1E1F1C]/12 dark:border-white/15 shadow-2xl overflow-hidden"
      >
        {/* Handle */}
        <div className="pt-2.5 flex justify-center shrink-0">
          <div className="w-10 h-1 rounded-full bg-[#1E1F1C]/20 dark:bg-white/25" />
        </div>

        {/* Header */}
        <header className="shrink-0 flex items-center justify-between px-3 py-2 border-b border-[#1E1F1C]/10 dark:border-white/12">
          <button
            type="button"
            onClick={onClose}
            aria-label={c.cancel}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#5C5A54] dark:text-[#B0ACA2] active:bg-[#1E1F1C]/10 dark:active:bg-white/10 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>

          <span className="text-sm font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
            {c.mobileEditTitle}
          </span>

          <button
            type="button"
            onClick={handleDone}
            className="min-h-[44px] px-3.5 flex items-center gap-1.5 rounded-xl bg-[#2F5E4E] text-white text-sm font-semibold cursor-pointer"
          >
            <Check className="w-4 h-4" />
            <span>{c.doneEditing}</span>
          </button>
        </header>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4">
          {isFrame ? (
            <input
              ref={inputRef}
              type="text"
              value={draftText}
              onChange={(e) => setDraftText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleDone();
              }}
              placeholder={c.frameTitlePlaceholder}
              className="w-full min-h-[48px] px-3.5 py-2.5 text-[16px] font-medium rounded-xl bg-white dark:bg-[#161715] border border-[#1E1F1C]/15 dark:border-white/15 text-[#1E1F1C] dark:text-[#ECEAE4] focus:outline-none focus:border-[#2F5E4E]"
            />
          ) : (
            <textarea
              ref={areaRef}
              value={draftText}
              onChange={(e) => setDraftText(e.target.value)}
              placeholder={c.textContentPlaceholder}
              rows={6}
              className="w-full min-h-[180px] resize-none px-3.5 py-3 text-[16px] leading-relaxed rounded-xl bg-white dark:bg-[#161715] border border-[#1E1F1C]/15 dark:border-white/15 text-[#1E1F1C] dark:text-[#ECEAE4] focus:outline-none focus:border-[#2F5E4E]"
            />
          )}
        </div>
      </div>
    </div>
  );
};
