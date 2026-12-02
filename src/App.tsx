import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MessageSquare, PanelRightOpen } from 'lucide-react';
import {
  AiConnectionProfile,
  AiFeatureRouting,
  AiSummaryRecord,
  AppearanceMode,
  ArchiveRecord,
  CanvasItem,
  CanvasItemType,
  ChatAttachment,
  ChatMessage,
  ChatThread,
  CreativePreviewData,
  NavigationView,
  RecentActivityItem,
  SearchHit,
  SettingsSection,
} from './types/models';
import {
  deleteAiConnectionProfile,
  deleteAiSummary,
  deleteArchiveRecord,
  deleteCanvasItem,
  deleteChatThread,
  initializeWorkspaceStorage,
  resetToDemoDataExplicit,
  saveAiConnectionProfile,
  saveAiFeatureRouting,
  saveAiSummary,
  saveAppearanceMode,
  saveArchiveRecord,
  saveCanvasItem,
  saveChatThread,
  saveCreativePreview,
} from './services/db';
import {
  generateBuddyResponse,
  getBuddyPermissionSummary,
  resolveBuddyConnectionMode,
} from './services/aiBuddyService';
import { LeftSidebar } from './components/layout/LeftSidebar';
import { MessySpace } from './components/space/MessySpace';
import { ChatPanel } from './components/chat/ChatPanel';
import { AiArchiveView } from './components/archive/AiArchiveView';
import { CreativePreviewView } from './components/preview/CreativePreviewView';
import { SettingsView } from './components/settings/SettingsView';

function readInitialCachedTheme(): AppearanceMode {
  try {
    const cached = localStorage.getItem('messy_inspiration_theme');
    if (cached === 'light' || cached === 'dark' || cached === 'system') {
      return cached;
    }
  } catch {
    // Ignore storage read issues
  }
  return 'system';
}

