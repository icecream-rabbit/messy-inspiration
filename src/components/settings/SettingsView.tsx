import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Cpu,
  Database,
  Feather,
  Globe,
  KeyRound,
  Monitor,
  Moon,
  Palette,
  Plus,
  Shield,
  ShieldCheck,
  Sliders,
  Sparkles,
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
  CreativeJournalEntry,
  CreativePreviewData,
  CreativeVersionSnapshot,
  LegalNoticeDocId,
  LegalNoticeState,
  MessageAnnotation,
  MessySpaceDoc,
  PersonalTemplateDoc,
  SettingsSection,
  SourceReferenceRecord,
  StorageHealthInfo,
  WorkspaceMode,
} from '../../types/models';
import {
  createEmptyConnectionProfile,
  getAiProviderCategoryLabels,
  normalizeAiFeatureRouting,
  testAiConnectionEndpoint,
} from '../../services/aiConnectionManager';
import { isLocalEndpointUrl } from '../../services/aiBuddyService';
import { getLegalNoticeBundle } from '../../services/legalNotices';
import { SyncCycleResult } from '../../services/syncEngine';
import { formatFullDateTime } from '../../utils/formatters';
import { LegalNoticesPanel } from '../notices/LegalNoticesPanel';
import { DataManagementSection } from './DataManagementSection';
import { PrivacyPermissionsSection } from './PrivacyPermissionsSection';

