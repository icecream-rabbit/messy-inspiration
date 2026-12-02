export type NavigationView =
  | 'messy_space'
  | 'chat'
  | 'archive'
  | 'preview'
  | 'settings';

export type AppearanceMode = 'light' | 'dark' | 'system';

export type SettingsSection =
  | 'appearance'
  | 'connections'
  | 'privacy'
  | 'data';

export type CanvasItemType = 'note' | 'long_note' | 'image' | 'document' | 'url';

export type NoteTone = 'paper' | 'sand' | 'sage' | 'mist' | 'clay';

export interface CanvasItem {
  id: string;
  type: CanvasItemType;
  title: string;
  content: string;
  url?: string;
  fileName?: string;
  mimeType?: string;
  fileSize?: number;
  blob?: Blob;
  textPreview?: string;
  tone: NoteTone;
  x: number;
  y: number;
  width: number;
  height: number;
  zIndex: number;
  createdAt: number;
  updatedAt: number;
}

export interface ChatAttachment {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  kind: 'image' | 'document';
  blob?: Blob;
  textExcerpt?: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: number;
  attachments?: ChatAttachment[];
  isSimulated?: boolean;
  responseMode?: 'mock' | 'connected';
  modelLabel?: string;
}

export interface ChatThread {
  id: string;
  title: string;
  messages: ChatMessage[];
  createdAt: number;
  updatedAt: number;
  isArchived?: boolean;
  archivedAt?: number;
}

export type AiProviderCategory =
  | 'simulated'
  | 'local_model'
  | 'open_source'
  | 'commercial_api'
  | 'custom_compatible';

export type ExternalAiPlatform =
  | 'chatgpt'
  | 'claude'
  | 'gemini'
  | 'perplexity'
  | 'other';

export interface ArchiveMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  speakerName?: string;
  content: string;
  timestamp: number;
  attachmentNames?: string[];
}

export interface ArchiveRecord {
  id: string;
  schemaVersion: number;
  title: string;
  createdAt: number;
  updatedAt: number;
  importedAt?: number;
  sourcePlatform?: ExternalAiPlatform;
  originalFormat?: 'json' | 'txt' | 'seed';
  isStarred: boolean;
  isArchived?: boolean;
  archivedAt?: number;
  providerMeta: {
    category: AiProviderCategory;
    providerName: string;
    modelLabel: string;
  };
  /**
   * Immutable original imported dialogue. Never automatically rewritten or altered by deletion in Editing Mode.
   */
  rawMessages: ArchiveMessage[];
  /**
   * Optional user-edited working copy of messages (created when editing or deleting messages in Editing/Selection mode).
   */
  editedTitle?: string;
  editedMessages?: ArchiveMessage[];
  /**
   * Legacy connection-level permission flags preserved for backward compatibility.
   */
  readPermissions: Record<string, boolean>;
  /**
   * Granular Buddy access controls (independent of global AI settings).
   */
  buddyAccess?: {
    allowWholeConversation: boolean;
    messagePermissions: Record<string, boolean>;
  };
  userNotes?: string;
}

export interface CreativeFragment {
  id: string;
  kind: 'character' | 'world' | 'other';
  name: string;
  summary: string;
}

export interface PreviewTextItem {
  id: string;
  text: string;
}

export interface CreativePreviewData {
  id: string;
  conceptTitle: string;
  conceptSummary: string;
  fragments: CreativeFragment[];
  establishedItems: PreviewTextItem[];
  undecidedItems: PreviewTextItem[];
  openQuestions: PreviewTextItem[];
  linkedCanvasItemIds: string[];
  updatedAt: number;
}

export interface AiConnectionProfile {
  id: string;
  displayName: string;
  category: AiProviderCategory;
  endpointUrl: string;
  modelIdentifier: string;
  /**
   * Stored locally in IndexedDB only; never rendered in plaintext in UI or logs.
   */
  apiKeySecret?: string;
  hasApiKeyConfigured: boolean;
  keyHintLabel?: string;
  status: 'prototype_unconnected' | 'configured' | 'disabled';
  lastTestedAt?: number;
  lastTestSuccess?: boolean;
  lastTestMessage?: string;
  notes: string;
  createdAt: number;
}

