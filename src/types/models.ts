export type WorkspaceMode = 'ai' | 'anti_ai';

export type NavigationView =
  | 'messy_space'
  | 'creative_canvas'
  | 'chat'
  | 'archive'
  | 'preview'
  | 'versions'
  | 'references'
  | 'research_library'
  | 'journal'
  | 'settings';

export type AppearanceMode = 'light' | 'dark' | 'system';

export type AppLanguage = 'zh-TW' | 'en' | 'zh-CN' | 'ja' | 'ko';

export type RecordOrigin = 'demo' | 'user' | 'imported';

export type SettingsSection =
  | 'appearance'
  | 'experience'
  | 'connections'
  | 'privacy'
  | 'data'
  | 'notices';

export type CanvasItemType = 'note' | 'long_note' | 'image' | 'document' | 'url';

export type NoteTone = 'paper' | 'sand' | 'sage' | 'mist' | 'clay';

export interface MessySpaceDoc {
  id: string;
  title: string;
  description?: string;
  createdAt: number;
  updatedAt: number;
  origin?: RecordOrigin;
}

export type ContentStatus =
  | 'current'
  | 'outdated'
  | 'incorrect'
  | 'needs_review'
  | 'unverified';

export interface ResourceBuddyAccess {
  /** Explicit opt-in grant for Buddies unless explicitly set to false in buddyPermissions */
  allowAllBuddies: boolean;
  /** Optional per-Buddy grants/denies keyed by buddyId ('default_buddy' or AiConnectionProfile.id) */
  buddyPermissions?: Record<string, boolean>;
}

export type BuddyContextSourceType =
  | 'messy_space_item'
  | 'creative_canvas'
  | 'archive_record'
  | 'external_import'
  | 'chat_thread'
  | 'research_record';

export interface BuddyContextSourceRef {
  id: string;
  sourceType: BuddyContextSourceType;
  sourceId: string;
  title: string;
  subtitle?: string;
  contentStatus: ContentStatus;
  matchedAnnotationCount: number;
  hiddenPrivateAnnotationCount?: number;
  hasOutdatedOrIncorrectWarning?: boolean;
  excerptPreview?: string;
  updatedAt: number;
}

export type AnnotationCategory =
  | 'outdated'
  | 'incorrect'
  | 'important'
  | 'needs_review'
  | 'additional_context'
  | 'personal_note';

export type AnnotationTargetKind = 'archive_message' | 'chat_message';
export type AnnotationVisibilityMode = 'inherit' | 'private' | 'custom';

export interface MessageAnnotation {
  id: string;
  targetKind: AnnotationTargetKind;
  containerId: string;
  messageId: string;
  category: AnnotationCategory;
  content: string;
  contentStatus?: ContentStatus;
  /** 'inherit' follows parent message permission; 'private' hides from all Buddies; 'custom' uses buddyAccess */
  visibilityMode: AnnotationVisibilityMode;
  buddyAccess?: ResourceBuddyAccess;
  authorLabel?: string;
  createdAt: number;
  updatedAt: number;
}

