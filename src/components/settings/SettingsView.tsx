import React, { useState } from 'react';
import {
  CheckCircle2,
  Cpu,
  Database,
  KeyRound,
  Monitor,
  Moon,
  Palette,
  Plus,
  Shield,
  ShieldOff,
  Sun,
  Trash2,
  Wifi,
  XCircle,
} from 'lucide-react';
import {
  AiConnectionProfile,
  AiFeatureRouting,
  AiProviderCategory,
  AppearanceMode,
  ArchiveRecord,
  CanvasItem,
  ChatThread,
  SettingsSection,
} from '../../types/models';
import {
  AI_PROVIDER_CATEGORY_LABELS,
  createEmptyConnectionProfile,
  testAiConnectionEndpoint,
} from '../../services/aiConnectionManager';
import { EXTERNAL_PLATFORM_LABELS } from '../../services/archiveImporter';
import { DataManagementSection } from './DataManagementSection';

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
  canvasItems: CanvasItem[];
  chatThreads: ChatThread[];
  onDataChanged: () => Promise<void>;
  onResetDemoData: () => Promise<void>;
  defaultSection?: SettingsSection;
}

const SECTION_TABS: Array<{
  id: SettingsSection;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'appearance', label: '外觀設定', icon: Palette },
  { id: 'connections', label: 'AI 連線設定', icon: Cpu },
  { id: 'privacy', label: '隱私與權限', icon: Shield },
  { id: 'data', label: '資料管理', icon: Database },
];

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
  canvasItems,
  chatThreads,
  onDataChanged,
  onResetDemoData,
  defaultSection = 'appearance',
}) => {
  const [activeSection, setActiveSection] = useState<SettingsSection>(defaultSection);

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

  const handleAddProfile = (e: React.FormEvent) => {
    e.preventDefault();
    const profile = createEmptyConnectionProfile({
      displayName: newName,
      category: newCategory,
      endpointUrl: newEndpoint,
      modelIdentifier: newModel,
      apiKeySecret: newApiKey,
      notes: newNotes,
    });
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
      keyHintLabel: '已安全儲存於本機（介面遮罩保護）',
      status: profile.endpointUrl.trim() ? 'configured' : profile.status,
    });
    setPendingKeyEdits((prev) => ({ ...prev, [profile.id]: '' }));
  };

  const handleClearApiKeyForProfile = (profile: AiConnectionProfile) => {
    onSaveConnection({
      ...profile,
      apiKeySecret: undefined,
      hasApiKeyConfigured: false,
      keyHintLabel: '尚未設定金鑰',
    });
  };

  const handleTestConnection = async (profile: AiConnectionProfile) => {
    setTestingId(profile.id);
    const result = await testAiConnectionEndpoint(profile);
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

  // Privacy audit helpers
  const privacyAudit = archiveRecords.map((rec) => {
    const msgs = rec.editedMessages ?? rec.rawMessages;
    const access = rec.buddyAccess ?? {
      allowWholeConversation: false,
      messagePermissions: {},
    };
    const authorisedCount = access.allowWholeConversation
      ? msgs.length
      : msgs.filter((m) => Boolean(access.messagePermissions[m.id])).length;

    return {
      record: rec,
      totalMessages: msgs.length,
      authorisedCount,
      allowWhole: access.allowWholeConversation,
    };
  });

  const handleRevokeAllForRecord = (rec: ArchiveRecord) => {
    onUpdateArchiveRecord({
      ...rec,
      buddyAccess: {
        allowWholeConversation: false,
        messagePermissions: {},
      },
      readPermissions: {},
      updatedAt: Date.now(),
    });
  };

  return (
    <div className="flex flex-col h-full min-w-0 bg-[#F6F5F0] dark:bg-[#161715]">
      <header className="px-6 py-4 bg-[#FAF9F5] dark:bg-[#1C1D1B] border-b border-[#1E1F1C]/10 dark:border-white/10 shrink-0">
        <h2 className="text-lg font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
          設定
        </h2>
        <p className="text-xs text-[#6E6C66] dark:text-[#9D9A93] mt-0.5">
          管理外觀主題、全域 AI 連線設定、隱私與存取權限，以及完整資料匯入／匯出。
        </p>

        <nav
          aria-label="設定分類"
          className="flex flex-wrap items-center gap-1.5 mt-3"
        >
          {SECTION_TABS.map((tab) => {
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

      <div className="flex-1 min-h-0 overflow-y-auto px-6 py-6">
        <div className="max-w-3xl mx-auto space-y-6">
          {/* 4.1 Appearance */}
          {activeSection === 'appearance' && (
            <section className="rounded-xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/10 p-6 space-y-4">
              <div>
                <h3 className="text-base font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
                  外觀主題（Appearance）
                </h3>
                <p className="text-xs text-[#6E6C66] dark:text-[#9D9A93] mt-1">
                  選擇最舒適的創作光線氛圍，偏好設定會自動保存於本機。
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {(
                  [
                    {
                      mode: 'light' as AppearanceMode,
                      label: '淺色模式',
                      desc: '柔和紙張色系與低刺激對比',
                      icon: Sun,
                    },
                    {
                      mode: 'dark' as AppearanceMode,
                      label: '深色模式',
                      desc: '沉穩炭灰與低眩光深色工作區',
                      icon: Moon,
                    },
                    {
                      mode: 'system' as AppearanceMode,
                      label: '跟隨系統預設',
                      desc: '自動依照作業系統設定切換',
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
          )}

          {/* 4.2 AI Connections */}
          {activeSection === 'connections' && (
            <section className="rounded-xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/10 p-6 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 className="text-base font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
                    全域 AI 連線設定（AI Connections）
                  </h3>
                  <p className="text-xs text-[#5D5B55] dark:text-[#A8A49B] leading-relaxed mt-1">
                    統一管理商業 API、本機模型、開源推理服務與自訂端點。金鑰僅於本機儲存，不會在介面或記錄檔中以明文顯示。
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowAddForm((prev) => !prev)}
                  className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-[#2F5E4E] text-white hover:bg-[#264D40] cursor-pointer shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>新增連線設定</span>
                </button>
              </div>

              {showAddForm && (
                <form
                  onSubmit={handleAddProfile}
                  className="rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/12 dark:border-white/12 p-4 space-y-3"
                >
                  <div className="text-xs font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
                    新增 AI 服務連線
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] text-[#5D5B55] dark:text-[#9D9A93] mb-1">
                        顯示名稱
                      </label>
                      <input
                        type="text"
                        value={newName}
                        onChange={(e) => setNewName(e.target.value)}
                        placeholder="例如：本機 Ollama / 自架端點"
                        required
                        className="w-full px-2.5 py-1.5 text-xs rounded bg-white dark:bg-[#232421] border border-[#1E1F1C]/15 dark:border-white/15 text-[#1E1F1C] dark:text-[#ECEAE4]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-[#5D5B55] dark:text-[#9D9A93] mb-1">
                        服務類型
                      </label>
                      <select
                        value={newCategory}
                        onChange={(e) =>
                          setNewCategory(e.target.value as AiProviderCategory)
                        }
                        className="w-full px-2.5 py-1.5 text-xs rounded bg-white dark:bg-[#232421] border border-[#1E1F1C]/15 dark:border-white/15 text-[#1E1F1C] dark:text-[#ECEAE4]"
                      >
                        <option value="local_model">本機人工智慧模型</option>
                        <option value="open_source">開源人工智慧服務</option>
                        <option value="commercial_api">商業人工智慧 API</option>
                        <option value="custom_compatible">相容的自訂／自架服務</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] text-[#5D5B55] dark:text-[#9D9A93] mb-1">
                        端點 URL
                      </label>
                      <input
                        type="text"
                        value={newEndpoint}
                        onChange={(e) => setNewEndpoint(e.target.value)}
                        placeholder="http://localhost:11434/v1"
                        className="w-full px-2.5 py-1.5 text-xs rounded bg-white dark:bg-[#232421] border border-[#1E1F1C]/15 dark:border-white/15 text-[#1E1F1C] dark:text-[#ECEAE4]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-[#5D5B55] dark:text-[#9D9A93] mb-1">
                        預設模型識別名稱
                      </label>
                      <input
                        type="text"
                        value={newModel}
                        onChange={(e) => setNewModel(e.target.value)}
                        placeholder="例如：llama3.2 / gpt-4o-mini"
                        className="w-full px-2.5 py-1.5 text-xs rounded bg-white dark:bg-[#232421] border border-[#1E1F1C]/15 dark:border-white/15 text-[#1E1F1C] dark:text-[#ECEAE4]"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-[11px] text-[#5D5B55] dark:text-[#9D9A93] mb-1">
                      API Key（選填，採遮罩輸入並僅存於本機）
                    </label>
                    <input
                      type="password"
                      autoComplete="off"
                      value={newApiKey}
                      onChange={(e) => setNewApiKey(e.target.value)}
                      placeholder="本機模型可留空"
                      className="w-full px-2.5 py-1.5 text-xs rounded bg-white dark:bg-[#232421] border border-[#1E1F1C]/15 dark:border-white/15 text-[#1E1F1C] dark:text-[#ECEAE4]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-[#5D5B55] dark:text-[#9D9A93] mb-1">
                      備註
                    </label>
                    <input
                      type="text"
                      value={newNotes}
                      onChange={(e) => setNewNotes(e.target.value)}
                      placeholder="用途說明⋯"
                      className="w-full px-2.5 py-1.5 text-xs rounded bg-white dark:bg-[#232421] border border-[#1E1F1C]/15 dark:border-white/15 text-[#1E1F1C] dark:text-[#ECEAE4]"
                    />
                  </div>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setShowAddForm(false)}
                      className="px-3 py-1.5 text-xs rounded bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/15 cursor-pointer"
                    >
                      取消
                    </button>
                    <button
                      type="submit"
                      className="px-3 py-1.5 text-xs font-medium rounded bg-[#2F5E4E] text-white hover:bg-[#264D40] cursor-pointer"
                    >
                      儲存連線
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
                          {AI_PROVIDER_CATEGORY_LABELS[profile.category]} ·{' '}
                          {profile.status === 'disabled'
                            ? '已停用'
                            : profile.endpointUrl
                              ? '已填寫端點'
                              : '尚未設定端點'}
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
                            {testingId === profile.id ? '測試中⋯' : '測試連線'}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteConnection(profile.id)}
                          aria-label="移除連線設定"
                          className="p-1.5 text-[#8A8780] hover:text-red-700 dark:hover:text-red-400 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-[11px] text-[#6E6C66] dark:text-[#9D9A93] mb-1">
                          端點 URL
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
                          placeholder="http://localhost:11434/v1"
                          className="w-full px-2.5 py-1.5 text-xs rounded bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-[#6E6C66] dark:text-[#9D9A93] mb-1">
                          預設模型名稱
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
                          placeholder="模型識別碼"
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
                            ? '已儲存金鑰（輸入新值以覆蓋，絕不顯示原值）'
                            : '輸入 API Key（遮罩保護）'
                        }
                        className="flex-1 min-w-[200px] px-2.5 py-1 text-xs rounded bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4]"
                      />
                      <button
                        type="button"
                        disabled={!pendingKeyEdits[profile.id]?.trim()}
                        onClick={() => handleSaveApiKeyForProfile(profile)}
                        className="px-2.5 py-1 text-xs rounded bg-[#2F5E4E] text-white disabled:opacity-40 cursor-pointer"
                      >
                        更新金鑰
                      </button>
                      {profile.hasApiKeyConfigured && (
                        <button
                          type="button"
                          onClick={() => handleClearApiKeyForProfile(profile)}
                          className="px-2.5 py-1 text-xs rounded border border-[#1E1F1C]/15 dark:border-white/15 text-[#5D5B55] dark:text-[#A8A49B] hover:text-red-700 cursor-pointer"
                        >
                          清除金鑰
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
                        <span>{profile.lastTestMessage}</span>
                      </div>
                    )}
                  </div>
                ))}
              </div>

              {/* Per-Feature Model Routing */}
              <div className="pt-4 border-t border-[#1E1F1C]/10 dark:border-white/10">
                <h4 className="text-sm font-semibold text-[#1E1F1C] dark:text-[#ECEAE4] mb-1">
                  預設模型分配（各功能對應模型）
                </h4>
                <p className="text-xs text-[#6E6C66] dark:text-[#9D9A93] mb-3">
                  若維持「內建模擬模式」，Chat with buddies 將使用本地模擬回覆，不會發送任何外部請求。
                </p>
                <div className="space-y-2.5">
                  {aiFeatureRouting.map((route) => (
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
                        <option value="">內建模擬模式（Mock Mode）</option>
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

          {/* 4.3 Privacy & Permissions */}
          {activeSection === 'privacy' && (
            <section className="rounded-xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/10 p-6 space-y-5">
              <div>
                <h3 className="text-base font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
                  隱私與存取權限總覽（Privacy & Permissions）
                </h3>
                <p className="text-xs text-[#5D5B55] dark:text-[#A8A49B] leading-relaxed mt-1">
                  檢視哪些外部 AI 對話紀錄與單則訊息目前已授權給「Chat with buddies」讀取。全域 AI 連線設定永遠不會自動開放所有紀錄的存取權。
                </p>
              </div>

              <div className="rounded-lg bg-[#EFECE5] dark:bg-[#171816] p-3.5 text-xs text-[#46443F] dark:text-[#C2BEB5] space-y-1">
                <div>
                  • 「Messy Space」與「Creative Preview」僅存於你的本機瀏覽器，不會主動上傳至任何外部模型。
                </div>
                <div>
                  • 外部匯入紀錄僅在明確勾選授權後，才會提供已授權的對話或單則訊息給夥伴參考。
                </div>
              </div>

              <div className="space-y-2.5">
                {privacyAudit.length === 0 ? (
                  <p className="text-xs text-[#6E6C66] dark:text-[#9D9A93]">
                    目前尚無外部匯入紀錄。
                  </p>
                ) : (
                  privacyAudit.map(
                    ({ record, totalMessages, authorisedCount, allowWhole }) => (
                      <div
                        key={record.id}
                        className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/10 dark:border-white/12"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-semibold text-[#1E1F1C] dark:text-[#ECEAE4] truncate">
                            {record.editedTitle ?? record.title}
                          </div>
                          <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#6E6C66] dark:text-[#9D9A93] mt-1 font-tabular">
                            <span>
                              {
                                EXTERNAL_PLATFORM_LABELS[
                                  record.sourcePlatform ?? 'other'
                                ]
                              }
                            </span>
                            <span aria-hidden="true">·</span>
                            {authorisedCount > 0 ? (
                              <span className="flex items-center gap-1 text-[#2F5E4E] dark:text-[#78C4A8] font-medium">
                                <Shield className="w-3 h-3" />
                                {allowWhole
                                  ? `已授權整份對話（${totalMessages} 則）`
                                  : `僅授權 ${authorisedCount} / ${totalMessages} 則指定訊息`}
                              </span>
                            ) : (
                              <span className="flex items-center gap-1">
                                <ShieldOff className="w-3 h-3" />
                                完全未授權（夥伴無法讀取）
                              </span>
                            )}
                          </div>
                        </div>

                        {authorisedCount > 0 && (
                          <button
                            type="button"
                            onClick={() => handleRevokeAllForRecord(record)}
                            className="px-3 py-1.5 text-xs font-medium rounded-md bg-white dark:bg-[#232421] border border-red-300 dark:border-red-800 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer shrink-0"
                          >
                            全部撤銷授權
                          </button>
                        )}
                      </div>
                    )
                  )
                )}
              </div>
            </section>
          )}

          {/* 5. Data Management */}
          {activeSection === 'data' && (
            <DataManagementSection
              canvasItems={canvasItems}
              chatThreads={chatThreads}
              archiveRecords={archiveRecords}
              onDataChanged={onDataChanged}
              onResetDemoData={onResetDemoData}
            />
          )}
        </div>
      </div>
    </div>
  );
};
