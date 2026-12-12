import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Columns2,
  Copy,
  FileDiff,
  GitBranch,
  History,
  Plus,
  RotateCcw,
  Rows2,
  Search,
  Settings2,
  Trash2,
  X,
} from 'lucide-react';
import { useI18n } from '../../i18n/I18nContext';
import {
  CanvasItem,
  CreativeCanvasDoc,
  CreativePreviewData,
  CreativeVersionSnapshot,
  VersionHistoryConfig,
  VersionTargetKind,
} from '../../types/models';
import {
  computeLineDiff,
  resolveLiveTargetSnapshotData,
} from '../../utils/textDiff';
import { formatRelativeOrDate, getIntlLocale } from '../../utils/formatters';

interface CreativeVersionHistoryViewProps {
  snapshots: CreativeVersionSnapshot[];
  config: VersionHistoryConfig;
  creativePreviews: CreativePreviewData[];
  activePreviewId?: string;
  canvasItems: CanvasItem[];
  creativeCanvases: CreativeCanvasDoc[];
  highlightedSnapshotId?: string | null;
  onCreateSnapshot: (params: {
    title: string;
    changeDescription: string;
    targetKind: VersionTargetKind;
    targetId: string;
    customText?: string;
  }) => Promise<CreativeVersionSnapshot>;
  onSaveConfig: (next: VersionHistoryConfig) => Promise<void>;
  onRestoreSnapshot: (snapshot: CreativeVersionSnapshot) => Promise<void>;
  onDuplicateSnapshot: (snapshot: CreativeVersionSnapshot) => Promise<void>;
  onDeleteSnapshot: (id: string) => Promise<void>;
}

const LIVE_SENTINEL = '__current_live__';

export const CreativeVersionHistoryView: React.FC<
  CreativeVersionHistoryViewProps
