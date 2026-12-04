import React, { useState } from 'react';
import {
  ArrowLeft,
  Check,
  Lock,
  Plus,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { useI18n } from '../../i18n/I18nContext';
import { ArchiveMessage, ArchiveRecord } from '../../types/models';
import { formatFullDateTime } from '../../utils/formatters';

interface ArchiveEditPageProps {
  record: ArchiveRecord;
  onSaveAndReturn: (updated: ArchiveRecord) => void;
  onCancelReturn: () => void;
}

export const ArchiveEditPage: React.FC<ArchiveEditPageProps> = ({
  record,
  onSaveAndReturn,
  onCancelReturn,
}) => {
  const { language, t } = useI18n();
  const ep = t.archive.editPage;

  const [titleDraft, setTitleDraft] = useState(
    record.editedTitle ?? record.title
  );
  const [notesDraft, setNotesDraft] = useState(record.userNotes ?? '');
  const [messagesDraft, setMessagesDraft] = useState<ArchiveMessage[]>(
    (record.editedMessages ?? record.rawMessages).map((m) => ({ ...m }))
  );

  const handleUpdateMsg = (id: string, patch: Partial<ArchiveMessage>) => {
    setMessagesDraft((prev) =>
      prev.map((m) => (m.id === id ? { ...m, ...patch } : m))
    );
  };

  const handleRemoveMsg = (id: string) => {
    setMessagesDraft((prev) => prev.filter((m) => m.id !== id));
  };

  const handleAddWorkingNoteMsg = () => {
    const newMsg: ArchiveMessage = {
      id: `edit_msg_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      role: 'user',
      speakerName: language === 'en' ? 'Working Note' : '編修補充',
      content: '',
      timestamp: Date.now(),
    };
    setMessagesDraft((prev) => [...prev, newMsg]);
  };

  const handleRestoreOriginal = () => {
    setTitleDraft(record.title);
    setMessagesDraft(record.rawMessages.map((m) => ({ ...m })));
  };

  const handleSave = () => {
    onSaveAndReturn({
      ...record,
      editedTitle: titleDraft.trim() || record.title,
      editedMessages: messagesDraft,
      userNotes: notesDraft,
      updatedAt: Date.now(),
    });
  };

  return (
    <div className="max-w-4xl mx-auto space-y-5 min-w-0">
      {/* Top Editing Bar */}
      <div className="md:sticky md:top-0 z-20 rounded-xl bg-white/95 dark:bg-[#232421]/95 backdrop-blur-xs border border-[#1E1F1C]/12 dark:border-white/12 px-3 sm:px-4 py-3 shadow-xs flex flex-wrap items-center justify-between gap-2.5 sm:gap-3">
        <div className="flex flex-wrap items-center gap-2 sm:gap-3 min-w-0">
          <button
            type="button"
            onClick={onCancelReturn}
            className="flex items-center gap-1.5 px-2.5 py-2 md:py-1.5 text-xs font-medium rounded-md text-[#4F4D47] dark:text-[#C2BEB5] hover:bg-[#EFECE5] dark:hover:bg-white/10 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>{ep.backToRead}</span>
          </button>
          <span className="text-sm font-semibold text-[#1E1F1C] dark:text-[#ECEAE4] wrap-anywhere">
            {ep.modeTitle}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 max-w-full">
          <button
            type="button"
            onClick={handleRestoreOriginal}
            className="flex items-center gap-1.5 px-3 py-2 md:py-1.5 text-xs font-medium rounded-md bg-[#EFECE5] dark:bg-[#2A2C29] text-[#1E1F1C] dark:text-[#ECEAE4] hover:bg-[#E5E0D5] dark:hover:bg-[#353733] cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>{ep.restoreOriginal}</span>
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="flex items-center gap-1.5 px-3.5 py-2 md:py-1.5 text-xs font-medium rounded-md bg-[#2F5E4E] hover:bg-[#264D40] text-white cursor-pointer"
          >
            <Check className="w-3.5 h-3.5" />
            <span>{ep.saveAndReturn}</span>
          </button>
        </div>
      </div>

      {/* Original Import Protection Banner */}
      <div className="rounded-xl bg-[#EFECE5] dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/12 px-4 py-3 flex items-start gap-2.5 text-xs text-[#46443F] dark:text-[#C2BEB5]">
        <Lock className="w-4 h-4 text-[#2F5E4E] dark:text-[#6BAF96] shrink-0 mt-0.5" />
        <div className="min-w-0 flex-1 wrap-anywhere">
          <strong className="font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
            {ep.protectionTitle}{' '}
          </strong>
          {ep.protectionDesc(record.rawMessages.length)}
        </div>
      </div>

      {/* Working Title & Personal Notes */}
      <div className="rounded-xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/10 p-4 sm:p-5 space-y-4">
        <div>
          <label className="block text-xs font-medium text-[#5D5B55] dark:text-[#A8A49B] mb-1.5">
            {ep.workingTitleLabel}
          </label>
          <input
            type="text"
            value={titleDraft}
            onChange={(e) => setTitleDraft(e.target.value)}
            className="w-full px-3 py-2 text-base font-semibold rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/12 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4] focus:outline-none focus:border-[#2F5E4E]"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-[#5D5B55] dark:text-[#A8A49B] mb-1.5">
            {ep.personalNotesLabel}
          </label>
          <textarea
            rows={3}
            value={notesDraft}
            onChange={(e) => setNotesDraft(e.target.value)}
            placeholder={ep.personalNotesPlaceholder}
            className="w-full px-3 py-2 text-xs leading-relaxed rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/12 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4] focus:outline-none focus:border-[#2F5E4E]"
          />
        </div>
      </div>

      {/* Editable Working Messages */}
      <div className="rounded-xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/10 p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-sm font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
            {ep.messagesHeading(messagesDraft.length)}
          </h4>
          <button
            type="button"
            onClick={handleAddWorkingNoteMsg}
            className="flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md bg-[#EFECE5] dark:bg-[#2A2C29] text-[#1E1F1C] dark:text-[#ECEAE4] hover:bg-[#E5E0D5] dark:hover:bg-[#353733] cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{ep.addParagraph}</span>
          </button>
        </div>

        <div className="space-y-3">
          {messagesDraft.map((msg) => (
            <div
              key={msg.id}
              className="rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/10 dark:border-white/12 p-3 sm:p-3.5 space-y-2"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 min-w-0 flex-1">
                  <select
                    value={msg.role}
                    onChange={(e) =>
                      handleUpdateMsg(msg.id, {
                        role: e.target.value as ArchiveMessage['role'],
                      })
                    }
                    aria-label={ep.roleAria}
                    className="px-2 py-1 text-xs rounded bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/15 text-[#1E1F1C] dark:text-[#ECEAE4]"
                  >
                    <option value="user">{ep.roleUser}</option>
                    <option value="assistant">{ep.roleAssistant}</option>
                    <option value="system">{ep.roleSystem}</option>
                  </select>
                  <input
                    type="text"
                    value={msg.speakerName ?? ''}
                    onChange={(e) =>
                      handleUpdateMsg(msg.id, { speakerName: e.target.value })
                    }
                    placeholder={ep.speakerPlaceholder}
                    className="px-2 py-1 text-xs rounded bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/15 text-[#1E1F1C] dark:text-[#ECEAE4] w-full sm:w-40"
                  />
                  <span className="text-[11px] text-[#7A7770] font-tabular">
                    {formatFullDateTime(msg.timestamp, language)}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => handleRemoveMsg(msg.id)}
                  title={ep.removeFromWorking}
                  aria-label={ep.removeFromWorking}
                  className="p-1.5 text-[#8A8780] hover:text-red-700 dark:hover:text-red-400 cursor-pointer shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>

              <textarea
                rows={3}
                value={msg.content}
                onChange={(e) =>
                  handleUpdateMsg(msg.id, { content: e.target.value })
                }
                className="w-full min-w-0 px-3 py-2 text-[13px] leading-relaxed rounded bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4] focus:outline-none focus:border-[#2F5E4E]"
              />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