export type AiFeatureSlot =
  | 'buddy_chat'
  | 'inspiration_inquiry'
  | 'archive_context_reading'
  | 'creative_summary';

export interface AiFeatureRouting {
  slot: AiFeatureSlot;
  label: string;
  description: string;
  assignedProfileId: string | null;
}

export interface RecentActivityItem {
  id: string;
  title: string;
  view: NavigationView;
  subtitle: string;
  updatedAt: number;
  targetId: string;
}

export interface SearchHit {
  id: string;
  title: string;
  snippet: string;
  view: NavigationView;
  viewLabel: string;
  targetId: string;
}

export interface SerializedBlobPayload {
  id: string;
  mimeType: string;
  base64: string;
}

export type ExportScope = 'single' | 'selected' | 'category' | 'full';
export type ExportCategory =
  | 'canvas'
  | 'chat'
  | 'archive'
  | 'preview'
  | 'settings';
export type ExportFormat = 'json' | 'txt' | 'zip';
export type ImportConflictStrategy = 'merge' | 'skip' | 'replace';

export type SummarySourceKind =
  | 'canvas_note'
  | 'canvas_document'
  | 'canvas_image'
  | 'buddy_chat'
  | 'external_archive';

export interface SummarySourceSnapshot {
  sourceId: string;
  originalItemId: string;
  kind: SummarySourceKind;
  title: string;
  subtitle?: string;
  excerptText: string;
  charCount: number;
  authorisedMessageCount?: number;
}

export interface SelectableSummarySource extends SummarySourceSnapshot {
  isAuthorised: boolean;
  lockReason?: string;
}

export interface SummaryCitation {
  sourceId: string;
  quote: string;
}

export type SummaryEpistemicType = 'fact' | 'ai_interpretation' | 'unknown';

export interface SummaryStatement {
  id: string;
  text: string;
  epistemicType: SummaryEpistemicType;
  citations: SummaryCitation[];
}

export type SummarySectionKey =
  | 'overall_concept'
  | 'main_themes'
  | 'character_overview'
  | 'character_relationships'
  | 'worldbuilding_overview'
  | 'established_info'
  | 'undecided_info'
  | 'timeline'
  | 'potential_contradictions'
  | 'open_questions'
  | 'interesting_connections';

export type AiSummarySections = Record<SummarySectionKey, SummaryStatement[]>;

export interface AiSummaryRecord {
  id: string;
  title: string;
  versionNumber: number;
  parentSummaryId?: string;
  createdAt: number;
  updatedAt: number;
  isUserEdited: boolean;
  userEditedAt?: number;
  connectionId: string;
  connectionLabel: string;
  modelLabel: string;
  sourceSnapshots: SummarySourceSnapshot[];
  sections: AiSummarySections;
}

export interface WorkspaceExportBundle {
  exportVersion: number;
  exportedAt: string;
  appName: 'Messy Inspiration';
  scope: ExportScope;
  categories: ExportCategory[];
  canvasItems: Array<Omit<CanvasItem, 'blob'> & { hasBinaryBlob: boolean; blobAssetKey?: string }>;
  chatThreads: Array<{
    id: string;
    title: string;
    createdAt: number;
    updatedAt: number;
    isArchived?: boolean;
    archivedAt?: number;
    messages: Array<
      Omit<ChatMessage, 'attachments'> & {
        attachments?: Array<
          Omit<ChatAttachment, 'blob'> & { hasBinaryBlob: boolean; blobAssetKey?: string }
        >;
      }
    >;
  }>;
  archiveRecords: ArchiveRecord[];
  creativePreview?: CreativePreviewData;
  aiSummaries?: AiSummaryRecord[];
  aiConnections?: Array<Omit<AiConnectionProfile, 'apiKeySecret'>>;
  aiFeatureRouting?: AiFeatureRouting[];
  appearance?: AppearanceMode;
  /**
   * Included in JSON full backups so images & documents survive export/import.
   */
  blobs?: Record<string, SerializedBlobPayload>;
}