> = ({
  snapshots,
  config,
  creativePreviews,
  activePreviewId,
  canvasItems,
  creativeCanvases,
  highlightedSnapshotId,
  onCreateSnapshot,
  onSaveConfig,
  onRestoreSnapshot,
  onDuplicateSnapshot,
  onDeleteSnapshot,
}) => {
  const { language, t } = useI18n();
  const v = t.versions;

  const [searchQuery, setSearchQuery] = useState('');
  const [kindFilter, setKindFilter] = useState<'all' | VersionTargetKind>('all');
  const [selectedSnapshotId, setSelectedSnapshotId] = useState<string | null>(
    () => snapshots[0]?.id ?? null
  );

  // Comparison state
  const [compareBaseId, setCompareBaseId] = useState<string>('');
  const [compareTargetId, setCompareTargetId] = useState<string>('');
  const [diffDisplayMode, setDiffDisplayMode] = useState<'side_by_side' | 'unified'>(
    'side_by_side'
  );

  // Modals / Panels
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newKind, setNewKind] = useState<VersionTargetKind>('creative_preview');
  const [newTargetId, setNewTargetId] = useState<string>(
    activePreviewId || creativePreviews[0]?.id || ''
  );
  const [newTitle, setNewTitle] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newCustomText, setNewCustomText] = useState('');
  const [createBusy, setCreateBusy] = useState(false);

  const [showAutoConfig, setShowAutoConfig] = useState(false);
  const [draftConfig, setDraftConfig] = useState<VersionHistoryConfig>(config);

  const [pendingRestore, setPendingRestore] =
    useState<CreativeVersionSnapshot | null>(null);
  const [pendingDelete, setPendingDelete] =
    useState<CreativeVersionSnapshot | null>(null);
  const [noticeMessage, setNoticeMessage] = useState<string | null>(null);

  useEffect(() => {
    setDraftConfig(config);
  }, [config]);

  useEffect(() => {
    if (highlightedSnapshotId) {
      setSelectedSnapshotId(highlightedSnapshotId);
      setCompareBaseId(highlightedSnapshotId);
      const hit = snapshots.find((s) => s.id === highlightedSnapshotId);
      if (hit && hit.targetKind !== 'custom_text') {
        setCompareTargetId(LIVE_SENTINEL);
      }
    }
  }, [highlightedSnapshotId, snapshots]);

  useEffect(() => {
    if (newKind === 'creative_preview') {
      setNewTargetId(activePreviewId || creativePreviews[0]?.id || '');
    } else if (newKind === 'messy_space_note') {
      setNewTargetId(canvasItems[0]?.id ?? '');
    } else if (newKind === 'creative_canvas') {
      setNewTargetId(creativeCanvases[0]?.id ?? '');
    } else {
      setNewTargetId(`custom_${Date.now()}`);
    }
  }, [newKind, activePreviewId, creativePreviews, canvasItems, creativeCanvases]);

  const showToast = (msg: string) => {
    setNoticeMessage(msg);
    window.setTimeout(() => setNoticeMessage(null), 3200);
  };

  const filteredSnapshots = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return [...snapshots]
      .sort((a, b) => b.createdAt - a.createdAt)
      .filter((s) => {
        if (kindFilter !== 'all' && s.targetKind !== kindFilter) return false;
        if (!q) return true;
        return (
          s.title.toLowerCase().includes(q) ||
          s.changeDescription.toLowerCase().includes(q) ||
          s.targetTitle.toLowerCase().includes(q) ||
          s.plainTextSnapshot.toLowerCase().includes(q)
        );
      });
  }, [snapshots, searchQuery, kindFilter]);

  const selectedSnapshot = useMemo(
    () => snapshots.find((s) => s.id === selectedSnapshotId) ?? null,
    [snapshots, selectedSnapshotId]
  );

  // Pair snapshots sharing the same target so users can easily compare any two versions
  const comparisonActive = Boolean(compareBaseId && compareTargetId);

  const baseSnapshot = useMemo(
    () => snapshots.find((s) => s.id === compareBaseId) ?? null,
    [snapshots, compareBaseId]
  );

  const targetResolution = useMemo(() => {
    if (!compareTargetId) return null;
    if (compareTargetId === LIVE_SENTINEL && baseSnapshot) {
      const live = resolveLiveTargetSnapshotData(
        baseSnapshot.targetKind,
        baseSnapshot.targetId,
        creativePreviews,
        canvasItems,
        creativeCanvases
      );
      if (live && live.exists) {
        return {
          label: `${v.diffLiveOption} (${live.targetTitle})`,
          text: live.plainText,
        };
      }
      return null;
    }
    const snap = snapshots.find((s) => s.id === compareTargetId);
    if (!snap) return null;
    return {
      label: `${snap.title} (${formatRelativeOrDate(snap.createdAt, language)})`,
      text: snap.plainTextSnapshot,
    };
  }, [
    compareTargetId,
    baseSnapshot,
    creativePreviews,
    canvasItems,
    creativeCanvases,
    snapshots,
    v.diffLiveOption,
    language,
  ]);

  const diffResult = useMemo(() => {
    if (!baseSnapshot || !targetResolution) return null;
    return computeLineDiff(baseSnapshot.plainTextSnapshot, targetResolution.text);
  }, [baseSnapshot, targetResolution]);

  const isSelectedSnapshotMatchingLive = useMemo(() => {
    if (!selectedSnapshot || selectedSnapshot.targetKind === 'custom_text') {
      return false;
    }
    const live = resolveLiveTargetSnapshotData(
      selectedSnapshot.targetKind,
      selectedSnapshot.targetId,
      creativePreviews,
      canvasItems,
      creativeCanvases
    );
    return Boolean(
      live && live.exists && live.plainText === selectedSnapshot.plainTextSnapshot
    );
  }, [selectedSnapshot, creativePreviews, canvasItems, creativeCanvases]);

  const handleSubmitCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newKind === 'custom_text' && !newCustomText.trim()) return;
    if (
      (newKind === 'creative_preview' ||
        newKind === 'messy_space_note' ||
        newKind === 'creative_canvas') &&
      !newTargetId
    ) {
      return;
    }
    setCreateBusy(true);
    try {
      const created = await onCreateSnapshot({
        title: newTitle.trim(),
        changeDescription: newDesc.trim(),
        targetKind: newKind,
        targetId: newTargetId,
        customText: newKind === 'custom_text' ? newCustomText : undefined,
      });
      setSelectedSnapshotId(created.id);
      setShowCreateForm(false);
      setNewTitle('');
      setNewDesc('');
      setNewCustomText('');
      showToast(v.noticeSaved(created.title));
    } finally {
      setCreateBusy(false);
    }
  };

  const handleStartCompare = (snap: CreativeVersionSnapshot, withLive: boolean) => {
    setSelectedSnapshotId(snap.id);
    setCompareBaseId(snap.id);
    if (withLive && snap.targetKind !== 'custom_text') {
      setCompareTargetId(LIVE_SENTINEL);
    } else {
      const peer = snapshots.find(
        (other) =>
          other.id !== snap.id &&
          other.targetKind === snap.targetKind &&
          other.targetId === snap.targetId
      );
      if (peer) {
        setCompareTargetId(peer.id);
      } else if (snap.targetKind !== 'custom_text') {
        setCompareTargetId(LIVE_SENTINEL);
      } else {
        const anyOther = snapshots.find((other) => other.id !== snap.id);
        if (anyOther) setCompareTargetId(anyOther.id);
      }
    }
  };

  const renderSnapshotTypeBadge = (snap: CreativeVersionSnapshot) => {
    if (snap.snapshotType === 'pre_restore_backup') {
      return (
        <span className="px-2 py-0.5 text-[10px] font-medium rounded bg-amber-100 dark:bg-amber-950/60 text-amber-900 dark:text-amber-200 border border-amber-300/60 dark:border-amber-800/60">
          {v.snapshotTypePreRestore}
        </span>
      );
    }
    if (snap.snapshotType === 'auto') {
      return (
        <span className="px-2 py-0.5 text-[10px] font-medium rounded bg-[#EFECE5] dark:bg-[#2A2C29] text-[#4F4D47] dark:text-[#C2BEB5]">
          {v.snapshotTypeAuto}
        </span>
      );
    }
    return (
      <span className="px-2 py-0.5 text-[10px] font-medium rounded bg-[#EBF2EF] dark:bg-[#22352E] text-[#2F5E4E] dark:text-[#88C7B0]">
        {v.snapshotTypeManual}
      </span>
    );
  };

  return (
    <div className="h-full flex flex-col bg-[#F6F5F0] dark:bg-[#161715] overflow-hidden">
      {/* Header */}
      <header className="px-4 sm:px-6 py-4 bg-[#FAF9F5] dark:bg-[#1C1D1B] border-b border-[#1E1F1C]/10 dark:border-white/10 shrink-0">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <History className="w-5 h-5 text-[#2F5E4E] dark:text-[#78C4A8] shrink-0" />
              <h2 className="text-lg font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
                {v.title}
              </h2>
              <span
                className={`text-[11px] px-2 py-0.5 rounded font-medium ${
                  config.autoSnapshotEnabled
                    ? 'bg-[#EBF2EF] dark:bg-[#22352E] text-[#2F5E4E] dark:text-[#88C7B0]'
                    : 'bg-[#EFECE5] dark:bg-[#2A2C29] text-[#6E6C66] dark:text-[#9D9A93]'
                }`}
              >
                {config.autoSnapshotEnabled
                  ? v.autoEnabledBadge
                  : v.autoDisabledBadge}
              </span>
            </div>
            <p className="text-xs text-[#6E6C66] dark:text-[#9D9A93] mt-1">
              {v.subtitle}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowAutoConfig((prev) => !prev)}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-[#1E1F1C]/15 dark:border-white/15 bg-white dark:bg-[#232421] text-[#1E1F1C] dark:text-[#ECEAE4] hover:bg-[#EFECE5] dark:hover:bg-[#2A2C29] cursor-pointer"
            >
              <Settings2 className="w-3.5 h-3.5" />
              <span>{v.autoSettingsBtn}</span>
            </button>
            <button
              type="button"
              onClick={() => setShowCreateForm((prev) => !prev)}
              className="flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-lg bg-[#2F5E4E] hover:bg-[#264D40] text-white cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{v.newSnapshotBtn}</span>
            </button>
          </div>
        </div>

        {noticeMessage && (
          <div className="mt-3 rounded-lg bg-[#EBF2EF] dark:bg-[#22352E] border border-[#2F5E4E]/25 px-3 py-2 text-xs text-[#2F5E4E] dark:text-[#88C7B0] flex items-center gap-2">
            <Check className="w-3.5 h-3.5 shrink-0" />
            <span>{noticeMessage}</span>
          </div>
        )}
      </header>

      {/* Optional Auto-Snapshot Configuration Drawer */}
      {showAutoConfig && (
        <section className="px-4 sm:px-6 py-4 bg-white dark:bg-[#232421] border-b border-[#1E1F1C]/10 dark:border-white/10 shrink-0">
          <div className="max-w-4xl space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
                {v.autoConfigTitle}
              </h3>
              <button
                type="button"
                onClick={() => setShowAutoConfig(false)}
                className="p-1 text-[#6E6C66] hover:text-[#1E1F1C] dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <label className="flex items-center gap-2 cursor-pointer text-[#1E1F1C] dark:text-[#ECEAE4]">
              <input
                type="checkbox"
                checked={draftConfig.autoSnapshotEnabled}
                onChange={(e) =>
                  setDraftConfig((prev) => ({
                    ...prev,
                    autoSnapshotEnabled: e.target.checked,
                  }))
                }
                className="accent-[#2F5E4E]"
              />
              <span className="font-medium">{v.autoConfigEnableLabel}</span>
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] text-[#6E6C66] dark:text-[#9D9A93] mb-1">
                  {v.autoTriggerLabel}
                </label>
                <select
                  value={draftConfig.triggerMode}
                  onChange={(e) =>
                    setDraftConfig((prev) => ({
                      ...prev,
                      triggerMode: e.target.value as VersionHistoryConfig['triggerMode'],
                    }))
                  }
                  className="w-full px-2.5 py-1.5 rounded bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/12 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4]"
                >
                  <option value="on_significant_edit">{v.autoTriggerEdit}</option>
                  <option value="interval">{v.autoTriggerInterval}</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-[#6E6C66] dark:text-[#9D9A93] mb-1">
                  {v.autoIntervalMinutesLabel}
                </label>
                <input
                  type="number"
                  min={1}
                  max={240}
                  value={draftConfig.intervalMinutes}
                  onChange={(e) =>
                    setDraftConfig((prev) => ({
                      ...prev,
                      intervalMinutes: Math.max(1, Number(e.target.value) || 5),
                    }))
                  }
                  className="w-full px-2.5 py-1.5 rounded bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/12 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4]"
                />
              </div>
              <div>
                <label className="block text-[11px] text-[#6E6C66] dark:text-[#9D9A93] mb-1">
                  {v.autoMaxKeepLabel}
                </label>
                <input
                  type="number"
                  min={5}
                  max={200}
                  value={draftConfig.maxAutoSnapshots}
                  onChange={(e) =>
                    setDraftConfig((prev) => ({
                      ...prev,
                      maxAutoSnapshots: Math.max(5, Number(e.target.value) || 20),
                    }))
                  }
                  className="w-full px-2.5 py-1.5 rounded bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/12 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4]"
                />
              </div>
            </div>

            <p className="text-[11px] text-[#6E6C66] dark:text-[#9D9A93]">
              {v.autoConfigNote}
            </p>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAutoConfig(false)}
                className="px-3 py-1.5 rounded bg-[#EFECE5] dark:bg-[#2A2C29] text-[#1E1F1C] dark:text-[#ECEAE4] cursor-pointer"
              >
                {v.cancelBtn}
              </button>
              <button
                type="button"
                onClick={() => {
                  void onSaveConfig(draftConfig);
                  setShowAutoConfig(false);
                }}
                className="px-3.5 py-1.5 rounded bg-[#2F5E4E] text-white font-medium cursor-pointer"
              >
                {v.saveConfigBtn}
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Manual Snapshot Creation Panel */}
      {showCreateForm && (
        <section className="px-4 sm:px-6 py-4 bg-white dark:bg-[#232421] border-b border-[#1E1F1C]/10 dark:border-white/10 shrink-0 max-h-[55vh] overflow-y-auto">
          <form onSubmit={(e) => void handleSubmitCreate(e)} className="max-w-4xl space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
                {v.createFormTitle}
              </h3>
              <button
                type="button"
                onClick={() => setShowCreateForm(false)}
                className="p-1 text-[#6E6C66] hover:text-[#1E1F1C] dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] text-[#6E6C66] dark:text-[#9D9A93] mb-1">
                  {v.targetKindLabel}
                </label>
                <select
                  value={newKind}
                  onChange={(e) => setNewKind(e.target.value as VersionTargetKind)}
                  className="w-full px-2.5 py-1.5 rounded bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/12 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4]"
                >
                  <option value="creative_preview">
                    {v.targetKinds.creative_preview}
                  </option>
                  <option value="messy_space_note">
                    {v.targetKinds.messy_space_note}
                  </option>
                  <option value="creative_canvas">
                    {v.targetKinds.creative_canvas}
                  </option>
                  <option value="custom_text">{v.targetKinds.custom_text}</option>
                </select>
              </div>

              {(newKind === 'creative_preview' ||
                newKind === 'messy_space_note' ||
                newKind === 'creative_canvas') && (
                <div>
                  <label className="block text-[11px] text-[#6E6C66] dark:text-[#9D9A93] mb-1">
                    {v.targetItemLabel}
                  </label>
                  <select
                    value={newTargetId}
                    onChange={(e) => setNewTargetId(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/12 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4]"
                  >
                    {newKind === 'creative_preview'
                      ? creativePreviews.map((pv) => (
                          <option key={pv.id} value={pv.id}>
                            {pv.conceptTitle || pv.id}
                          </option>
                        ))
                      : newKind === 'messy_space_note'
                        ? canvasItems.map((it) => (
                            <option key={it.id} value={it.id}>
                              {it.title || it.fileName || it.id}
                            </option>
                          ))
                        : creativeCanvases.map((cc) => (
                            <option key={cc.id} value={cc.id}>
                              {cc.title}
                            </option>
                          ))}
                  </select>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] text-[#6E6C66] dark:text-[#9D9A93] mb-1">
                  {v.snapshotTitleLabel}
                </label>
                <input
                  type="text"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder={v.snapshotTitlePlaceholder}
                  className="w-full px-2.5 py-1.5 rounded bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/12 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4]"
                />
              </div>
              <div>
                <label className="block text-[11px] text-[#6E6C66] dark:text-[#9D9A93] mb-1">
                  {v.changeDescLabel}
                </label>
                <input
                  type="text"
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                  placeholder={v.changeDescPlaceholder}
                  className="w-full px-2.5 py-1.5 rounded bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/12 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4]"
                />
              </div>
            </div>

            {newKind === 'custom_text' && (
              <div>
                <label className="block text-[11px] text-[#6E6C66] dark:text-[#9D9A93] mb-1">
                  {v.customTextLabel}
                </label>
                <textarea
                  rows={4}
                  value={newCustomText}
                  onChange={(e) => setNewCustomText(e.target.value)}
                  placeholder={v.customTextPlaceholder}
                  className="w-full px-2.5 py-2 rounded bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/12 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4]"
                />
              </div>
            )}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowCreateForm(false)}
                className="px-3 py-1.5 rounded bg-[#EFECE5] dark:bg-[#2A2C29] text-[#1E1F1C] dark:text-[#ECEAE4] cursor-pointer"
              >
                {v.cancelBtn}
              </button>
              <button
                type="submit"
                disabled={
                  createBusy ||
                  (newKind === 'custom_text' && !newCustomText.trim()) ||
                  ((newKind === 'creative_preview' ||
                    newKind === 'messy_space_note' ||
                    newKind === 'creative_canvas') &&
                    !newTargetId)
                }
                className="px-4 py-1.5 rounded bg-[#2F5E4E] hover:bg-[#264D40] text-white font-medium disabled:opacity-45 cursor-pointer"
              >
                {v.saveSnapshotBtn}
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Search & Filter Strip */}
      <div className="px-4 sm:px-6 py-2.5 bg-[#FAF9F5] dark:bg-[#1C1D1B] border-b border-[#1E1F1C]/10 dark:border-white/10 flex flex-wrap items-center gap-2.5 shrink-0 text-xs">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-3.5 h-3.5 text-[#7A7770] absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={v.searchPlaceholder}
            className="w-full pl-8 pr-3 py-1.5 rounded-md bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4] focus:outline-none focus:border-[#2F5E4E]"
          />
        </div>

        <select
          value={kindFilter}
          onChange={(e) => setKindFilter(e.target.value as 'all' | VersionTargetKind)}
          className="px-2.5 py-1.5 rounded-md bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4]"
        >
          <option value="all">{v.filterAllKinds}</option>
          <option value="creative_preview">{v.targetKinds.creative_preview}</option>
          <option value="messy_space_note">{v.targetKinds.messy_space_note}</option>
          <option value="creative_canvas">{v.targetKinds.creative_canvas}</option>
          <option value="custom_text">{v.targetKinds.custom_text}</option>
        </select>
      </div>

      {/* Main Split Workspace */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
        {/* Left: Chronological Version Timeline */}
        <aside className="w-full lg:w-[370px] xl:w-[410px] shrink-0 border-b lg:border-b-0 lg:border-r border-[#1E1F1C]/10 dark:border-white/10 bg-[#FAF9F5] dark:bg-[#1C1D1B] overflow-y-auto p-3 sm:p-4 space-y-2.5 max-h-[42vh] lg:max-h-none">
          {snapshots.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#1E1F1C]/15 dark:border-white/15 p-5 text-center space-y-2">
              <GitBranch className="w-7 h-7 mx-auto text-[#7A7770]" />
              <div className="text-sm font-medium text-[#1E1F1C] dark:text-[#ECEAE4]">
                {v.emptyTitle}
              </div>
              <p className="text-xs text-[#6E6C66] dark:text-[#9D9A93] leading-relaxed">
                {v.emptyDesc}
              </p>
            </div>
          ) : filteredSnapshots.length === 0 ? (
            <div className="text-xs text-[#6E6C66] dark:text-[#9D9A93] py-6 text-center">
              {v.noMatches}
            </div>
          ) : (
            filteredSnapshots.map((snap) => {
              const isSelected = selectedSnapshotId === snap.id;
              return (
                <div
                  key={snap.id}
                  onClick={() => {
                    setSelectedSnapshotId(snap.id);
                    if (comparisonActive) {
                      setCompareBaseId(snap.id);
                    }
                  }}
                  className={`rounded-xl border p-3.5 transition-colors cursor-pointer space-y-2 ${
                    isSelected
                      ? 'bg-[#EBF2EF]/75 dark:bg-[#22352E]/65 border-[#2F5E4E] dark:border-[#6BAF96]'
                      : 'bg-white dark:bg-[#232421] border-[#1E1F1C]/10 dark:border-white/10 hover:border-[#2F5E4E]/45'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[#1E1F1C] dark:text-[#ECEAE4] break-words">
                        {snap.title}
                      </div>
                      <div className="text-[11px] text-[#6E6C66] dark:text-[#9D9A93] mt-0.5 font-tabular">
                        {formatRelativeOrDate(snap.createdAt, language)} ·{' '}
                        {v.targetKinds[snap.targetKind]}
                      </div>
                    </div>
                    {renderSnapshotTypeBadge(snap)}
                  </div>

                  <div className="text-[11.5px] font-medium text-[#4F4D47] dark:text-[#C2BEB5] truncate">
                    {snap.targetTitle}
                  </div>

                  {snap.changeDescription && (
                    <p className="text-xs text-[#5D5B55] dark:text-[#A8A49B] line-clamp-2">
                      {snap.changeDescription}
                    </p>
                  )}

                  <div
                    className="flex flex-wrap items-center gap-1.5 pt-1"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      onClick={() => handleStartCompare(snap, false)}
                      className="flex items-center gap-1 px-2 py-1 text-[11px] rounded bg-[#EFECE5] dark:bg-[#2A2C29] text-[#1E1F1C] dark:text-[#ECEAE4] hover:bg-[#E5E0D5] dark:hover:bg-[#353733] cursor-pointer"
                    >
                      <FileDiff className="w-3 h-3" />
                      <span>{v.compareBtn}</span>
                    </button>
                    {snap.targetKind !== 'custom_text' && (
                      <button
                        type="button"
                        onClick={() => handleStartCompare(snap, true)}
                        className="px-2 py-1 text-[11px] rounded bg-[#EFECE5] dark:bg-[#2A2C29] text-[#2F5E4E] dark:text-[#88C7B0] hover:bg-[#E5E0D5] dark:hover:bg-[#353733] cursor-pointer"
                      >
                        {v.compareWithLiveBtn}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        void onDuplicateSnapshot(snap).then(() =>
                          showToast(
                            v.noticeDuplicated(`${snap.title} ${v.duplicateSuffix}`)
                          )
                        );
                      }}
                      className="flex items-center gap-1 px-2 py-1 text-[11px] rounded bg-[#EFECE5] dark:bg-[#2A2C29] text-[#1E1F1C] dark:text-[#ECEAE4] hover:bg-[#E5E0D5] dark:hover:bg-[#353733] cursor-pointer"
                    >
                      <Copy className="w-3 h-3" />
                      <span>{v.duplicateBtn}</span>
                    </button>
                    {snap.targetKind !== 'custom_text' && (
                      <button
                        type="button"
                        onClick={() => setPendingRestore(snap)}
                        className="flex items-center gap-1 px-2 py-1 text-[11px] rounded bg-[#2F5E4E] text-white hover:bg-[#264D40] cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>{v.restoreBtn}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setPendingDelete(snap)}
                      className="p-1 text-[#7A7770] hover:text-red-700 dark:hover:text-red-400 cursor-pointer ml-auto"
                      aria-label={v.deleteBtn}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </aside>

        {/* Right: Version Content Inspector OR Side-by-Side Diff Viewer */}
        <section className="flex-1 min-w-0 overflow-y-auto p-4 sm:p-6">
          {comparisonActive && baseSnapshot && targetResolution && diffResult ? (
            <div className="max-w-5xl mx-auto space-y-4">
              <div className="rounded-xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/10 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <FileDiff className="w-4 h-4 text-[#2F5E4E] dark:text-[#78C4A8]" />
                    <h3 className="text-sm font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
                      {v.diffHeading}
                    </h3>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <div className="flex items-center rounded-md bg-[#EFECE5] dark:bg-[#171816] p-0.5 border border-[#1E1F1C]/8 dark:border-white/10">
                      <button
                        type="button"
                        onClick={() => setDiffDisplayMode('side_by_side')}
                        className={`flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-medium cursor-pointer ${
                          diffDisplayMode === 'side_by_side'
                            ? 'bg-white dark:bg-[#2A2C29] text-[#1E1F1C] dark:text-[#ECEAE4] shadow-xs'
                            : 'text-[#6E6C66] dark:text-[#9D9A93]'
                        }`}
                      >
                        <Columns2 className="w-3 h-3" />
                        <span>{v.sideBySideMode}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setDiffDisplayMode('unified')}
                        className={`flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-medium cursor-pointer ${
                          diffDisplayMode === 'unified'
                            ? 'bg-white dark:bg-[#2A2C29] text-[#1E1F1C] dark:text-[#ECEAE4] shadow-xs'
                            : 'text-[#6E6C66] dark:text-[#9D9A93]'
                        }`}
                      >
                        <Rows2 className="w-3 h-3" />
                        <span>{v.unifiedMode}</span>
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setCompareBaseId('');
                        setCompareTargetId('');
                      }}
                      className="px-2.5 py-1 rounded bg-[#EFECE5] dark:bg-[#2A2C29] text-[#1E1F1C] dark:text-[#ECEAE4] cursor-pointer"
                    >
                      {v.diffCloseBtn}
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div>
                    <label className="block text-[11px] text-[#6E6C66] dark:text-[#9D9A93] mb-1">
                      {v.diffBaseLabel}
                    </label>
                    <select
                      value={compareBaseId}
                      onChange={(e) => setCompareBaseId(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/12 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4]"
                    >
                      {snapshots.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.title} · {formatRelativeOrDate(s.createdAt, language)}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] text-[#6E6C66] dark:text-[#9D9A93] mb-1">
                      {v.diffTargetLabel}
                    </label>
                    <select
                      value={compareTargetId}
                      onChange={(e) => setCompareTargetId(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/12 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4]"
                    >
                      {baseSnapshot.targetKind !== 'custom_text' && (
                        <option value={LIVE_SENTINEL}>{v.diffLiveOption}</option>
                      )}
                      {snapshots
                        .filter((s) => s.id !== compareBaseId)
                        .map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.title} · {formatRelativeOrDate(s.createdAt, language)}
                          </option>
                        ))}
                    </select>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-[11.5px] font-tabular text-[#5D5B55] dark:text-[#A8A49B]">
                  <span>
                    {v.diffStats(
                      diffResult.addedCount,
                      diffResult.removedCount,
                      diffResult.unchangedCount
                    )}
                  </span>
                  <div className="flex items-center gap-3">
                    <span className="flex items-center gap-1 text-red-700 dark:text-red-300">
                      <span className="font-mono font-bold">-</span>
                      <span>{v.diffRemovedLegend}</span>
                    </span>
                    <span className="flex items-center gap-1 text-[#2F5E4E] dark:text-[#78C4A8]">
                      <span className="font-mono font-bold">+</span>
                      <span>{v.diffAddedLegend}</span>
                    </span>
                  </div>
                </div>
              </div>

              {diffResult.addedCount === 0 && diffResult.removedCount === 0 ? (
                <div className="rounded-xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/10 p-6 text-center text-xs text-[#6E6C66] dark:text-[#9D9A93]">
                  {v.diffNoChanges}
                </div>
              ) : diffDisplayMode === 'side_by_side' ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="rounded-xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/10 overflow-hidden">
                    <div className="px-3.5 py-2 bg-[#FAF9F5] dark:bg-[#1C1D1B] border-b border-[#1E1F1C]/10 dark:border-white/10 text-xs font-medium text-[#1E1F1C] dark:text-[#ECEAE4] truncate">
                      {baseSnapshot.title}
                    </div>
                    <div className="font-mono text-[12px] leading-relaxed overflow-x-auto">
                      {diffResult.lines
                        .filter((l) => l.type !== 'added')
                        .map((l, idx) => (
                          <div
                            key={`old_${idx}`}
                            className={`flex gap-2 px-3 py-0.5 ${
                              l.type === 'removed'
                                ? 'bg-red-50 dark:bg-red-950/40 text-red-900 dark:text-red-200'
                                : 'text-[#2D2E2A] dark:text-[#D5D2CA]'
                            }`}
                          >
                            <span className="w-7 shrink-0 text-right opacity-50 select-none">
                              {l.oldLineNum ?? ''}
                            </span>
                            <span className="w-3 shrink-0 font-bold select-none">
                              {l.type === 'removed' ? '-' : ' '}
                            </span>
                            <span className="whitespace-pre-wrap break-words flex-1">
                              {l.text || ' '}
                            </span>
                          </div>
                        ))}
                    </div>
                  </div>

                  <div className="rounded-xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/10 overflow-hidden">
                    <div className="px-3.5 py-2 bg-[#FAF9F5] dark:bg-[#1C1D1B] border-b border-[#1E1F1C]/10 dark:border-white/10 text-xs font-medium text-[#1E1F1C] dark:text-[#ECEAE4] truncate">
                      {targetResolution.label}
                    </div>
                    <div className="font-mono text-[12px] leading-relaxed overflow-x-auto">
                      {diffResult.lines
                        .filter((l) => l.type !== 'removed')
                        .map((l, idx) => (
                          <div
                            key={`new_${idx}`}
                            className={`flex gap-2 px-3 py-0.5 ${
                              l.type === 'added'
                                ? 'bg-[#EBF2EF] dark:bg-[#1E352D] text-[#1D4437] dark:text-[#9FD7C1]'
                                : 'text-[#2D2E2A] dark:text-[#D5D2CA]'
                            }`}
                          >
                            <span className="w-7 shrink-0 text-right opacity-50 select-none">
                              {l.newLineNum ?? ''}
                            </span>
                            <span className="w-3 shrink-0 font-bold select-none">
                              {l.type === 'added' ? '+' : ' '}
                            </span>
                            <span className="whitespace-pre-wrap break-words flex-1">
                              {l.text || ' '}
                            </span>
                          </div>
                        ))}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="rounded-xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/10 overflow-hidden font-mono text-[12px] leading-relaxed">
                  {diffResult.lines.map((l, idx) => (
                    <div
                      key={`u_${idx}`}
                      className={`flex gap-2 px-3.5 py-0.5 ${
                        l.type === 'removed'
                          ? 'bg-red-50 dark:bg-red-950/40 text-red-900 dark:text-red-200'
                          : l.type === 'added'
                            ? 'bg-[#EBF2EF] dark:bg-[#1E352D] text-[#1D4437] dark:text-[#9FD7C1]'
                            : 'text-[#2D2E2A] dark:text-[#D5D2CA]'
                      }`}
                    >
                      <span className="w-7 shrink-0 text-right opacity-45 select-none">
                        {l.oldLineNum ?? ''}
                      </span>
                      <span className="w-7 shrink-0 text-right opacity-45 select-none">
                        {l.newLineNum ?? ''}
                      </span>
                      <span className="w-3 shrink-0 font-bold select-none">
                        {l.type === 'added' ? '+' : l.type === 'removed' ? '-' : ' '}
                      </span>
                      <span className="whitespace-pre-wrap break-words flex-1">
                        {l.text || ' '}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : selectedSnapshot ? (
            <div className="max-w-4xl mx-auto space-y-4">
              <div className="rounded-xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/10 p-5 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
                        {selectedSnapshot.title}
                      </h3>
                      {renderSnapshotTypeBadge(selectedSnapshot)}
                      {isSelectedSnapshotMatchingLive && (
                        <span className="px-2 py-0.5 text-[10.5px] font-medium rounded bg-[#2F5E4E] text-white">
                          {v.currentLiveBadge}
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-[#6E6C66] dark:text-[#9D9A93] mt-1 font-tabular">
                      {v.targetKinds[selectedSnapshot.targetKind]} ·{' '}
                      {selectedSnapshot.targetTitle} ·{' '}
                      {new Date(selectedSnapshot.createdAt).toLocaleString(
                        getIntlLocale(language)
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {selectedSnapshot.targetKind !== 'custom_text' && (
                      <button
                        type="button"
                        onClick={() => handleStartCompare(selectedSnapshot, true)}
                        className="px-3 py-1.5 text-xs font-medium rounded-lg bg-[#EFECE5] dark:bg-[#2A2C29] text-[#1E1F1C] dark:text-[#ECEAE4] hover:bg-[#E5E0D5] cursor-pointer"
                      >
                        {v.compareWithLiveBtn}
                      </button>
                    )}
                    {selectedSnapshot.targetKind !== 'custom_text' && (
                      <button
                        type="button"
                        onClick={() => setPendingRestore(selectedSnapshot)}
                        className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-[#2F5E4E] hover:bg-[#264D40] text-white cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>{v.restoreBtn}</span>
                      </button>
                    )}
                  </div>
                </div>

                {selectedSnapshot.changeDescription && (
                  <p className="text-xs text-[#4F4D47] dark:text-[#C2BEB5] rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/8 dark:border-white/8 p-3">
                    {selectedSnapshot.changeDescription}
                  </p>
                )}

                <div className="pt-2">
                  <div className="text-[11px] font-medium text-[#6E6C66] dark:text-[#9D9A93] mb-1.5">
                    {v.singleInspectHeading}
                  </div>
                  <pre className="whitespace-pre-wrap break-words font-mono text-xs leading-relaxed text-[#1E1F1C] dark:text-[#ECEAE4] rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/8 dark:border-white/10 p-4 max-h-[55vh] overflow-y-auto">
                    {selectedSnapshot.plainTextSnapshot}
                  </pre>
                </div>
              </div>
            </div>
          ) : (
            <div className="h-full flex items-center justify-center text-xs text-[#6E6C66] dark:text-[#9D9A93]">
              {v.emptyDesc}
            </div>
          )}
        </section>
      </div>

      {/* Restore Confirmation Modal */}
      {pendingRestore && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/12 p-5 space-y-4 shadow-xl">
            <div className="flex items-start gap-2.5">
              <RotateCcw className="w-5 h-5 text-[#2F5E4E] dark:text-[#78C4A8] shrink-0 mt-0.5" />
              <div>
                <h3 className="text-sm font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
                  {v.confirmRestoreTitle}
                </h3>
                <p className="text-xs text-[#4F4D47] dark:text-[#C2BEB5] mt-1">
                  {v.confirmRestoreDesc(
                    pendingRestore.title,
                    pendingRestore.targetTitle
                  )}
                </p>
              </div>
            </div>
            <div className="rounded-lg bg-[#EBF2EF] dark:bg-[#22352E] border border-[#2F5E4E]/25 p-3 text-xs text-[#2F5E4E] dark:text-[#88C7B0] leading-relaxed">
              {v.confirmRestoreSafetyNote}
            </div>
            <div className="flex justify-end gap-2 text-xs">
              <button
                type="button"
                onClick={() => setPendingRestore(null)}
                className="px-3 py-1.5 rounded-md bg-[#EFECE5] dark:bg-[#2A2C29] text-[#1E1F1C] dark:text-[#ECEAE4] cursor-pointer"
              >
                {v.cancelBtn}
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = pendingRestore;
                  setPendingRestore(null);
                  void onRestoreSnapshot(target).then(() =>
                    showToast(v.noticeRestored(target.title))
                  );
                }}
                className="px-3.5 py-1.5 rounded-md bg-[#2F5E4E] hover:bg-[#264D40] text-white font-medium cursor-pointer"
              >
                {v.confirmRestoreBtn}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {pendingDelete && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/12 p-5 space-y-4 shadow-xl">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-5 h-5 text-red-700 dark:text-red-400 shrink-0 mt-0.5" />
              <div>
                <h3 className="text-sm font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
                  {v.confirmDeleteTitle}
                </h3>
                <p className="text-xs text-[#4F4D47] dark:text-[#C2BEB5] mt-1">
                  {v.confirmDeleteDesc(pendingDelete.title)}
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2 text-xs">
              <button
                type="button"
                onClick={() => setPendingDelete(null)}
                className="px-3 py-1.5 rounded-md bg-[#EFECE5] dark:bg-[#2A2C29] text-[#1E1F1C] dark:text-[#ECEAE4] cursor-pointer"
              >
                {v.cancelBtn}
              </button>
              <button
                type="button"
                onClick={() => {
                  const delId = pendingDelete.id;
                  setPendingDelete(null);
                  if (selectedSnapshotId === delId) setSelectedSnapshotId(null);
                  if (compareBaseId === delId) setCompareBaseId('');
                  if (compareTargetId === delId) setCompareTargetId('');
                  void onDeleteSnapshot(delId).then(() =>
                    showToast(v.noticeDeleted)
                  );
                }}
                className="px-3.5 py-1.5 rounded-md bg-red-700 hover:bg-red-800 text-white font-medium cursor-pointer"
              >
                {v.confirmDeleteBtn}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