interface SettingsViewProps {
  workspaceMode: WorkspaceMode;
  onChangeWorkspaceMode: (mode: WorkspaceMode) => void;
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
  messySpaces: MessySpaceDoc[];
  canvasItems: CanvasItem[];
  creativeCanvases: CreativeCanvasDoc[];
  creativePreviews: CreativePreviewData[];
  messageAnnotations?: MessageAnnotation[];
  onUpdateCanvasItem?: (item: CanvasItem) => void;
  onUpdateCreativeCanvas?: (canvas: CreativeCanvasDoc) => void;
  onSaveAnnotation?: (ann: MessageAnnotation) => void;
  onDeleteAnnotation?: (id: string) => void;
  aiSummariesCount?: number;
  personalTemplates: PersonalTemplateDoc[];
  chatThreads: ChatThread[];
  creativeVersions: CreativeVersionSnapshot[];
  sourceReferences: SourceReferenceRecord[];
  journalEntries: CreativeJournalEntry[];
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
  defaultNoticeDoc?: LegalNoticeDocId;
  sectionJumpNonce?: number;
  legalNoticeState: LegalNoticeState | null;
  onUpdateLegalNoticeState: (patch: Partial<LegalNoticeState>) => Promise<void> | void;
  onOpenWelcomeModal: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  workspaceMode,
  onChangeWorkspaceMode,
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
  messySpaces,
  canvasItems,
  creativeCanvases,
  creativePreviews,
  messageAnnotations = [],
  onUpdateCanvasItem,
  onUpdateCreativeCanvas,
  onSaveAnnotation,
  onDeleteAnnotation,
  aiSummariesCount = 0,
  personalTemplates,
  chatThreads,
  creativeVersions,
  sourceReferences,
  journalEntries,
  storageHealth,
  syncResult,
  onRequestPersistentStorage,
  onTriggerSyncNow,
  onResolveSyncConflict,
  onDataChanged,
  onResetDemoData,
  defaultSection = 'appearance',
  defaultNoticeDoc = 'privacy',
  sectionJumpNonce = 0,
  legalNoticeState,
  onUpdateLegalNoticeState,
  onOpenWelcomeModal,
}) => {
  const { language, setLanguage, t } = useI18n();
  const [activeSection, setActiveSection] = useState<SettingsSection>(defaultSection);
  const [modeNotice, setModeNotice] = useState<string | null>(null);
  const noticeBundle = getLegalNoticeBundle(language);

  useEffect(() => {
    if (
      workspaceMode === 'anti_ai' &&
      (defaultSection === 'connections' || defaultSection === 'privacy')
    ) {
      setActiveSection('appearance');
    } else {
      setActiveSection(defaultSection);
    }
  }, [defaultSection, sectionJumpNonce, workspaceMode]);

  useEffect(() => {
    if (
      workspaceMode === 'anti_ai' &&
      (activeSection === 'connections' || activeSection === 'privacy')
    ) {
      setActiveSection('experience');
    }
  }, [workspaceMode, activeSection]);

  // New connection form state
  const [showAddForm, setShowAddForm] = useState(false);
  const [newName, setNewName] = useState('');
  const [newCategory, setNewCategory] =
    useState<AiProviderCategory>('local_model');
  const [newEndpoint, setNewEndpoint] = useState('');
  const [newModel, setNewModel] = useState('');
  const [newApiKey, setNewApiKey] = useState('');
  const [newNotes, setNewNotes] = useState('');
  const [newExternalConsentAck, setNewExternalConsentAck] = useState(
    Boolean(legalNoticeState?.externalAiConsentAt)
  );
  const [newExternalConsentError, setNewExternalConsentError] = useState(false);
  const [profileExternalConsentErrorId, setProfileExternalConsentErrorId] =
    useState<string | null>(null);

  useEffect(() => {
    if (legalNoticeState?.externalAiConsentAt) {
      setNewExternalConsentAck(true);
      setNewExternalConsentError(false);
      setProfileExternalConsentErrorId(null);
    }
  }, [legalNoticeState?.externalAiConsentAt]);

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
  }> =
    workspaceMode === 'ai'
      ? [
          { id: 'appearance', label: t.settings.tabs.appearance, icon: Palette },
          { id: 'experience', label: t.settings.tabs.experience, icon: Sliders },
          { id: 'connections', label: t.settings.tabs.connections, icon: Cpu },
          { id: 'privacy', label: t.settings.tabs.privacy, icon: Shield },
          { id: 'data', label: t.settings.tabs.data, icon: Database },
          { id: 'notices', label: t.settings.tabs.notices, icon: ShieldCheck },
        ]
      : [
          { id: 'appearance', label: t.settings.tabs.appearance, icon: Palette },
          { id: 'experience', label: t.settings.tabs.experience, icon: Sliders },
          { id: 'data', label: t.settings.tabs.data, icon: Database },
          { id: 'notices', label: t.settings.tabs.notices, icon: ShieldCheck },
        ];

  const newEndpointIsExternal =
    Boolean(newEndpoint.trim()) && !isLocalEndpointUrl(newEndpoint);

  const handleAddProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (
      newEndpointIsExternal &&
      !legalNoticeState?.externalAiConsentAt &&
      !newExternalConsentAck
    ) {
      setNewExternalConsentError(true);
      return;
    }
    setNewExternalConsentError(false);
    if (newEndpointIsExternal && !legalNoticeState?.externalAiConsentAt) {
      await onUpdateLegalNoticeState({ externalAiConsentAt: Date.now() });
    }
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
    const isExternal =
      Boolean(profile.endpointUrl.trim()) &&
      !isLocalEndpointUrl(profile.endpointUrl);
    if (isExternal && !legalNoticeState?.externalAiConsentAt) {
      setProfileExternalConsentErrorId(profile.id);
      return;
    }
    setProfileExternalConsentErrorId(null);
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
    const isExternal =
      Boolean(profile.endpointUrl.trim()) &&
      !isLocalEndpointUrl(profile.endpointUrl);
    if (isExternal && !legalNoticeState?.externalAiConsentAt) {
      setProfileExternalConsentErrorId(profile.id);
      return;
    }
    setProfileExternalConsentErrorId(null);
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
      <header className="px-3 sm:px-6 py-2 md:py-4 bg-[#FAF9F5] dark:bg-[#1C1D1B] border-b border-[#1E1F1C]/10 dark:border-white/10 shrink-0">
        <h2 className="hidden md:block text-lg font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
          {t.settings.title}
        </h2>
        <p className="hidden md:block text-xs text-[#6E6C66] dark:text-[#9D9A93] mt-0.5">
          {workspaceMode === 'anti_ai' ? t.settings.subtitleAntiAi : t.settings.subtitle}
        </p>

        <nav
          aria-label={t.settings.navAria}
          className="flex flex-nowrap sm:flex-wrap items-center gap-1.5 mt-0 md:mt-3 overflow-x-auto sm:overflow-visible [scrollbar-width:none] [&::-webkit-scrollbar]:hidden -mx-3 px-3 sm:mx-0 sm:px-0 pb-0.5 sm:pb-0"
        >
          {sectionTabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeSection === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveSection(tab.id)}
                className={`flex items-center gap-1.5 whitespace-nowrap shrink-0 px-2.5 sm:px-3 py-1.5 min-h-[38px] sm:min-h-0 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#2F5E4E] text-white'
                    : 'bg-[#EFECE5] dark:bg-[#232421] text-[#4F4D47] dark:text-[#C2BEB5] hover:text-[#1E1F1C] dark:hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </nav>
      </header>

      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-3.5 sm:px-6 pt-3.5 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:py-6">
        <div className="max-w-3xl mx-auto space-y-3.5 sm:space-y-6">
          {/* Appearance & Language */}
          {activeSection === 'appearance' && (
            <>
              {/* Language Selector */}
              <section className="rounded-xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/10 p-3.5 sm:p-6 space-y-3 sm:space-y-4">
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

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {(
                    [
                      {
                        lang: 'zh-TW' as AppLanguage,
                        label: t.settings.language.zhTwLabel,
                        desc: t.settings.language.zhTwDesc,
                      },
                      {
                        lang: 'zh-CN' as AppLanguage,
                        label: t.settings.language.zhCnLabel,
                        desc: t.settings.language.zhCnDesc,
                      },
                      {
                        lang: 'en' as AppLanguage,
                        label: t.settings.language.enLabel,
                        desc: t.settings.language.enDesc,
                      },
                      {
                        lang: 'ja' as AppLanguage,
                        label: t.settings.language.jaLabel,
                        desc: t.settings.language.jaDesc,
                      },
                      {
                        lang: 'ko' as AppLanguage,
                        label: t.settings.language.koLabel,
                        desc: t.settings.language.koDesc,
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
                        className={`text-left rounded-xl p-3 sm:p-4 border transition-colors cursor-pointer ${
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
              <section className="rounded-xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/10 p-3.5 sm:p-6 space-y-3 sm:space-y-4">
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
                        className={`text-left rounded-xl p-3 sm:p-4 border transition-colors cursor-pointer ${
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

          {/* Workspace Experience (AI Mode vs Anti-AI Mode) */}
          {activeSection === 'experience' && (
            <section className="rounded-xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/10 p-3.5 sm:p-6 space-y-3.5 sm:space-y-5">
              <div>
                <h3 className="text-base font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
                  {t.settings.experience.title}
                </h3>
                <p className="text-xs text-[#6E6C66] dark:text-[#9D9A93] mt-1 leading-relaxed">
                  {t.settings.experience.desc}
                </p>
              </div>

              {modeNotice && (
                <div className="rounded-lg bg-[#EBF2EF] dark:bg-[#22352E] border border-[#2F5E4E]/25 px-3.5 py-2.5 text-xs text-[#2F5E4E] dark:text-[#88C7B0] flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{modeNotice}</span>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {(
                  [
                    {
                      mode: 'ai' as WorkspaceMode,
                      title: t.settings.experience.aiTitle,
                      desc: t.settings.experience.aiDesc,
                      features: t.settings.experience.aiFeaturesList,
                      icon: Sparkles,
                    },
                    {
                      mode: 'anti_ai' as WorkspaceMode,
                      title: t.settings.experience.antiAiTitle,
                      desc: t.settings.experience.antiAiDesc,
                      features: t.settings.experience.antiAiFeaturesList,
                      icon: Feather,
                    },
                  ]
                ).map((card) => {
                  const Icon = card.icon;
                  const active = workspaceMode === card.mode;
                  return (
                    <div
                      key={card.mode}
                      className={`rounded-xl p-4 sm:p-5 border flex flex-col justify-between gap-4 transition-colors ${
                        active
                          ? 'bg-[#EBF2EF]/75 dark:bg-[#22352E]/80 border-[#2F5E4E] ring-1 ring-[#2F5E4E]'
                          : 'bg-[#FAF9F5] dark:bg-[#171816] border-[#1E1F1C]/10 dark:border-white/12'
                      }`}
                    >
                      <div className="space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <Icon
                              className={`w-4 h-4 shrink-0 ${
                                active
                                  ? 'text-[#2F5E4E] dark:text-[#78C4A8]'
                                  : 'text-[#6E6C66] dark:text-[#9D9A93]'
                              }`}
                            />
                            <h4 className="text-sm font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
                              {card.title}
                            </h4>
                          </div>
                          {active && (
                            <span className="px-2 py-0.5 rounded text-[11px] font-medium bg-[#2F5E4E] text-white shrink-0">
                              {t.settings.experience.currentBadge}
                            </span>
                          )}
                        </div>

                        <p className="text-xs text-[#2D2E2A] dark:text-[#D1CEC6] leading-relaxed">
                          {card.desc}
                        </p>
                        <p className="text-[11.5px] text-[#6E6C66] dark:text-[#9D9A93] leading-relaxed">
                          {card.features}
                        </p>
                      </div>

                      <div>
                        <button
                          type="button"
                          disabled={active}
                          onClick={() => {
                            onChangeWorkspaceMode(card.mode);
                            setModeNotice(t.settings.experience.switchedNotice(card.title));
                          }}
                          className={`w-full px-3.5 py-2 rounded-lg text-xs font-medium transition-colors ${
                            active
                              ? 'bg-white/70 dark:bg-[#1C1D1B] text-[#2F5E4E] dark:text-[#78C4A8] border border-[#2F5E4E]/30 cursor-default'
                              : 'bg-[#2F5E4E] hover:bg-[#264D40] text-white cursor-pointer'
                          }`}
                        >
                          {active
                            ? t.settings.experience.alreadyActiveBtn
                            : t.settings.experience.switchToThisModeBtn}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/8 dark:border-white/10 p-3.5 text-xs text-[#5D5B55] dark:text-[#A8A49B] leading-relaxed">
                {t.settings.experience.dataPreservationNote}
              </div>
            </section>
          )}

          {/* AI Connections (AI Mode Only) */}
          {activeSection === 'connections' && workspaceMode === 'ai' && (
            <section className="rounded-xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/10 p-3.5 sm:p-6 space-y-4 sm:space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2.5 sm:gap-3">
                <div className="min-w-0">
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
                  className="flex items-center gap-1.5 self-start px-3 py-1.5 text-xs font-medium rounded-md bg-[#2F5E4E] text-white hover:bg-[#264D40] cursor-pointer shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{t.settings.connections.addBtn}</span>
                </button>
              </div>

              {showAddForm && (
                <form
                  onSubmit={(e) => void handleAddProfile(e)}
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
                  {newEndpointIsExternal && (
                    <div className="rounded-lg bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/12 p-3 space-y-2 text-xs">
                      <div className="font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
                        {noticeBundle.consent.externalAiTitle}
                      </div>
                      <p className="text-[11.5px] text-[#5D5B55] dark:text-[#A8A49B] leading-relaxed">
                        {noticeBundle.consent.externalAiDesc}
                      </p>
                      {legalNoticeState?.externalAiConsentAt ? (
                        <div className="text-[11px] font-medium text-[#2F5E4E] dark:text-[#78C4A8] flex items-center gap-1.5">
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            {noticeBundle.consent.consentRecordedLabel(
                              formatFullDateTime(legalNoticeState.externalAiConsentAt, language)
                            )}
                          </span>
                        </div>
                      ) : (
                        <label className="flex items-start gap-2 cursor-pointer text-[#1E1F1C] dark:text-[#ECEAE4]">
                          <input
                            type="checkbox"
                            checked={newExternalConsentAck}
                            onChange={(e) => {
                              setNewExternalConsentAck(e.target.checked);
                              if (e.target.checked) setNewExternalConsentError(false);
                            }}
                            className="mt-0.5 accent-[#2F5E4E]"
                          />
                          <span className="text-[11.5px] leading-relaxed">
                            {noticeBundle.consent.externalAiCheckbox}
                          </span>
                        </label>
                      )}
                      {newExternalConsentError && (
                        <div className="text-[11px] text-amber-800 dark:text-amber-300">
                          {noticeBundle.consent.externalAiRequiredHint}
                        </div>
                      )}
                    </div>
                  )}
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

                    {profile.endpointUrl.trim() &&
                      !isLocalEndpointUrl(profile.endpointUrl) && (
                        <div className="rounded-lg bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/12 p-3 space-y-1.5 text-xs">
                          <div className="font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
                            {noticeBundle.consent.externalAiTitle}
                          </div>
                          <p className="text-[11px] text-[#5D5B55] dark:text-[#A8A49B] leading-relaxed">
                            {noticeBundle.consent.externalAiDesc}
                          </p>
                          {legalNoticeState?.externalAiConsentAt ? (
                            <div className="text-[11px] font-medium text-[#2F5E4E] dark:text-[#78C4A8] flex items-center gap-1.5">
                              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                              <span>
                                {noticeBundle.consent.consentRecordedLabel(
                                  formatFullDateTime(
                                    legalNoticeState.externalAiConsentAt,
                                    language
                                  )
                                )}
                              </span>
                            </div>
                          ) : (
                            <label className="flex items-start gap-2 cursor-pointer text-[#1E1F1C] dark:text-[#ECEAE4]">
                              <input
                                type="checkbox"
                                checked={false}
                                onChange={(e) => {
                                  if (e.target.checked) {
                                    void onUpdateLegalNoticeState({
                                      externalAiConsentAt: Date.now(),
                                    });
                                  }
                                }}
                                className="mt-0.5 accent-[#2F5E4E]"
                              />
                              <span className="text-[11.5px] leading-relaxed">
                                {noticeBundle.consent.externalAiCheckbox}
                              </span>
                            </label>
                          )}
                          {profileExternalConsentErrorId === profile.id &&
                            !legalNoticeState?.externalAiConsentAt && (
                              <div className="text-[11px] text-amber-800 dark:text-amber-300">
                                {noticeBundle.consent.externalAiRequiredHint}
                              </div>
                            )}
                        </div>
                      )}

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

          {/* Privacy & Permissions (AI Mode Only) */}
          {activeSection === 'privacy' && workspaceMode === 'ai' && (
            <PrivacyPermissionsSection
              archiveRecords={archiveRecords}
              aiConnections={aiConnections}
              onUpdateArchiveRecord={onUpdateArchiveRecord}
              onBulkUpdateArchiveRecords={onBulkUpdateArchiveRecords}
              canvasItems={canvasItems}
              creativeCanvases={creativeCanvases}
              chatThreads={chatThreads}
              messageAnnotations={messageAnnotations}
              onUpdateCanvasItem={onUpdateCanvasItem}
              onUpdateCreativeCanvas={onUpdateCreativeCanvas}
              onSaveAnnotation={onSaveAnnotation}
              onDeleteAnnotation={onDeleteAnnotation}
            />
          )}

          {/* Data Management */}
          {activeSection === 'data' && (
            <DataManagementSection
              workspaceMode={workspaceMode}
              messySpaces={messySpaces}
              canvasItems={canvasItems}
              creativeCanvases={creativeCanvases}
              creativePreviews={creativePreviews}
              aiSummariesCount={aiSummariesCount}
              personalTemplates={personalTemplates}
              chatThreads={chatThreads}
              archiveRecords={archiveRecords}
              creativeVersions={creativeVersions}
              sourceReferences={sourceReferences}
              journalEntries={journalEntries}
              storageHealth={storageHealth}
              syncResult={syncResult}
              onRequestPersistentStorage={onRequestPersistentStorage}
              onTriggerSyncNow={onTriggerSyncNow}
              onResolveSyncConflict={onResolveSyncConflict}
              onDataChanged={onDataChanged}
              onResetDemoData={onResetDemoData}
              legalNoticeState={legalNoticeState}
              onUpdateLegalNoticeState={onUpdateLegalNoticeState}
            />
          )}

          {/* Privacy, Terms & Data Notices */}
          {activeSection === 'notices' && (
            <LegalNoticesPanel
              initialDoc={defaultNoticeDoc}
              docJumpNonce={sectionJumpNonce}
              onOpenWelcomeModal={onOpenWelcomeModal}
            />
          )}
        </div>
      </div>
    </div>
  );
};
