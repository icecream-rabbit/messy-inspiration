import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Cpu,
  Database,
  Globe,
  KeyRound,
  Monitor,
  Moon,
  Palette,
  Plus,
  Shield,
  Sun,
  Trash2,
  Wifi,
  XCircle,
} from 'lucide-react';
import { useI18n } from '../../i18n/I18nContext';
import {
  AiConnectionProfile,
  AiFeatureRouting,
  AiProviderCategory,
  AppLanguage,
  AppearanceMode,
  ArchiveRecord,
  CanvasItem,
  ChatThread,
  CreativeCanvasDoc,
  SettingsSection,
  StorageHealthInfo,
} from '../../types/models';
import {
  createEmptyConnectionProfile,
  getAiProviderCategoryLabels,
  normalizeAiFeatureRouting,
  testAiConnectionEndpoint,
} from '../../services/aiConnectionManager';
import { SyncCycleResult } from '../../services/syncEngine';
import { DataManagementSection } from './DataManagementSection';
import { PrivacyPermissionsSection } from './PrivacyPermissionsSection';

interface SettingsViewProps {
  appearance: AppearanceMode;
  onChangeAppearance: (mode: AppearanceMode) => void;
  aiConnections: AiConnectionProfile[];
  aiFeatureRouting: AiFeatureRouting[];
  onSaveConnection: (profile: AiConnectionProfile) => void;
  onDeleteConnection: (id: string) => void;
  onUpdateFeatureRouting: (routing: AiFeatureRouting[]) => void;
  archiveRecords: ArchiveRecord[];
  onUpdateArchiveRecord: (record: ArchiveRecord) => void;
  onBulkUpdateArchiveRecords: (records: ArchiveRecord[]) => void;
  canvasItems: CanvasItem[];
  creativeCanvases: CreativeCanvasDoc[];
  chatThreads: ChatThread[];
  storageHealth: StorageHealthInfo;
  syncResult: SyncCycleResult;
  onRequestPersistentStorage: () => Promise<void>;
  onTriggerSyncNow: () => Promise<void>;
  onResolveSyncConflict: (
    conflictId: string,
    resolution: 'keep_local' | 'keep_remote' | 'keep_both'
  ) => Promise<void>;
  onDataChanged: () => Promise<void>;
  onResetDemoData: () => Promise<void>;
  defaultSection?: SettingsSection;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  appearance,
  onChangeAppearance,
  aiConnections,
  aiFeatureRouting,
  onSaveConnection,
  onDeleteConnection,
  onUpdateFeatureRouting,
  archiveRecords,
  onUpdateArchiveRecord,
  onBulkUpdateArchiveRecords,
  canvasItems,
  creativeCanvases,
  chatThreads,
  storageHealth,
  syncResult,
  onRequestPersistentStorage,
  onTriggerSyncNow,
  onResolveSyncConflict,
  onDataChanged,
  onResetDemoData,
  defaultSection = 'appearance',
}) => {
  const { language, setLanguage, t } = useI18n();
  const [activeSection, setActiveSection] = useState<SettingsSection>(defaultSection);

  useEffect(() => {
    setActiveSection(defaultSection);
  }, [defaultSection]);

  // New connection form state
  const [showAddForm, setShowAddForm] = useState(false);
  const [newName, setNewName] = useState('');
  const [newCategory, setNewCategory] =
    useState<AiProviderCategory>('local_model');
  const [newEndpoint, setNewEndpoint] = useState('');
  const [newModel, setNewModel] = useState('');
  const [newApiKey, setNewApiKey] = useState('');
  const [newNotes, setNewNotes] = useState('');

  // Temporary masked API key edit inputs (never pre-populated with stored secret!)
  const [pendingKeyEdits, setPendingKeyEdits] = useState<Record<string, string>>({});
  const [testingId, setTestingId] = useState<string | null>(null);

  const categoryLabels = useMemo(
    () => getAiProviderCategoryLabels(language),
    [language]
  );

  const localizedRouting = useMemo(
    () => normalizeAiFeatureRouting(aiFeatureRouting, language),
    [aiFeatureRouting, language]
  );

  const sectionTabs: Array<{
    id: SettingsSection;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'appearance', label: t.settings.tabs.appearance, icon: Palette },
    { id: 'connections', label: t.settings.tabs.connections, icon: Cpu },
    { id: 'privacy', label: t.settings.tabs.privacy, icon: Shield },
    { id: 'data', label: t.settings.tabs.data, icon: Database },
  ];

  const handleAddProfile = (e: React.FormEvent) => {
    e.preventDefault();
    const profile = createEmptyConnectionProfile(
      {
        displayName: newName,
        category: newCategory,
        endpointUrl: newEndpoint,
        modelIdentifier: newModel,
        apiKeySecret: newApiKey,
        notes: newNotes,
      },
      language
    );
    onSaveConnection(profile);
    setNewName('');
    setNewEndpoint('');
    setNewModel('');
    setNewApiKey('');
    setNewNotes('');
    setShowAddForm(false);
  };

  const handleSaveApiKeyForProfile = (profile: AiConnectionProfile) => {
    const raw = (pendingKeyEdits[profile.id] ?? '').trim();
    if (!raw) return;
    onSaveConnection({
      ...profile,
      apiKeySecret: raw,
      hasApiKeyConfigured: true,
      keyHintLabel: t.services.connectionKeyStoredHint,
      status: profile.endpointUrl.trim() ? 'configured' : profile.status,
    });
    setPendingKeyEdits((prev) => ({ ...prev, [profile.id]: '' }));
  };

  const handleClearApiKeyForProfile = (profile: AiConnectionProfile) => {
    onSaveConnection({
      ...profile,
      apiKeySecret: undefined,
      hasApiKeyConfigured: false,
      keyHintLabel: t.services.connectionKeyUnsetHint,
    });
  };

  const handleTestConnection = async (profile: AiConnectionProfile) => {
    setTestingId(profile.id);
    const result = await testAiConnectionEndpoint(profile, language);
    onSaveConnection({
      ...profile,
      lastTestedAt: Date.now(),
      lastTestSuccess: result.success,
      lastTestMessage: result.message,
      status: result.success ? 'configured' : profile.status,
    });
    setTestingId(null);
  };

  const handleRouteChange = (slot: AiFeatureRouting['slot'], profileId: string) => {
    const updated = aiFeatureRouting.map((r) =>
      r.slot === slot ? { ...r, assignedProfileId: profileId || null } : r
    );
    onUpdateFeatureRouting(updated);
  };

  return (
    <div className="flex flex-col h-full min-w-0 bg-[#F6F5F0] dark:bg-[#161715]">
      <header className="px-4 sm:px-6 py-4 bg-[#FAF9F5] dark:bg-[#1C1D1B] border-b border-[#1E1F1C]/10 dark:border-white/10 shrink-0">
        <h2 className="text-lg font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
          {t.settings.title}
        </h2>
        <p className="text-xs text-[#6E6C66] dark:text-[#9D9A93] mt-0.5">
          {t.settings.subtitle}
        </p>

        <nav
          aria-label={t.settings.navAria}
          className="flex flex-wrap items-center gap-1.5 mt-3"
        >
          {sectionTabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeSection === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveSection(tab.id)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#2F5E4E] text-white'
                    : 'bg-[#EFECE5] dark:bg-[#232421] text-[#4F4D47] dark:text-[#C2BEB5] hover:text-[#1E1F1C] dark:hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </nav>
      </header>

      <div className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-6 py-5 sm:py-6">
        <div className="max-w-3xl mx-auto space-y-6">
          {/* Appearance & Language */}
          {activeSection === 'appearance' && (
            <>
              {/* Language Selector */}
              <section className="rounded-xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/10 p-5 sm:p-6 space-y-4">
                <div className="flex items-start gap-2.5">
                  <Globe className="w-4 h-4 text-[#2F5E4E] dark:text-[#78C4A8] mt-0.5 shrink-0" />
                  <div>
                    <h3 className="text-base font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
                      {t.settings.language.title}
                    </h3>
                    <p className="text-xs text-[#6E6C66] dark:text-[#9D9A93] mt-1">
                      {t.settings.language.desc}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {(
                    [
                      {
                        lang: 'zh-TW' as AppLanguage,
                        label: t.settings.language.zhTwLabel,
                        desc: t.settings.language.zhTwDesc,
                      },
                      {
                        lang: 'en' as AppLanguage,
                        label: t.settings.language.enLabel,
                        desc: t.settings.language.enDesc,
                      },
                    ]
                  ).map((opt) => {
                    const selected = language === opt.lang;
                    return (
                      <button
                        key={opt.lang}
                        type="button"
                        onClick={() => setLanguage(opt.lang)}
                        aria-pressed={selected}
                        className={`text-left rounded-xl p-4 border transition-colors cursor-pointer ${
                          selected
                            ? 'bg-[#EBF2EF] dark:bg-[#22352E] border-[#2F5E4E] ring-1 ring-[#2F5E4E]'
                            : 'bg-[#FAF9F5] dark:bg-[#171816] border-[#1E1F1C]/10 dark:border-white/12 hover:border-[#1E1F1C]/25'
                        }`}
                      >
                        <div className="text-sm font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
                          {opt.label}
                        </div>
                        <div className="text-xs text-[#6E6C66] dark:text-[#9D9A93] mt-1">
                          {opt.desc}
                        </div>
                      </button>
                    );
                  })}
                </div>

                <p className="text-[11px] text-[#6E6C66] dark:text-[#9D9A93]">
                  {t.settings.language.note}
                </p>
              </section>

              {/* Appearance Selector */}
              <section className="rounded-xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/10 p-5 sm:p-6 space-y-4">
                <div>
                  <h3 className="text-base font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
                    {t.settings.appearance.title}
                  </h3>
                  <p className="text-xs text-[#6E6C66] dark:text-[#9D9A93] mt-1">
                    {t.settings.appearance.desc}
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {(
                    [
                      {
                        mode: 'light' as AppearanceMode,
                        label: t.settings.appearance.lightLabel,
                        desc: t.settings.appearance.lightDesc,
                        icon: Sun,
                      },
                      {
                        mode: 'dark' as AppearanceMode,
                        label: t.settings.appearance.darkLabel,
                        desc: t.settings.appearance.darkDesc,
                        icon: Moon,
                      },
                      {
                        mode: 'system' as AppearanceMode,
                        label: t.settings.appearance.systemLabel,
                        desc: t.settings.appearance.systemDesc,
                        icon: Monitor,
                      },
                    ]
                  ).map((opt) => {
                    const Icon = opt.icon;
                    const selected = appearance === opt.mode;
                    return (
                      <button
                        key={opt.mode}
                        type="button"
                        onClick={() => onChangeAppearance(opt.mode)}
                        className={`text-left rounded-xl p-4 border transition-colors cursor-pointer ${
                          selected
                            ? 'bg-[#EBF2EF] dark:bg-[#22352E] border-[#2F5E4E] ring-1 ring-[#2F5E4E]'
                            : 'bg-[#FAF9F5] dark:bg-[#171816] border-[#1E1F1C]/10 dark:border-white/12 hover:border-[#1E1F1C]/25'
                        }`}
                      >
                        <Icon
                          className={`w-5 h-5 mb-2 ${
                            selected
                              ? 'text-[#2F5E4E] dark:text-[#78C4A8]'
                              : 'text-[#6E6C66] dark:text-[#9D9A93]'
                          }`}
                        />
                        <div className="text-sm font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
                          {opt.label}
                        </div>
                        <div className="text-xs text-[#6E6C66] dark:text-[#9D9A93] mt-1">
                          {opt.desc}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>
            </>
          )}

          {/* AI Connections */}
          {activeSection === 'connections' && (
            <section className="rounded-xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/10 p-5 sm:p-6 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <h3 className="text-base font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
                    {t.settings.connections.title}
                  </h3>
                  <p className="text-xs text-[#5D5B55] dark:text-[#A8A49B] leading-relaxed mt-1">
                    {t.settings.connections.desc}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowAddForm((prev) => !prev)}
                  className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-[#2F5E4E] text-white hover:bg-[#264D40] cursor-pointer shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{t.settings.connections.addBtn}</span>
                </button>
              </div>

              {showAddForm && (
                <form
                  onSubmit={handleAddProfile}
                  className="rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/12 dark:border-white/12 p-4 space-y-3"
                >
                  <div className="text-xs font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
                    {t.settings.connections.formTitle}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] text-[#5D5B55] dark:text-[#9D9A93] mb-1">
                        {t.settings.connections.displayName}
                      </label>
                      <input
                        type="text"
                        value={newName}
                        onChange={(e) => setNewName(e.target.value)}
                        placeholder={t.settings.connections.displayNamePlaceholder}
                        required
                        className="w-full px-2.5 py-1.5 text-xs rounded bg-white dark:bg-[#232421] border border-[#1E1F1C]/15 dark:border-white/15 text-[#1E1F1C] dark:text-[#ECEAE4]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-[#5D5B55] dark:text-[#9D9A93] mb-1">
                        {t.settings.connections.categoryLabel}
                      </label>
                      <select
                        value={newCategory}
                        onChange={(e) =>
                          setNewCategory(e.target.value as AiProviderCategory)
                        }
                        className="w-full px-2.5 py-1.5 text-xs rounded bg-white dark:bg-[#232421] border border-[#1E1F1C]/15 dark:border-white/15 text-[#1E1F1C] dark:text-[#ECEAE4]"
                      >
                        <option value="local_model">{categoryLabels.local_model}</option>
                        <option value="open_source">{categoryLabels.open_source}</option>
                        <option value="commercial_api">{categoryLabels.commercial_api}</option>
                        <option value="custom_compatible">
                          {categoryLabels.custom_compatible}
                        </option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] text-[#5D5B55] dark:text-[#9D9A93] mb-1">
                        {t.settings.connections.endpointLabel}
                      </label>
                      <input
                        type="text"
                        value={newEndpoint}
                        onChange={(e) => setNewEndpoint(e.target.value)}
                        placeholder={t.settings.connections.endpointPlaceholder}
                        className="w-full px-2.5 py-1.5 text-xs rounded bg-white dark:bg-[#232421] border border-[#1E1F1C]/15 dark:border-white/15 text-[#1E1F1C] dark:text-[#ECEAE4]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-[#5D5B55] dark:text-[#9D9A93] mb-1">
                        {t.settings.connections.modelLabel}
                      </label>
                      <input
                        type="text"
                        value={newModel}
                        onChange={(e) => setNewModel(e.target.value)}
                        placeholder={t.settings.connections.modelPlaceholder}
                        className="w-full px-2.5 py-1.5 text-xs rounded bg-white dark:bg-[#232421] border border-[#1E1F1C]/15 dark:border-white/15 text-[#1E1F1C] dark:text-[#ECEAE4]"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-[11px] text-[#5D5B55] dark:text-[#9D9A93] mb-1">
                      {t.settings.connections.apiKeyLabel}
                    </label>
                    <input
                      type="password"
                      autoComplete="off"
                      value={newApiKey}
                      onChange={(e) => setNewApiKey(e.target.value)}
                      placeholder={t.settings.connections.apiKeyPlaceholder}
                      className="w-full px-2.5 py-1.5 text-xs rounded bg-white dark:bg-[#232421] border border-[#1E1F1C]/15 dark:border-white/15 text-[#1E1F1C] dark:text-[#ECEAE4]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-[#5D5B55] dark:text-[#9D9A93] mb-1">
                      {t.settings.connections.notesLabel}
                    </label>
                    <input
                      type="text"
                      value={newNotes}
                      onChange={(e) => setNewNotes(e.target.value)}
                      placeholder={t.settings.connections.notesPlaceholder}
                      className="w-full px-2.5 py-1.5 text-xs rounded bg-white dark:bg-[#232421] border border-[#1E1F1C]/15 dark:border-white/15 text-[#1E1F1C] dark:text-[#ECEAE4]"
                    />
                  </div>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setShowAddForm(false)}
                      className="px-3 py-1.5 text-xs rounded bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/15 cursor-pointer"
                    >
                      {t.settings.connections.cancel}
                    </button>
                    <button
                      type="submit"
                      className="px-3 py-1.5 text-xs font-medium rounded bg-[#2F5E4E] text-white hover:bg-[#264D40] cursor-pointer"
                    >
                      {t.settings.connections.saveConnection}
                    </button>
                  </div>
                </form>
              )}

              {/* Existing Profiles */}
              <div className="space-y-3">
                {aiConnections.map((profile) => (
                  <div
                    key={profile.id}
                    className="rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/10 dark:border-white/12 p-4 space-y-3"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="text-sm font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
                          {profile.displayName}
                        </div>
                        <div className="text-[11.5px] text-[#6E6C66] dark:text-[#9D9A93] mt-0.5">
                          {categoryLabels[profile.category]} ·{' '}
                          {profile.status === 'disabled'
                            ? t.settings.connections.statusDisabled
                            : profile.endpointUrl
                              ? t.settings.connections.statusConfigured
                              : t.settings.connections.statusUnset}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={testingId === profile.id}
                          onClick={() => void handleTestConnection(profile)}
                          className="flex items-center gap-1 px-2.5 py-1 text-xs rounded bg-white dark:bg-[#232421] border border-[#1E1F1C]/15 dark:border-white/15 text-[#1E1F1C] dark:text-[#ECEAE4] hover:bg-[#EFECE5] dark:hover:bg-white/10 cursor-pointer"
                        >
                          <Wifi className="w-3.5 h-3.5 text-[#2F5E4E] dark:text-[#6BAF96]" />
                          <span>
                            {testingId === profile.id
                              ? t.settings.connections.testingBtn
                              : t.settings.connections.testBtn}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteConnection(profile.id)}
                          aria-label={t.settings.connections.removeAria}
                          className="p-1.5 text-[#8A8780] hover:text-red-700 dark:hover:text-red-400 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-[11px] text-[#6E6C66] dark:text-[#9D9A93] mb-1">
                          {t.settings.connections.endpointLabel}
                        </label>
                        <input
                          type="text"
                          value={profile.endpointUrl}
                          onChange={(e) =>
                            onSaveConnection({
                              ...profile,
                              endpointUrl: e.target.value,
                              status: e.target.value.trim()
                                ? 'configured'
                                : 'prototype_unconnected',
                            })
                          }
                          placeholder={t.settings.connections.endpointPlaceholder}
                          className="w-full px-2.5 py-1.5 text-xs rounded bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-[#6E6C66] dark:text-[#9D9A93] mb-1">
                          {t.settings.connections.defaultModelLabel}
                        </label>
                        <input
                          type="text"
                          value={profile.modelIdentifier}
                          onChange={(e) =>
                            onSaveConnection({
                              ...profile,
                              modelIdentifier: e.target.value,
                            })
                          }
                          placeholder={t.settings.connections.defaultModelPlaceholder}
                          className="w-full px-2.5 py-1.5 text-xs rounded bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4]"
                        />
                      </div>
                    </div>

                    {/* Secure Masked API Key Update */}
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <KeyRound className="w-3.5 h-3.5 text-[#6E6C66] dark:text-[#9D9A93] shrink-0" />
                      <input
                        type="password"
                        autoComplete="off"
                        value={pendingKeyEdits[profile.id] ?? ''}
                        onChange={(e) =>
                          setPendingKeyEdits((prev) => ({
                            ...prev,
                            [profile.id]: e.target.value,
                          }))
                        }
                        placeholder={
                          profile.hasApiKeyConfigured
                            ? t.settings.connections.apiKeyConfiguredPlaceholder
                            : t.settings.connections.apiKeyInputPlaceholder
                        }
                        className="w-full min-w-0 sm:flex-1 sm:min-w-[180px] px-2.5 py-1.5 text-xs rounded bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4]"
                      />
                      <button
                        type="button"
                        disabled={!pendingKeyEdits[profile.id]?.trim()}
                        onClick={() => handleSaveApiKeyForProfile(profile)}
                        className="px-2.5 py-1 text-xs rounded bg-[#2F5E4E] text-white disabled:opacity-40 cursor-pointer"
                      >
                        {t.settings.connections.updateKeyBtn}
                      </button>
                      {profile.hasApiKeyConfigured && (
                        <button
                          type="button"
                          onClick={() => handleClearApiKeyForProfile(profile)}
                          className="px-2.5 py-1 text-xs rounded border border-[#1E1F1C]/15 dark:border-white/15 text-[#5D5B55] dark:text-[#A8A49B] hover:text-red-700 cursor-pointer"
                        >
                          {t.settings.connections.clearKeyBtn}
                        </button>
                      )}
                    </div>

                    {profile.lastTestMessage && (
                      <div
                        className={`flex items-start gap-1.5 text-xs px-2.5 py-1.5 rounded ${
                          profile.lastTestSuccess
                            ? 'bg-[#EBF2EF] dark:bg-[#22352E] text-[#2F5E4E] dark:text-[#88C7B0]'
                            : 'bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200'
                        }`}
                      >
                        {profile.lastTestSuccess ? (
                          <CheckCircle2 className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                        ) : (
                          <XCircle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                        )}
                        <span className="min-w-0 flex-1 wrap-anywhere">{profile.lastTestMessage}</span>
                      </div>
                    )}
                  </div>
                ))}
              </div>

              {/* Per-Feature Model Routing */}
              <div className="pt-4 border-t border-[#1E1F1C]/10 dark:border-white/10">
                <h4 className="text-sm font-semibold text-[#1E1F1C] dark:text-[#ECEAE4] mb-1">
                  {t.settings.connections.routingTitle}
                </h4>
                <p className="text-xs text-[#6E6C66] dark:text-[#9D9A93] mb-3">
                  {t.settings.connections.routingDesc}
                </p>
                <div className="space-y-2.5">
                  {localizedRouting.map((route) => (
                    <div
                      key={route.slot}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-3.5 py-2.5 rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/8 dark:border-white/10"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-[#1E1F1C] dark:text-[#ECEAE4]">
                          {route.label}
                        </div>
                        <div className="text-[11px] text-[#6E6C66] dark:text-[#9D9A93]">
                          {route.description}
                        </div>
                      </div>
                      <select
                        value={route.assignedProfileId ?? ''}
                        onChange={(e) =>
                          handleRouteChange(route.slot, e.target.value)
                        }
                        aria-label={route.label}
                        className="sm:w-56 px-2.5 py-1.5 text-xs rounded bg-white dark:bg-[#232421] border border-[#1E1F1C]/15 dark:border-white/15 text-[#1E1F1C] dark:text-[#ECEAE4]"
                      >
                        <option value="">{t.settings.connections.mockModeOption}</option>
                        {aiConnections.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.displayName}
                          </option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>
              </div>
            </section>
          )}

          {/* Privacy & Permissions (with Bulk Selection & Granular Control) */}
          {activeSection === 'privacy' && (
            <PrivacyPermissionsSection
              archiveRecords={archiveRecords}
              aiConnections={aiConnections}
              onUpdateArchiveRecord={onUpdateArchiveRecord}
              onBulkUpdateArchiveRecords={onBulkUpdateArchiveRecords}
            />
          )}

          {/* Data Management */}
          {activeSection === 'data' && (
            <DataManagementSection
              canvasItems={canvasItems}
              creativeCanvases={creativeCanvases}
              chatThreads={chatThreads}
              archiveRecords={archiveRecords}
              storageHealth={storageHealth}
              syncResult={syncResult}
              onRequestPersistentStorage={onRequestPersistentStorage}
              onTriggerSyncNow={onTriggerSyncNow}
              onResolveSyncConflict={onResolveSyncConflict}
              onDataChanged={onDataChanged}
              onResetDemoData={onResetDemoData}
            />
          )}
        </div>
      </div>
    </div>
  );
};