export default function App() {
  const [isLoading, setIsLoading] = useState(true);
  const [activeView, setActiveView] = useState<NavigationView>('messy_space');
  const [leftCollapsed, setLeftCollapsed] = useState(false);
  const [rightChatOpen, setRightChatOpen] = useState(true);
  const [appearance, setAppearance] = useState<AppearanceMode>(
    readInitialCachedTheme
  );

  const [canvasItems, setCanvasItems] = useState<CanvasItem[]>([]);
  const [chatThreads, setChatThreads] = useState<ChatThread[]>([]);
  const [activeThreadId, setActiveThreadId] = useState<string>('');
  const [archiveRecords, setArchiveRecords] = useState<ArchiveRecord[]>([]);
  const [selectedArchiveId, setSelectedArchiveId] = useState<string | null>(null);
  const [creativePreview, setCreativePreview] = useState<CreativePreviewData | null>(null);
  const [aiSummaries, setAiSummaries] = useState<AiSummaryRecord[]>([]);
  const [aiConnections, setAiConnections] = useState<AiConnectionProfile[]>([]);
  const [aiFeatureRouting, setAiFeatureRouting] = useState<AiFeatureRouting[]>([]);
  const [defaultSettingsSection, setDefaultSettingsSection] =
    useState<SettingsSection>('appearance');

  const [searchQuery, setSearchQuery] = useState('');
  const [highlightedCanvasId, setHighlightedCanvasId] = useState<string | null>(null);
  const [chatPrefill, setChatPrefill] = useState<string>('');

  const quickImageInputRef = useRef<HTMLInputElement>(null);
  const quickDocInputRef = useRef<HTMLInputElement>(null);

  // Apply Appearance Mode (Light / Dark / System Default) to document root
  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const isDark =
        appearance === 'dark' || (appearance === 'system' && media.matches);
      document.documentElement.classList.toggle('dark', isDark);
    };
    apply();
    media.addEventListener('change', apply);
    return () => media.removeEventListener('change', apply);
  }, [appearance]);

  const loadWorkspace = useCallback(async () => {
    setIsLoading(true);
    try {
      const data = await initializeWorkspaceStorage();
      setCanvasItems(data.canvasItems);
      setChatThreads(data.chatThreads);
      setActiveThreadId((prev) =>
        data.chatThreads.some((t) => t.id === prev)
          ? prev
          : data.chatThreads[0]?.id ?? ''
      );
      setArchiveRecords(data.archiveRecords);
      setSelectedArchiveId((prev) =>
        data.archiveRecords.some((a) => a.id === prev)
          ? prev
          : data.archiveRecords[0]?.id ?? null
      );
      setCreativePreview(data.creativePreview);
      setAiSummaries(data.aiSummaries);
      setAiConnections(data.aiConnections);
      setAiFeatureRouting(data.aiFeatureRouting);
      setAppearance(data.appearance);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  const handleChangeAppearance = useCallback((mode: AppearanceMode) => {
    setAppearance(mode);
    void saveAppearanceMode(mode);
  }, []);

  // Canvas Item Handlers
  const handleCreateCanvasItem = useCallback((item: CanvasItem) => {
    setCanvasItems((prev) => [...prev, item]);
    void saveCanvasItem(item);
  }, []);

  const handleUpdateCanvasItem = useCallback((updated: CanvasItem) => {
    setCanvasItems((prev) =>
      prev.map((it) => (it.id === updated.id ? updated : it))
    );
    void saveCanvasItem(updated);
  }, []);

  const handleDeleteCanvasItems = useCallback((ids: string[]) => {
    setCanvasItems((prev) => prev.filter((it) => !ids.includes(it.id)));
    ids.forEach((id) => {
      void deleteCanvasItem(id);
    });
  }, []);

  // Quick Add from Left Sidebar
  const handleQuickCreateInspiration = async (type: CanvasItemType) => {
    if (type === 'image') {
      quickImageInputRef.current?.click();
      return;
    }
    if (type === 'document') {
      quickDocInputRef.current?.click();
      return;
    }

    const now = Date.now();
    const maxZ = canvasItems.length > 0 ? Math.max(...canvasItems.map((i) => i.zIndex)) : 0;
    const offset = (canvasItems.length % 5) * 28;

    const newItem: CanvasItem = {
      id: `canvas_${now}_${Math.random().toString(36).slice(2, 6)}`,
      type,
      title:
        type === 'long_note'
          ? '新長篇筆記'
          : type === 'url'
            ? '新網址靈感'
            : '隨手便條',
      content: '',
      url: type === 'url' ? 'https://' : undefined,
      tone: type === 'url' ? 'clay' : type === 'long_note' ? 'paper' : 'sand',
      x: 100 + offset,
      y: 90 + offset,
      width: type === 'long_note' ? 320 : 260,
      height: type === 'long_note' ? 270 : 180,
      zIndex: maxZ + 1,
      createdAt: now,
      updatedAt: now,
    };

    handleCreateCanvasItem(newItem);
    setActiveView('messy_space');
    setHighlightedCanvasId(newItem.id);
    window.setTimeout(() => setHighlightedCanvasId(null), 2400);
  };

  const handleQuickFileUpload = async (
    files: FileList | null,
    kind: 'image' | 'document'
  ) => {
    if (!files || files.length === 0) return;
    const maxZ = canvasItems.length > 0 ? Math.max(...canvasItems.map((i) => i.zIndex)) : 0;

    let latestId: string | null = null;
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      let textPreview: string | undefined;
      if (
        kind === 'document' &&
        (file.type.startsWith('text/') || /\.(txt|md|json|csv)$/i.test(file.name))
      ) {
        try {
          textPreview = (await file.text()).slice(0, 1600);
        } catch {
          textPreview = undefined;
        }
      }
      const now = Date.now() + i;
      const newItem: CanvasItem = {
        id: `canvas_${now}_${Math.random().toString(36).slice(2, 6)}`,
        type: kind,
        title: file.name,
        content: kind === 'image' ? '' : '已保存於本機瀏覽器資料庫',
        fileName: file.name,
        mimeType: file.type || (kind === 'image' ? 'image/png' : 'application/octet-stream'),
        fileSize: file.size,
        blob: file,
        textPreview,
        tone: 'paper',
        x: 110 + i * 32,
        y: 100 + i * 32,
        width: kind === 'image' ? 290 : 270,
        height: kind === 'image' ? 250 : 195,
        zIndex: maxZ + 1 + i,
        createdAt: now,
        updatedAt: now,
      };
      latestId = newItem.id;
      handleCreateCanvasItem(newItem);
    }

    setActiveView('messy_space');
    if (latestId) {
      setHighlightedCanvasId(latestId);
      window.setTimeout(() => setHighlightedCanvasId(null), 2400);
    }
  };

  // Chat with Buddies Handlers (strictly separated from External AI Archive)
  const handleCreateThread = useCallback(() => {
    const now = Date.now();
    const newThread: ChatThread = {
      id: `thread_${now}_${Math.random().toString(36).slice(2, 5)}`,
      title: `新對話 ${new Date(now).toLocaleTimeString('zh-TW', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      })}`,
      messages: [],
      createdAt: now,
      updatedAt: now,
      isArchived: false,
    };
    setChatThreads((prev) => [newThread, ...prev]);
    setActiveThreadId(newThread.id);
    void saveChatThread(newThread);
  }, []);

  const handleRenameThread = useCallback((id: string, newTitle: string) => {
    setChatThreads((prev) =>
      prev.map((t) => {
        if (t.id !== id) return t;
        const updated: ChatThread = {
          ...t,
          title: newTitle,
          updatedAt: Date.now(),
        };
        void saveChatThread(updated);
        return updated;
      })
    );
  }, []);

  const handleToggleArchiveThread = useCallback((id: string, archive: boolean) => {
    setChatThreads((prev) =>
      prev.map((t) => {
        if (t.id !== id) return t;
        // Idempotent status toggle — preserves exact ID and messages, zero duplicate creation
        if (Boolean(t.isArchived) === archive) return t;
        const updated: ChatThread = {
          ...t,
          isArchived: archive,
          archivedAt: archive ? Date.now() : undefined,
        };
        void saveChatThread(updated);
        return updated;
      })
    );
  }, []);

  const handleDeleteThread = useCallback(
    (id: string) => {
      setChatThreads((prev) => {
        const next = prev.filter((t) => t.id !== id);
        if (activeThreadId === id && next.length > 0) {
          setActiveThreadId(next[0].id);
        }
        return next;
      });
      void deleteChatThread(id);
    },
    [activeThreadId]
  );

  const handleSendMessage = useCallback(
    (threadId: string, text: string, attachments: ChatAttachment[]) => {
      const now = Date.now();
      const userMsg: ChatMessage = {
        id: `msg_${now}_u`,
        role: 'user',
        content: text,
        createdAt: now,
        attachments: attachments.length > 0 ? attachments : undefined,
      };

      const targetThread = chatThreads.find((t) => t.id === threadId);
      const historySnapshot = targetThread?.messages ?? [];

      setChatThreads((prev) =>
        prev.map((thread) => {
          if (thread.id !== threadId) return thread;
          const isFirstMessage = thread.messages.length === 0;
          const autoTitle =
            isFirstMessage && text
              ? text.slice(0, 18) + (text.length > 18 ? '⋯' : '')
              : thread.title;
          const updatedThread: ChatThread = {
            ...thread,
            title: autoTitle,
            messages: [...thread.messages, userMsg],
            updatedAt: now,
          };
          void saveChatThread(updatedThread);
          return updatedThread;
        })
      );

      void (async () => {
        const result = await generateBuddyResponse({
          userText: text,
          attachments,
          history: historySnapshot,
          archiveRecords,
          routing: aiFeatureRouting,
          profiles: aiConnections,
        });

        setChatThreads((prev) =>
          prev.map((thread) => {
            if (thread.id !== threadId) return thread;
            const aiMsg: ChatMessage = {
              id: `msg_${Date.now()}_a`,
              role: 'assistant',
              content: result.content,
              createdAt: Date.now(),
              isSimulated: result.responseMode === 'mock',
              responseMode: result.responseMode,
              modelLabel: result.modelLabel,
            };
            const updatedThread: ChatThread = {
              ...thread,
              messages: [...thread.messages, aiMsg],
              updatedAt: Date.now(),
            };
            void saveChatThread(updatedThread);
            return updatedThread;
          })
        );
      })();
    },
    [chatThreads, archiveRecords, aiFeatureRouting, aiConnections]
  );

  const handleClearThreadMessages = useCallback((threadId: string) => {
    setChatThreads((prev) =>
      prev.map((thread) => {
        if (thread.id !== threadId) return thread;
        const cleared: ChatThread = {
          ...thread,
          messages: [],
          updatedAt: Date.now(),
        };
        void saveChatThread(cleared);
        return cleared;
      })
    );
  }, []);

  const handleSendItemsToChat = useCallback((selected: CanvasItem[]) => {
    const summaryLines = selected.map((it) => {
      const body = it.content || it.textPreview || it.url || it.fileName || '';
      const trimmed = body.length > 140 ? `${body.slice(0, 140)}⋯` : body;
      return `【${it.title || '未命名素材'}】${trimmed}`;
    });
    setChatPrefill(
      `我想聊聊畫布上這幾個散落的靈感：\n${summaryLines.join('\n')}`
    );
    setRightChatOpen(true);
  }, []);

  // External Archive Handlers
  const handleImportExternalArchiveRecords = useCallback(
    (newRecords: ArchiveRecord[]) => {
      setArchiveRecords((prev) => [...newRecords, ...prev]);
      newRecords.forEach((rec) => {
        void saveArchiveRecord(rec);
      });
    },
    []
  );

  const handleUpdateArchiveRecord = useCallback((updated: ArchiveRecord) => {
    setArchiveRecords((prev) =>
      prev.map((r) => (r.id === updated.id ? updated : r))
    );
    void saveArchiveRecord(updated);
  }, []);

  const handleDeleteArchiveRecord = useCallback(
    (id: string) => {
      setArchiveRecords((prev) => {
        const next = prev.filter((r) => r.id !== id);
        if (selectedArchiveId === id) {
          setSelectedArchiveId(next[0]?.id ?? null);
        }
        return next;
      });
      void deleteArchiveRecord(id);
    },
    [selectedArchiveId]
  );

  // Creative Preview Handler
  const handleUpdateCreativePreview = useCallback(
    (updated: CreativePreviewData) => {
      setCreativePreview(updated);
      void saveCreativePreview(updated);
    },
    []
  );

  // Creative Preview Mode 2 (AI Summary) Handlers
  const handleSaveAiSummary = useCallback((summary: AiSummaryRecord) => {
    setAiSummaries((prev) => {
      const exists = prev.some((s) => s.id === summary.id);
      const next = exists
        ? prev.map((s) => (s.id === summary.id ? summary : s))
        : [summary, ...prev];
      return next.sort((a, b) => b.updatedAt - a.updatedAt);
    });
    void saveAiSummary(summary);
  }, []);

  const handleDeleteAiSummary = useCallback((id: string) => {
    setAiSummaries((prev) => prev.filter((s) => s.id !== id));
    void deleteAiSummary(id);
  }, []);

  // Settings Handlers
  const handleSaveAiConnection = useCallback((profile: AiConnectionProfile) => {
    setAiConnections((prev) => {
      const exists = prev.some((c) => c.id === profile.id);
      return exists
        ? prev.map((c) => (c.id === profile.id ? profile : c))
        : [...prev, profile];
    });
    void saveAiConnectionProfile(profile);
  }, []);

  const handleDeleteAiConnection = useCallback((id: string) => {
    setAiConnections((prev) => prev.filter((c) => c.id !== id));
    void deleteAiConnectionProfile(id);
  }, []);

  const handleUpdateAiRouting = useCallback((routing: AiFeatureRouting[]) => {
    setAiFeatureRouting(routing);
    void saveAiFeatureRouting(routing);
  }, []);

  const handleResetDemoData = useCallback(async () => {
    await resetToDemoDataExplicit();
    await loadWorkspace();
  }, [loadWorkspace]);

  const buddyConnectionStatus = useMemo(
    () => resolveBuddyConnectionMode(aiFeatureRouting, aiConnections),
    [aiFeatureRouting, aiConnections]
  );

  const authorisedArchiveSummary = useMemo(
    () => getBuddyPermissionSummary(archiveRecords),
    [archiveRecords]
  );

  // Search Results across Workspace
  const searchResults = useMemo<SearchHit[]>(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];

    const hits: SearchHit[] = [];

    canvasItems.forEach((item) => {
      const hay = `${item.title} ${item.content} ${item.textPreview ?? ''} ${
        item.url ?? ''
      }`.toLowerCase();
      if (hay.includes(q)) {
        hits.push({
          id: `hit_canvas_${item.id}`,
          title: item.title || item.fileName || '未命名素材',
          snippet: item.content || item.textPreview || item.url || '',
          view: 'messy_space',
          viewLabel: 'Messy Space',
          targetId: item.id,
        });
      }
    });

    chatThreads.forEach((thread) => {
      const msgMatch = thread.messages.find((m) =>
        m.content.toLowerCase().includes(q)
      );
      if (thread.title.toLowerCase().includes(q) || msgMatch) {
        hits.push({
          id: `hit_chat_${thread.id}`,
          title: thread.title,
          snippet: msgMatch?.content ?? '',
          view: 'chat',
          viewLabel: '與夥伴聊天',
          targetId: thread.id,
        });
      }
    });

    archiveRecords.forEach((rec) => {
      const msgMatch = rec.rawMessages.find((m) =>
        m.content.toLowerCase().includes(q)
      );
      const displayTitle = rec.editedTitle ?? rec.title;
      if (
        displayTitle.toLowerCase().includes(q) ||
        (rec.userNotes ?? '').toLowerCase().includes(q) ||
        msgMatch
      ) {
        hits.push({
          id: `hit_arch_${rec.id}`,
          title: displayTitle,
          snippet: msgMatch?.content ?? rec.userNotes ?? '',
          view: 'archive',
          viewLabel: '外部對話紀錄庫',
          targetId: rec.id,
        });
      }
    });

    if (creativePreview) {
      const inPreview =
        creativePreview.conceptTitle.toLowerCase().includes(q) ||
        creativePreview.conceptSummary.toLowerCase().includes(q) ||
        creativePreview.fragments.some(
          (f) =>
            f.name.toLowerCase().includes(q) ||
            f.summary.toLowerCase().includes(q)
        );
      if (inPreview) {
        hits.push({
          id: 'hit_preview',
          title: creativePreview.conceptTitle || 'Creative Preview',
          snippet: creativePreview.conceptSummary,
          view: 'preview',
          viewLabel: '創作預覽',
          targetId: creativePreview.id,
        });
      }
    }

    return hits.slice(0, 12);
  }, [searchQuery, canvasItems, chatThreads, archiveRecords, creativePreview]);

  // Recent Activity Items
  const recentItems = useMemo<RecentActivityItem[]>(() => {
    const all: RecentActivityItem[] = [
      ...canvasItems.map((it) => ({
        id: it.id,
        title: it.title || it.fileName || '未命名素材',
        view: 'messy_space' as NavigationView,
        subtitle: 'Messy Space',
        updatedAt: it.updatedAt,
        targetId: it.id,
      })),
      ...chatThreads.map((th) => ({
        id: th.id,
        title: th.title,
        view: 'chat' as NavigationView,
        subtitle: '與夥伴聊天',
        updatedAt: th.updatedAt,
        targetId: th.id,
      })),
      ...archiveRecords.map((ar) => ({
        id: ar.id,
        title: ar.editedTitle ?? ar.title,
        view: 'archive' as NavigationView,
        subtitle: 'AI 對話紀錄庫',
        updatedAt: ar.updatedAt,
        targetId: ar.id,
      })),
    ];

    if (creativePreview) {
      all.push({
        id: creativePreview.id,
        title: creativePreview.conceptTitle || 'Creative Preview',
        view: 'preview',
        subtitle: 'Creative Preview',
        updatedAt: creativePreview.updatedAt,
        targetId: creativePreview.id,
      });
    }

    return all.sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 7);
  }, [canvasItems, chatThreads, archiveRecords, creativePreview]);

  const jumpToTarget = (view: NavigationView, targetId: string) => {
    setActiveView(view);
    if (view === 'messy_space') {
      setHighlightedCanvasId(targetId);
      window.setTimeout(() => setHighlightedCanvasId(null), 2400);
    } else if (view === 'chat') {
      setActiveThreadId(targetId);
    } else if (view === 'archive') {
      setSelectedArchiveId(targetId);
    }
  };

  if (isLoading) {
    return (
      <div className="h-screen w-screen flex items-center justify-center bg-[#F6F5F0] dark:bg-[#161715] text-[#4F4D47] dark:text-[#C2BEB5] text-sm">
        正在讀取本機靈感空間⋯
      </div>
    );
  }

  const showRightChatColumn = rightChatOpen && activeView !== 'chat';

  return (
    <div className="h-screen w-screen flex overflow-hidden bg-[#F6F5F0] dark:bg-[#161715] text-[#1E1F1C] dark:text-[#ECEAE4]">
      <input
        ref={quickImageInputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => {
          void handleQuickFileUpload(e.target.files, 'image');
          e.target.value = '';
        }}
      />
      <input
        ref={quickDocInputRef}
        type="file"
        accept=".txt,.md,.markdown,.pdf,.json,.csv,.doc,.docx,text/*"
        multiple
        className="hidden"
        onChange={(e) => {
          void handleQuickFileUpload(e.target.files, 'document');
          e.target.value = '';
        }}
      />

      {/* Column 1: Left Navigation Sidebar */}
      <LeftSidebar
        activeView={activeView}
        onSelectView={(view) => {
          if (view === 'settings') {
            setDefaultSettingsSection('appearance');
          }
          setActiveView(view);
        }}
        collapsed={leftCollapsed}
        onToggleCollapse={() => setLeftCollapsed((prev) => !prev)}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        searchResults={searchResults}
        onSelectSearchResult={(hit) => {
          jumpToTarget(hit.view, hit.targetId);
          setSearchQuery('');
        }}
        recentItems={recentItems}
        onSelectRecentItem={(recent) =>
          jumpToTarget(recent.view, recent.targetId)
        }
        onQuickCreateInspiration={(type) => void handleQuickCreateInspiration(type)}
      />

      {/* Column 2: Center Main Workspace */}
      <main className="flex-1 min-w-0 h-full relative flex flex-col">
        {activeView === 'messy_space' && (
          <MessySpace
            items={canvasItems}
            highlightedItemId={highlightedCanvasId}
            onCreateItem={handleCreateCanvasItem}
            onUpdateItem={handleUpdateCanvasItem}
            onDeleteItems={handleDeleteCanvasItems}
            onSendItemsToChat={handleSendItemsToChat}
          />
        )}

        {activeView === 'chat' && (
          <div className="flex-1 min-h-0 flex bg-[#F6F5F0] dark:bg-[#161715]">
            <div className="w-full h-full">
              <ChatPanel
                threads={chatThreads}
                activeThreadId={activeThreadId}
                onSelectThread={setActiveThreadId}
                onCreateThread={handleCreateThread}
                onRenameThread={handleRenameThread}
                onToggleArchiveThread={handleToggleArchiveThread}
                onDeleteThread={handleDeleteThread}
                onSendMessage={handleSendMessage}
                onClearThreadMessages={handleClearThreadMessages}
                connectionMode={buddyConnectionStatus.mode}
                connectedModelLabel={
                  buddyConnectionStatus.profile?.modelIdentifier ||
                  buddyConnectionStatus.profile?.displayName
                }
                authorisedArchiveSummary={authorisedArchiveSummary}
                prefillPrompt={chatPrefill}
                onConsumePrefill={() => setChatPrefill('')}
                isSidebarMode={false}
              />
            </div>
          </div>
        )}

        {activeView === 'archive' && (
          <AiArchiveView
            records={archiveRecords}
            selectedRecordId={selectedArchiveId}
            onSelectRecord={setSelectedArchiveId}
            onImportRecords={handleImportExternalArchiveRecords}
            onUpdateRecord={handleUpdateArchiveRecord}
            onDeleteRecord={handleDeleteArchiveRecord}
          />
        )}

        {activeView === 'preview' && creativePreview && (
          <CreativePreviewView
            preview={creativePreview}
            canvasItems={canvasItems}
            chatThreads={chatThreads}
            archiveRecords={archiveRecords}
            aiConnections={aiConnections}
            aiFeatureRouting={aiFeatureRouting}
            aiSummaries={aiSummaries}
            onUpdatePreview={handleUpdateCreativePreview}
            onSaveSummary={handleSaveAiSummary}
            onDeleteSummary={handleDeleteAiSummary}
            onJumpToCanvasItem={(itemId) => jumpToTarget('messy_space', itemId)}
            onNavigateToSettings={() => {
              setDefaultSettingsSection('connections');
              setActiveView('settings');
            }}
          />
        )}

        {activeView === 'settings' && (
          <SettingsView
            appearance={appearance}
            onChangeAppearance={handleChangeAppearance}
            aiConnections={aiConnections}
            aiFeatureRouting={aiFeatureRouting}
            onSaveConnection={handleSaveAiConnection}
            onDeleteConnection={handleDeleteAiConnection}
            onUpdateFeatureRouting={handleUpdateAiRouting}
            archiveRecords={archiveRecords}
            onUpdateArchiveRecord={handleUpdateArchiveRecord}
            canvasItems={canvasItems}
            chatThreads={chatThreads}
            onDataChanged={loadWorkspace}
            onResetDemoData={handleResetDemoData}
            defaultSection={defaultSettingsSection}
          />
        )}

        {/* Reopen Right Chat Trigger when collapsed */}
        {!rightChatOpen && activeView !== 'chat' && (
          <button
            type="button"
            onClick={() => setRightChatOpen(true)}
            title="開啟 Chat with buddies 聊天欄"
            className="absolute right-4 bottom-4 z-30 flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#2F5E4E] text-white text-xs font-medium shadow-md hover:bg-[#264D40] transition-colors cursor-pointer"
          >
            <PanelRightOpen className="w-4 h-4" />
            <MessageSquare className="w-3.5 h-3.5" />
            <span>開啟與夥伴聊天</span>
          </button>
        )}
      </main>

      {/* Column 3: Collapsible Right Chat Panel */}
      {showRightChatColumn && (
        <div className="w-[380px] xl:w-[420px] shrink-0 h-full border-l border-[#1E1F1C]/10 dark:border-white/10 flex flex-col">
          <ChatPanel
            threads={chatThreads}
            activeThreadId={activeThreadId}
            onSelectThread={setActiveThreadId}
            onCreateThread={handleCreateThread}
            onRenameThread={handleRenameThread}
            onToggleArchiveThread={handleToggleArchiveThread}
            onDeleteThread={handleDeleteThread}
            onSendMessage={handleSendMessage}
            onClearThreadMessages={handleClearThreadMessages}
            connectionMode={buddyConnectionStatus.mode}
            connectedModelLabel={
              buddyConnectionStatus.profile?.modelIdentifier ||
              buddyConnectionStatus.profile?.displayName
            }
            authorisedArchiveSummary={authorisedArchiveSummary}
            prefillPrompt={chatPrefill}
            onConsumePrefill={() => setChatPrefill('')}
            isSidebarMode={true}
            onCollapseSidebar={() => setRightChatOpen(false)}
          />
        </div>
      )}
    </div>
  );
}