export interface CanvasItem {
  id: string;
  spaceId?: string;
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
  origin?: RecordOrigin;
  isPinned?: boolean;
  tags?: string[];
  buddyAccess?: ResourceBuddyAccess;
  contentStatus?: ContentStatus;
  contentStatusUpdatedAt?: number;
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

export type AiModelErrorCategory =
  | 'ollama_unreachable'
  | 'network_error'
  | 'model_unavailable'
  | 'model_unsupported'
  | 'model_loading_timeout'
  | 'first_response_timeout'
  | 'request_queued_timeout'
  | 'generation_stalled'
  | 'generation_timeout'
  | 'request_cancelled'
  | 'invalid_response'
  | 'empty_response'
  | 'insufficient_resources'
  | 'runtime_error'
  | 'http_error'
  | 'missing_model'
  | 'offline_cloud';

export type ModelChatCapability = 'chat' | 'embedding_only' | 'unknown';

export interface DiscoveredModelInfo {
  id: string;
  capability: ModelChatCapability;
  capabilities?: string[];
  families?: string[];
  parameterSize?: string;
}

export type AiRequestLifecycleStage =
  | 'connecting'
  | 'model_loading'
  | 'awaiting_first_response'
  | 'request_queued'
  | 'thinking'
  | 'generating'
  | 'completed'
  | 'failed'
  | 'cancelled';

export interface AiTimeoutConfig {
  /** Max time to wait for initial HTTP response headers (covers queueing & cold model load). */
  firstResponseTimeoutMs?: number;
  /** Max silence between streaming chunks once response headers arrive. */
  idleGenerationTimeoutMs?: number;
  /** Absolute safety ceiling across the entire request. */
  maxTotalTimeoutMs?: number;
  /** Delay before probing Ollama /api/ps & /api/tags while waiting on headers. */
  statusProbeDelayMs?: number;
  /** Timeout for lightweight read-only Ollama status probes. */
  statusProbeTimeoutMs?: number;
}

export interface BuddyRequestProgress {
  requestId: string;
  stage: AiRequestLifecycleStage;
  modelLabel: string;
  startedAt: number;
  elapsedMs: number;
  firstByteMs?: number;
  firstTokenMs?: number;
  chunkCount: number;
  partialText?: string;
  isColdStart?: boolean;
  modelLoaded?: boolean;
  loadedModelsCount?: number;
  otherLoadedCount?: number;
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
  deliveryStatus?: 'sent' | 'queued_offline' | 'failed_offline';
  origin?: RecordOrigin;
  retrievedSources?: BuddyContextSourceRef[];
  isError?: boolean;
  errorReason?: string;
  errorCategory?: AiModelErrorCategory;
  /** Privacy-safe metadata summary only (never prompts, replies, or API keys). */
  diagnosticSummary?: string;
  retryPromptText?: string;
}

export interface ChatFolder {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
}

export interface ChatTag {
  id: string;
  name: string;
  color?: string;
  createdAt: number;
  updatedAt: number;
}

export interface ChatThread {
  id: string;
  title: string;
  messages: ChatMessage[];
  createdAt: number;
  updatedAt: number;
  isStarred?: boolean;
  folderId?: string | null;
  tagIds?: string[];
  isArchived?: boolean;
  archivedAt?: number;
  origin?: RecordOrigin;
  isTitleEdited?: boolean;
  buddyAccess?: ResourceBuddyAccess;
  contentStatus?: ContentStatus;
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
  modelName?: string;
  content: string;
  timestamp: number;
  attachmentNames?: string[];
}

export interface ArchiveProject {
  id: string;
  name: string;
  description?: string;
  sourcePlatform?: ExternalAiPlatform;
  sourceProjectId?: string;
  sourceProjectName?: string;
  isSourceNameUnidentified?: boolean;
  isManuallyRenamed?: boolean;
  origin?: RecordOrigin;
  createdAt: number;
  updatedAt: number;
}

export interface ArchiveSourceProjectMeta {
  platform: ExternalAiPlatform;
  sourceProjectId?: string;
  sourceProjectName?: string;
  isNameUnidentified?: boolean;
  gizmoType?: string;
  detectedFrom?: string;
}

export interface ArchiveFolder {
  id: string;
  name: string;
  projectId?: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface ArchiveTag {
  id: string;
  name: string;
  color?: string;
  createdAt: number;
  updatedAt: number;
}

export type PreviewMediaDisplayMode = 'album' | 'captions';

export type BeautifyProvenance =
  | 'structured_source'
  | 'reconstructed_plaintext'
  | 'ai_assisted';

export interface ArchiveTableSourceRowMap {
  cells: string[];
  sourceLineIndices?: number[];
  sourceExcerpt?: string;
}

export interface ArchiveTableSourceMap {
  tableIndex: number;
  headers: string[];
  rows: ArchiveTableSourceRowMap[];
  confidence: 'high' | 'medium';
  method: 'markdown' | 'pipe' | 'tab' | 'ascii_box' | 'aligned_columns' | 'ai_inferred';
}

export interface ArchiveBeautifiedAiMeta {
  profileId: string;
  providerName: string;
  modelIdentifier: string;
  isLocalModel: boolean;
}

export interface ArchiveWordingAudit {
  preserved: boolean;
  similarity: number;
  note?: string;
}

export interface ArchiveBeautifiedTurn {
  key: string;
  sourceMessageId: string;
  isPrimaryTurnForSource: boolean;
  turnNumber: number;
  role: 'user' | 'assistant' | 'system';
  speakerName: string;
  modelName?: string;
  timestamp: number;
  content: string;
  attachmentNames?: string[];
  recoveredHeadingCount?: number;
  recoveredListCount?: number;
  recoveredQuoteCount?: number;
  recoveredTableCount?: number;
  recoveredCodeCount?: number;
  ambiguousParagraphCount?: number;
  ambiguousTableCount?: number;
  tableSourceMaps?: ArchiveTableSourceMap[];
  aiNotes?: string;
  wordingAudit?: ArchiveWordingAudit;
  isUncertain?: boolean;
}

export interface ArchiveBeautifiedStats {
  turnCount: number;
  headingsCount: number;
  listsCount: number;
  quotesCount: number;
  tablesCount: number;
  codeBlocksCount: number;
  ambiguousParagraphsPreserved: number;
  ambiguousTablesPreserved: number;
}

export interface ArchiveBeautifiedData {
  version: 1;
  createdAt: number;
  mode?: 'deterministic' | 'ai_assisted';
  provenance: BeautifyProvenance;
  sourceFormat: 'json' | 'txt' | 'seed';
  sourceVersionUsed: 'raw' | 'edited';
  hasUncertainFormatting: boolean;
  aiModelMeta?: ArchiveBeautifiedAiMeta;
  warnings?: string[];
  stats: ArchiveBeautifiedStats;
  turns: ArchiveBeautifiedTurn[];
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
  origin?: RecordOrigin;
  isStarred: boolean;
  isArchived?: boolean;
  archivedAt?: number;
  projectId?: string | null;
  folderId?: string | null;
  tagIds?: string[];
  sourceConversationId?: string;
  /**
   * Preserved original source-project metadata (kept intact even if the user later moves the conversation manually).
   */
  sourceProject?: ArchiveSourceProjectMeta;
  /**
   * Indicates whether the current projectId came from import, migration, or explicit manual assignment.
   */
  projectAssignmentOrigin?: 'imported' | 'migrated' | 'manual';
  /**
   * Preserved original JSON metadata from external exports (`raw_json`) for audit and safe recovery.
   */
  raw_json?: Record<string, unknown>;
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
   * Optional separately stored beautified reading representation.
   * Never overwrites rawMessages, editedMessages, raw_json, or permissions.
   */
  beautifiedData?: ArchiveBeautifiedData;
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
    buddyWholePermissions?: Record<string, boolean>;
    buddyMessagePermissions?: Record<string, Record<string, boolean>>;
  };
  contentStatus?: ContentStatus;
  contentStatusUpdatedAt?: number;
  userNotes?: string;
}

export type PreviewTemplateKind =
  | 'custom'
  | 'character_showcase'
  | 'worldbuilding_showcase'
  | 'story_showcase'
  | 'timeline_showcase'
  | 'if_timeline'
  | 'au_paro'
  | 'branching_story'
  | 'collab_oc'
  | 'standalone_story';

export type PreviewCanonKind =
  | 'main_canon'
  | 'if_timeline'
  | 'au'
  | 'paro'
  | 'branching_story'
  | 'collab_oc'
  | 'standalone'
  | 'custom';

export type ContentRelationKind = 'independent' | 'inherited' | 'shared';

export interface PreviewCustomSection {
  id: string;
  title: string;
  content: string;
}

export interface CreativeFragment {
  id: string;
  kind: 'character' | 'world' | 'other';
  name: string;
  summary: string;
  origin?: RecordOrigin;
  relationKind?: ContentRelationKind;
  sourcePreviewId?: string;
  sourcePreviewTitle?: string;
  sourceItemId?: string;
  sharedGroupId?: string;
}

export interface PreviewTextItem {
  id: string;
  text: string;
  origin?: RecordOrigin;
  relationKind?: ContentRelationKind;
  sourcePreviewId?: string;
  sourcePreviewTitle?: string;
  sourceItemId?: string;
  sharedGroupId?: string;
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
  createdAt?: number;
  origin?: RecordOrigin;
  userEditedFields?: Array<'conceptTitle' | 'conceptSummary'>;
  templateKind?: PreviewTemplateKind;
  canonKind?: PreviewCanonKind;
  sourcePreviewId?: string;
  sourcePreviewTitle?: string;
  customSections?: PreviewCustomSection[];
}

export type PersonalTemplateScope =
  | 'creative_canvas'
  | 'creative_canvas_element'
  | 'creative_preview';

export interface PersonalTemplateDoc {
  id: string;
  scope: PersonalTemplateScope;
  title: string;
  description?: string;
  /** Always true: user templates are local & private unless explicitly exported */
  isPrivateLocal: true;
  payloadJson: string;
  createdAt: number;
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
  /** Optional per-connection timeout overrides (falls back to safe local/remote defaults). */
  timeoutConfig?: AiTimeoutConfig;
  createdAt: number;
  origin?: RecordOrigin;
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
  id?: string;
  mimeType: string;
  fileName?: string;
  base64: string;
}

export type ExportScope = 'single' | 'selected' | 'category' | 'full';
export type ExportCategory =
  | 'canvas'
  | 'creative_canvas'
  | 'chat'
  | 'archive'
  | 'annotations'
  | 'preview'
  | 'ai_summaries'
  | 'versions'
  | 'references'
  | 'research_library'
  | 'journal'
  | 'personal_templates'
  | 'settings'
  | 'sync_queue';
export type ExportFormat = 'json' | 'txt' | 'zip' | 'csv' | 'md';
export type ImportConflictStrategy = 'merge' | 'skip' | 'replace';

// ---------------------------------------------------------------------------
// Offline-First Sync, Queue & Storage Health Models
// ---------------------------------------------------------------------------

export type SyncState =
  | 'saved_locally'
  | 'syncing'
  | 'synced'
  | 'sync_failed'
  | 'offline';

export type SyncEntityType =
  | 'messy_space'
  | 'canvas_item'
  | 'creative_canvas'
  | 'chat_thread'
  | 'archive_record'
  | 'creative_preview'
  | 'ai_summary'
  | 'creative_version'
  | 'source_reference'
  | 'research_record'
  | 'journal_entry'
  | 'message_annotation';

export interface SyncQueueEntry {
  id: string;
  entityType: SyncEntityType;
  entityId: string;
  operation: 'upsert' | 'delete';
  updatedAt: number;
  attempts: number;
  lastError?: string;
}

export interface SyncServiceConfig {
  enabled: boolean;
  endpointUrl: string;
  authTokenSecret?: string;
  hasAuthTokenConfigured: boolean;
  autoSyncOnReconnect: boolean;
  lastSyncedAt?: number;
  lastSyncError?: string;
}

export interface SyncConflictItem {
  id: string;
  entityType: SyncEntityType;
  entityId: string;
  title: string;
  localUpdatedAt: number;
  remoteUpdatedAt: number;
  localSnapshot: unknown;
  remoteSnapshot: unknown;
}

export interface StorageHealthInfo {
  usedBytes: number;
  quotaBytes: number;
  usageRatio: number;
  isLowSpace: boolean;
  persisted?: boolean;
}

// ---------------------------------------------------------------------------
// Creative Canvas Data Model (Infinite Canvas, Portable & Offline-First)
// ---------------------------------------------------------------------------

export type CreativeCanvasBackground =
  | 'plain_white'
  | 'warm_paper'
  | 'dotted'
  | 'grid'
  | 'lined'
  | 'dark'
  | 'transparent';

export type CreativeCanvasTool =
  | 'select'
  | 'hand'
  | 'pen'
  | 'pencil'
  | 'highlighter'
  | 'eraser'
  | 'sticky'
  | 'text'
  | 'rect'
  | 'ellipse'
  | 'diamond'
  | 'frame'
  | 'line'
  | 'arrow'
  | 'connector';

export interface CreativeCanvasViewport {
  x: number;
  y: number;
  zoom: number;
}

export interface CreativeCanvasStrokePoint {
  x: number;
  y: number;
  pressure?: number;
}

export interface CreativeCanvasStroke {
  id: string;
  tool: 'pen' | 'pencil' | 'highlighter';
  color: string;
  width: number;
  opacity: number;
  points: CreativeCanvasStrokePoint[];
  zIndex: number;
  groupId?: string;
  rotation?: number;
  locked?: boolean;
}

export type CanvasElementPresetKind =
  | 'character_dialogue_memo'
  | 'scenario_memo'
  | 'character_interaction_notes'
  | 'character_card'
  | 'story_branch'
  | 'reference_card'
  | 'general_note';

export type CreativeCanvasElementKind =
  | 'sticky_note'
  | 'text_box'
  | 'image'
  | 'file'
  | 'shape'
  | 'frame'
  | 'linked_material';

export type CreativeCanvasShapeType =
  | 'rectangle'
  | 'rounded_rect'
  | 'square'
  | 'circle'
  | 'ellipse'
  | 'triangle'
  | 'right_triangle'
  | 'diamond'
  | 'pentagon'
  | 'hexagon'
  | 'octagon'
  | 'line_straight'
  | 'line_dashed'
  | 'line_dotted'
  | 'arrow_single'
  | 'arrow_double'
  | 'arrow_curved'
  | 'star_5'
  | 'star_6'
  | 'star_8'
  | 'heart'
  | 'speech_bubble'
  | 'cloud'
  | 'lightning'
  | 'cross_plus'
  | 'bracket_left'
  | 'bracket_right'
  | 'trapezoid'
  | 'parallelogram'
  | 'cylinder'
  | 'arch'
  | 'crescent';

export type CreativeCanvasShapeStyleMode = 'filled_outline' | 'filled' | 'outline';

export type CreativeCanvasTextAlign = 'left' | 'center' | 'right';

export type CreativeCanvasImageMask = 'rectangle' | 'rounded_rect' | 'circle';

export interface CreativeCanvasImageCrop {
  /** Normalized [0..1] crop coordinates relative to original uncropped image */
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface CreativeCanvasElement {
  id: string;
  kind: CreativeCanvasElementKind;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  zIndex: number;
  groupId?: string;
  locked?: boolean;
  opacity?: number;
  fillOpacity?: number;
  shapeStyleMode?: CreativeCanvasShapeStyleMode;
  flipX?: boolean;
  flipY?: boolean;
  crop?: CreativeCanvasImageCrop;
  imageMask?: CreativeCanvasImageMask;
  title?: string;
  text?: string;
  fontSize?: number;
  textColor?: string;
  backgroundColor?: string;
  borderColor?: string;
  strokeWidth?: number;
  textAlign?: CreativeCanvasTextAlign;
  shapeType?: CreativeCanvasShapeType;
  /**
   * References original Messy Space item by ID (removing canvas item never deletes original).
   */
  linkedCanvasItemId?: string;
  sourceCopyFromItemId?: string;
  url?: string;
  fileName?: string;
  mimeType?: string;
  fileSize?: number;
  blob?: Blob;
  textPreview?: string;
  createdAt?: number;
  updatedAt?: number;
}

export interface CreativeCanvasConnection {
  id: string;
  kind: 'line' | 'arrow' | 'connector';
  fromElementId?: string;
  toElementId?: string;
  startPoint: { x: number; y: number };
  endPoint: { x: number; y: number };
  color: string;
  strokeWidth: number;
  label?: string;
  zIndex: number;
  locked?: boolean;
}

export interface CreativeCanvasDoc {
  id: string;
  title: string;
  background: CreativeCanvasBackground;
  backgroundColor?: string;
  viewport: CreativeCanvasViewport;
  elements: CreativeCanvasElement[];
  strokes: CreativeCanvasStroke[];
  connections: CreativeCanvasConnection[];
  createdAt: number;
  updatedAt: number;
  isArchived?: boolean;
  archivedAt?: number;
  origin?: RecordOrigin;
  buddyAccess?: ResourceBuddyAccess;
  contentStatus?: ContentStatus;
  contentStatusUpdatedAt?: number;
}

export type SerializedCreativeCanvasElement = Omit<CreativeCanvasElement, 'blob'> & {
  hasBinaryBlob?: boolean;
  blobAssetKey?: string;
};

export interface SerializedCreativeCanvasDoc
  extends Omit<CreativeCanvasDoc, 'elements'> {
  elements: SerializedCreativeCanvasElement[];
}

export type CreativeCanvasExportArea =
  | 'all'
  | 'visible'
  | 'selected'
  | 'selected_frame'
  | 'custom';

export type CreativeCanvasExportFormat =
  | 'png'
  | 'jpeg'
  | 'webp'
  | 'svg'
  | 'pdf'
  | 'json';

export type SummarySourceKind =
  | 'canvas_note'
  | 'canvas_document'
  | 'canvas_image'
  | 'creative_canvas'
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

export interface BackupManifestCategorySummary {
  category: ExportCategory;
  recordCount: number;
  blobCount?: number;
  included: boolean;
}

export interface BackupManifest {
  schemaId: 'messy-inspiration-backup';
  schemaVersion: number;
  exportVersion?: number;
  appName: 'Messy Inspiration';
  appVersion: string;
  createdAt: string;
  /** Informational only — never scopes export or restore. */
  sourceWorkspaceMode?: WorkspaceMode;
  scope: ExportScope;
  includedCategories: ExportCategory[];
  excludedCategories: ExportCategory[];
  counts: Record<string, number>;
  attachmentCount?: number;
  categorySummaries: BackupManifestCategorySummary[];
  includesSecrets: boolean;
  redactedSecretsCount: number;
  excludedRuntimeArtifacts: string[];
}

export interface SerializedSyncServiceConfig
  extends Omit<SyncServiceConfig, 'authTokenSecret'> {
  /** Included ONLY when user explicitly opts in to exporting credentials. */
  authTokenSecret?: string;
}

export interface SerializedAiConnectionProfile
  extends Omit<AiConnectionProfile, 'apiKeySecret'> {
  /** Included ONLY when user explicitly opts in to exporting credentials. */
  apiKeySecret?: string;
}

export interface WorkspaceExportBundle {
  schemaId?: 'messy-inspiration-backup';
  exportVersion: number;
  exportedAt: string;
  appName: 'Messy Inspiration';
  appVersion?: string;
  manifest?: BackupManifest;
  scope: ExportScope;
  categories: ExportCategory[];
  messySpaces?: MessySpaceDoc[];
  canvasItems: Array<Omit<CanvasItem, 'blob'> & { hasBinaryBlob: boolean; blobAssetKey?: string }>;
  chatThreads: Array<{
    id: string;
    title: string;
    createdAt: number;
    updatedAt: number;
    origin?: RecordOrigin;
    contentStatus?: ContentStatus;
    buddyAccess?: ResourceBuddyAccess;
    isStarred?: boolean;
    folderId?: string | null;
    tagIds?: string[];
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
  chatFolders?: ChatFolder[];
  chatTags?: ChatTag[];
  archiveRecords: ArchiveRecord[];
  archiveProjects?: ArchiveProject[];
  archiveFolders?: ArchiveFolder[];
  archiveTags?: ArchiveTag[];
  creativeCanvases?: SerializedCreativeCanvasDoc[];
  creativePreviews?: CreativePreviewData[];
  creativePreview?: CreativePreviewData;
  personalTemplates?: PersonalTemplateDoc[];
  aiSummaries?: AiSummaryRecord[];
  creativeVersions?: CreativeVersionSnapshot[];
  sourceReferences?: Array<
    Omit<SourceReferenceRecord, 'imageBlob'> & {
      hasBinaryBlob?: boolean;
      blobAssetKey?: string;
    }
  >;
  researchRecords?: Array<
    Omit<ResearchRecord, 'attachmentBlob'> & {
      hasBinaryBlob?: boolean;
      blobAssetKey?: string;
    }
  >;
  referenceAssets?: Array<
    Omit<ReferenceAssetRecord, 'blob' | 'thumbnailBlob'> & {
      hasBinaryBlob?: boolean;
      blobAssetKey?: string;
      hasThumbnailBlob?: boolean;
      thumbnailAssetKey?: string;
    }
  >;
  journalEntries?: CreativeJournalEntry[];
  messageAnnotations?: MessageAnnotation[];
  aiConnections?: SerializedAiConnectionProfile[];
  aiFeatureRouting?: AiFeatureRouting[];
  appearance?: AppearanceMode;
  appLanguage?: AppLanguage;
  previewMediaMode?: PreviewMediaDisplayMode;
  versionHistoryConfig?: VersionHistoryConfig;
  legalNoticeState?: LegalNoticeState;
  syncServiceConfig?: SerializedSyncServiceConfig;
  syncConflicts?: SyncConflictItem[];
  syncQueue?: SyncQueueEntry[];
  /** Informational only — restore never switches the user's active mode. */
  workspaceMode?: WorkspaceMode;
  /** Compact migration history stored under appMeta key `migration_batches`. */
  migrationBatches?: MigrationBatchRecord[];
  /**
   * Included in JSON full backups so images & documents survive export/import.
   */
  blobs?: Record<string, SerializedBlobPayload>;
}

// ---------------------------------------------------------------------------
// Anti-AI Mode Exclusive Features (100% manual & offline-capable)
// ---------------------------------------------------------------------------

export type VersionTargetKind =
  | 'creative_preview'
  | 'messy_space_note'
  | 'creative_canvas'
  | 'custom_text';

export interface CreativeVersionSnapshot {
  id: string;
  title: string;
  changeDescription: string;
  targetKind: VersionTargetKind;
  targetId: string;
  targetTitle: string;
  snapshotType: 'manual' | 'auto' | 'pre_restore_backup';
  /** Plain-text canonical representation used for clean line/word diffing & reading */
  plainTextSnapshot: string;
  /** Structured payload enabling lossless restore of Creative Preview, Messy Space item, or Creative Canvas metadata/elements */
  structuredPayload?: string;
  createdAt: number;
}

export interface VersionHistoryConfig {
  autoSnapshotEnabled: boolean;
  triggerMode: 'interval' | 'on_significant_edit';
  intervalMinutes: number;
  maxAutoSnapshots: number;
}

export type ReferenceType =
  | 'photograph'
  | 'image'
  | 'illustration'
  | 'article'
  | 'book'
  | 'document'
  | 'website'
  | 'video'
  | 'other';

export type ReferenceCopyrightStatus =
  | 'unknown'
  | 'public_domain'
  | 'copyrighted'
  | 'creative_commons'
  | 'needs_verification';

export type ReferenceUsagePermission =
  | 'personal_reference_only'
  | 'personal_use'
  | 'educational_use'
  | 'licensed_use'
  | 'permission_required'
  | 'restricted'
  | 'unknown';

export type ReferenceCommercialUse =
  | 'allowed'
  | 'not_allowed'
  | 'requires_permission'
  | 'unknown';

export type ReferenceAttributionRequirement =
  | 'required'
  | 'not_required'
  | 'unknown';

export type ReferenceLinkStatus =
  | 'not_checked'
  | 'available'
  | 'unavailable'
  | 'redirected'
  | 'check_failed';

export interface SourceReferenceRecord {
  id: string;
  title: string;
  sourceUrl: string;
  creator: string;
  publisherOrPlatform: string;
  publicationDate: string;
  dateAdded: number;
  updatedAt: number;
  category: string;
  referenceType: ReferenceType;
  imageBlob?: Blob;
  imageFileName?: string;
  imageMimeType?: string;
  /** Content-addressed shared asset ID (SHA-256) stored in `referenceAssets` without duplicating originals. */
  assetId?: string;
  /** Original file SHA-256 hash used for duplicate detection. */
  contentHash?: string;
  fileSize?: number;
  folderName?: string;
  /** True when user removed the record reference while keeping the local asset in `referenceAssets`. */
  detachedFromFile?: boolean;
  /** Soft-delete Trash state persisted across refreshes. */
  isDeleted?: boolean;
  deletedAt?: number;
  notes: string;
  tags: string[];
  copyrightStatus: ReferenceCopyrightStatus;
  usagePermission: ReferenceUsagePermission;
  commercialUse: ReferenceCommercialUse;
  attribution: ReferenceAttributionRequirement;
  rightsNotes: string;
  linkStatus: ReferenceLinkStatus;
  linkCheckedAt?: number;
  linkStatusDetail?: string;
  /** Full folder hierarchy segments (Q6); `folderName` holds readable relative path label. */
  folderPath?: string[];
  /** Optional link to a corresponding AI Research Library record ID when copied/migrated. */
  linkedResearchRecordId?: string;
  /** Additive provenance metadata for copied/migrated records (Q4 keeps original timestamps separate). */
  migrationProvenance?: MigrationProvenance;
  /** Unmapped non-AI fields preserved separately from user notes (Q2, Q3 strictly excludes AI fields). */
  migratedExtras?: SourceReferenceMigratedExtras;
  linkedMessyItemIds: string[];
  linkedCanvasIds: string[];
}

/**
 * Shared content-addressed local binary asset store (`referenceAssets`).
 * Original files are NEVER compressed, resized, or altered.
 */
export interface ReferenceAssetRecord {
  id: string;
  hash: string;
  blob: Blob;
  thumbnailBlob?: Blob;
  mimeType: string;
  fileName: string;
  size: number;
  width?: number;
  height?: number;
  createdAt: number;
}

// ---------------------------------------------------------------------------
// AI Mode Research Library (distinct from Anti-AI Source & Reference Tracker)
// ---------------------------------------------------------------------------

export type ResearchVerificationStatus =
  | 'unverified'
  | 'needs_review'
  | 'verified_by_user'
  | 'disputed';

export type ResearchEvidenceStrength =
  | 'strong_supporting'
  | 'well_supported'
  | 'tentative'
  | 'unverified'
  | 'conflicting'
  | 'insufficient_information';

export type ResearchCopyrightAssessmentLabel =
  | 'license_identified'
  | 'public_domain_needs_verification'
  | 'permission_or_attribution_required'
  | 'potential_restrictions'
  | 'license_unknown';

export type ResearchSourceOriginKind =
  | 'user_import'
  | 'manual_url'
  | 'manual_entry'
  | 'ai_assisted_note';

export interface ResearchAiEvaluation {
  reliabilityLabel: ResearchEvidenceStrength;
  sourceNature?: 'primary' | 'secondary' | 'tertiary' | 'unknown';
  summary: string;
  credibilityNotes: string;
  relevanceNotes?: string;
  conflictsOrCaveats?: string;
  missingAttribution?: string;
  /** Strictly separates verified facts, AI interpretation, and unknowns. */
  verifiedFacts?: string[];
  aiInterpretations?: string[];
  unknowns?: string[];
  modelLabel: string;
  providerName?: string;
  evaluatedAt: number;
  questionUsed?: string;
}

export interface ResearchCopyrightAssessment {
  label: ResearchCopyrightAssessmentLabel;
  summary: string;
  explicitLicenseStatement?: string;
  attributionNotes?: string;
  restrictionWarnings?: string;
  modelLabel: string;
  evaluatedAt: number;
}

/**
 * Granular opt-in Buddy permissions per Research Library record.
 * Every category defaults to false (strict opt-in).
 */
export interface ResearchBuddyAccess {
  allowRecord: boolean;
  allowDocuments: boolean;
  allowImages: boolean;
  allowNotes: boolean;
  allowAiEvaluations: boolean;
  buddyOverrides?: Record<
    string,
    Partial<Omit<ResearchBuddyAccess, 'buddyOverrides'>>
  >;
}

export interface ResearchRecord {
  id: string;
  title: string;
  sourceUrl: string;
  sourceName: string;
  sourceType: ReferenceType;
  publicationDate: string;
  periodDescribed: string;
  authorOrCreator: string;
  regionContext: string;
  subject: string;
  category: string;
  folderName?: string;
  tags: string[];
  userNotes: string;
  /** Immutable original user-imported content (text/excerpt/metadata). Never overwritten by AI. */
  originalContent: string;
  sourceOriginKind: ResearchSourceOriginKind;
  attachmentBlob?: Blob;
  attachmentFileName?: string;
  attachmentMimeType?: string;
  attachmentSize?: number;
  assetId?: string;
  contentHash?: string;
  copyrightStatus: ReferenceCopyrightStatus;
  licenseDetails: string;
  attributionText: string;
  usagePermission: ReferenceUsagePermission;
  verificationStatus: ResearchVerificationStatus;
  evidenceStrength: ResearchEvidenceStrength;
  aiEvaluation?: ResearchAiEvaluation;
  aiCopyrightAssessment?: ResearchCopyrightAssessment;
  relatedRecordIds: string[];
  linkedMessyItemIds: string[];
  linkedCanvasIds: string[];
  buddyAccess: ResearchBuddyAccess;
  dateAdded: number;
  updatedAt: number;
  isDeleted?: boolean;
  deletedAt?: number;
  /** Full folder hierarchy segments (Q6); `folderName` holds readable relative path label. */
  folderPath?: string[];
  /** Additive provenance metadata for copied/migrated records (Q4 keeps original timestamps separate). */
  migrationProvenance?: MigrationProvenance;
  /** Unmapped Tracker fields preserved separately from user notes (Q2). */
  migratedExtras?: ResearchMigratedExtras;
  /** Optional reference to an existing SourceReferenceRecord ID if linked/copied from Tracker. */
  linkedSourceReferenceId?: string;
}

// ---------------------------------------------------------------------------
// Cross-Workspace Migration Provenance, Extras & Option B Rollback Metadata
// ---------------------------------------------------------------------------

export type MigrationDirection =
  | 'tracker_to_research'
  | 'research_to_tracker';

export type MigrationSourceWorkspace =
  | 'source_reference_tracker'
  | 'research_library';

export type MigrationExtraPrimitive = string | number | boolean | string[];

export interface MigrationProvenance {
  batchId: string;
  sourceWorkspace: MigrationSourceWorkspace;
  sourceRecordId: string;
  direction: MigrationDirection;
  /** Timestamp of migration action — kept strictly separate from original `dateAdded`/`updatedAt` (Q4). */
  migratedAt: number;
  sourceContentDigest?: string;
  originalDateAdded?: number;
  originalUpdatedAt?: number;
  migratedInMode?: WorkspaceMode;
  unmappedFieldCount?: number;
  schemaVersion?: number;
}

/**
 * Non-AI fields preserved when migrating Research Library -> Source & Reference Tracker (Q2).
 * Per Q3, `aiEvaluation`, `aiCopyrightAssessment`, and `buddyAccess` MUST NEVER appear here.
 */
export interface SourceReferenceMigratedExtras {
  periodDescribed?: string;
  regionContext?: string;
  subject?: string;
  originalContent?: string;
  licenseDetails?: string;
  attributionText?: string;
  verificationStatus?: ResearchVerificationStatus;
  evidenceStrength?: ResearchEvidenceStrength;
  sourceOriginKind?: ResearchSourceOriginKind;
  relatedRecordIds?: string[];
  extraFields?: Record<string, MigrationExtraPrimitive>;
}

/**
 * Unmapped Source & Reference Tracker fields preserved when migrating to Research Library (Q2).
 */
export interface ResearchMigratedExtras {
  commercialUse?: ReferenceCommercialUse;
  attribution?: ReferenceAttributionRequirement;
  linkStatus?: ReferenceLinkStatus;
  linkCheckedAt?: number;
  linkStatusDetail?: string;
  detachedFromFile?: boolean;
  extraFields?: Record<string, MigrationExtraPrimitive>;
}

/**
 * Compact snapshot value map for Rollback Option B.
 * Stores overwritten primitive/string-array text and metadata values only (never attachment Blobs).
 */
export type MigrationOverwriteFieldMap = Record<
  string,
  string | number | boolean | string[] | null
>;

/**
 * Compact Rollback Option B snapshot recorded ONLY when a migration explicitly
 * updates a pre-existing destination record.
 */
export interface MigrationOverwriteSnapshot {
  snapshotVersion: 1;
  targetRecordId: string;
  targetWorkspace: MigrationSourceWorkspace;
  capturedAt: number;
  /** Destination record's `updatedAt` prior to the migration overwrite (used for edit detection). */
  baseUpdatedAt: number;
  /** Deterministic content digest of overwritten destination fields right before migration. */
  baseContentDigest: string;
  /** ONLY fields that were actually overwritten by the migration (no Blobs). */
  overwrittenFields: MigrationOverwriteFieldMap;
  /** Keys that previously existed on the destination record (keys absent here were originally undefined). */
  hadOriginalFieldKeys: string[];
  /** Verified UTF-8 serialized byte size of `overwrittenFields` (capped for storage safety). */
  byteSize: number;
}

export type MigrationBatchAction = 'created' | 'updated' | 'skipped' | 'failed';

export type MigrationBatchStatus =
  | 'completed'
  | 'partial'
  | 'rolled_back'
  | 'partially_rolled_back';

export interface MigrationBatchItem {
  sourceRecordId: string;
  destinationRecordId: string;
  direction: MigrationDirection;
  action: MigrationBatchAction;
  sourceContentDigest?: string;
  destinationContentDigestAtMigration?: string;
  destinationUpdatedAtAtMigration?: number;
  sharedAssetId?: string;
  errorMessage?: string;
  /** Present only when `action === 'updated'` and Option B captured overwritten fields. */
  overwriteSnapshot?: MigrationOverwriteSnapshot;
}

/**
 * Compact migration history entry retained in `appMeta` key `migration_batches`
 * until explicitly cleared by the user (Q8).
 */
export interface MigrationBatchRecord {
  id: string;
  direction: MigrationDirection;
  createdAt: number;
  completedAt?: number;
  createdInMode: WorkspaceMode;
  status: MigrationBatchStatus;
  flattenFolders?: boolean;
  sourceCount: number;
  createdCount: number;
  updatedCount: number;
  skippedCount: number;
  failedCount: number;
  items: MigrationBatchItem[];
  rolledBackAt?: number;
  rollbackItemCount?: number;
}

export type JournalCategory =
  | 'initial_idea'
  | 'creative_decision'
  | 'research_notes'
  | 'experiment'
  | 'revision_notes'
  | 'creative_block'
  | 'abandoned_idea'
  | 'recovered_idea'
  | 'personal_reflection'
  | 'other';

export interface CreativeJournalEntry {
  id: string;
  title: string;
  entryTimestamp: number;
  createdAt: number;
  updatedAt: number;
  category?: JournalCategory;
  tags: string[];
  body: string;
  isPinned: boolean;
  linkedMessyItemIds: string[];
  linkedCanvasIds: string[];
  linkedVersionIds: string[];
  linkedReferenceIds: string[];
}

export type LegalNoticeDocId = 'privacy' | 'terms' | 'data_backup';

export interface LegalNoticeState {
  noticeVersion: string;
  welcomeDismissedAt?: number;
  externalAiConsentAt?: number;
  remoteSyncConsentAt?: number;
}
