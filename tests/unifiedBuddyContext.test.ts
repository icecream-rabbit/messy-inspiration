import fs from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_BUDDY_ID,
  getAuthorisedWorkspaceCounts,
  isAnnotationAuthorisedForBuddy,
  isArchiveMessageAuthorisedForBuddy,
  isCanvasItemAuthorisedForBuddy,
  isCreativeCanvasAuthorisedForBuddy,
  retrieveAuthorisedBuddyContext,
} from '../src/services/buddyContextService';
import { generateBuddyResponse } from '../src/services/aiBuddyService';
import { collectSelectableSummarySources } from '../src/services/aiSummaryService';
import { setRuntimeWorkspaceMode } from '../src/services/workspaceMode';
import {
  AiConnectionProfile,
  AiFeatureRouting,
  ArchiveRecord,
  CanvasItem,
  ChatThread,
  CreativeCanvasDoc,
  MessageAnnotation,
  MessySpaceDoc,
} from '../src/types/models';

let passed = 0;
let failed = 0;
const asyncQueue: Array<{ name: string; fn: () => Promise<void> }> = [];

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(`Assertion failed: ${message}`);
  }
}

function assertEqual<T>(actual: T, expected: T, message: string): void {
  if (actual !== expected) {
    throw new Error(
      `${message}\n  Expected: ${JSON.stringify(expected)}\n  Actual:   ${JSON.stringify(actual)}`
    );
  }
}

function test(name: string, fn: () => void): void {
  try {
    setRuntimeWorkspaceMode('ai');
    fn();
    passed++;
    console.log(`PASS: ${name}`);
  } catch (err) {
    failed++;
    console.error(`FAIL: ${name}`);
    console.error(err instanceof Error ? err.stack ?? err.message : String(err));
  }
}

function testAsync(name: string, fn: () => Promise<void>): void {
  asyncQueue.push({ name, fn });
}

function makeSpace(id = 'space_main', title = 'World Lab'): MessySpaceDoc {
  return {
    id,
    title,
    createdAt: 1000,
    updatedAt: 1000,
    origin: 'user',
  };
}

function makeCanvasItem(
  partial: Partial<CanvasItem> & Pick<CanvasItem, 'id' | 'title' | 'content'>
): CanvasItem {
  return {
    spaceId: 'space_main',
    origin: 'user',
    type: 'note',
    tone: 'paper',
    x: 100,
    y: 100,
    width: 240,
    height: 180,
    zIndex: 1,
    createdAt: 1000,
    updatedAt: 1000,
    ...partial,
  };
}

function makeCreativeCanvas(
  partial: Partial<CreativeCanvasDoc> & Pick<CreativeCanvasDoc, 'id' | 'title'>
): CreativeCanvasDoc {
  return {
    origin: 'user',
    background: 'plain_white',
    viewport: { x: 0, y: 0, zoom: 1 },
    elements: [],
    strokes: [],
    connections: [],
    createdAt: 1000,
    updatedAt: 1000,
    ...partial,
  };
}

function makeArchiveRecord(
  partial: Partial<ArchiveRecord> & Pick<ArchiveRecord, 'id' | 'title' | 'rawMessages'>
): ArchiveRecord {
  return {
    schemaVersion: 2,
    origin: 'imported',
    isStarred: false,
    sourcePlatform: 'chatgpt',
    originalFormat: 'json',
    providerMeta: {
      category: 'commercial_api',
      providerName: 'ChatGPT',
      modelLabel: 'ChatGPT Export',
    },
    readPermissions: {},
    createdAt: 1000,
    updatedAt: 1000,
    ...partial,
  };
}

const DEFAULT_ROUTING: AiFeatureRouting[] = [
  {
    slot: 'buddy_chat',
    label: 'Buddy Chat',
    description: '',
    assignedProfileId: null,
  },
];

const DEFAULT_PROFILES: AiConnectionProfile[] = [
  {
    id: 'buddy_alpha',
    origin: 'user',
    displayName: 'Story Critic Alpha',
    category: 'local_model',
    endpointUrl: '',
    modelIdentifier: 'local-alpha',
    hasApiKeyConfigured: false,
    status: 'prototype_unconnected',
    notes: '',
    createdAt: 1000,
  },
  {
    id: 'buddy_beta',
    origin: 'user',
    displayName: 'Lore Editor Beta',
    category: 'local_model',
    endpointUrl: '',
    modelIdentifier: 'local-beta',
    hasApiKeyConfigured: false,
    status: 'prototype_unconnected',
    notes: '',
    createdAt: 1000,
  },
];

// 1. Messy Space authorized item read + unrelated unauthorized exclusion
test('1. Messy Space reads explicitly authorized items and excludes unauthorized ones', () => {
  const space = makeSpace();
  const authorisedNote = makeCanvasItem({
    id: 'note_auth',
    title: 'Clockwork Harbor Lore',
    content: 'The Clockwork Harbor lighthouse runs on tide-wound brass gears.',
    buddyAccess: { allowAllBuddies: true },
  });
  const unauthNote = makeCanvasItem({
    id: 'note_secret',
    title: 'Clockwork Harbor Secret Vault',
    content: 'Private passcode inside Clockwork Harbor lighthouse.',
  });

  const result = retrieveAuthorisedBuddyContext({
    query: 'Clockwork Harbor lighthouse gears',
    messySpaces: [space],
    canvasItems: [authorisedNote, unauthNote],
  });

  assertEqual(result.blockedByAntiAiMode, false, 'Should not be blocked in AI mode');
  assertEqual(result.units.length, 1, 'Only 1 authorized Messy Space item retrieved');
  assertEqual(result.units[0].ref.sourceId, 'note_auth', 'Authorized item returned');
  assert(
    !result.systemContextBlock.includes('Secret Vault') &&
      !result.systemContextBlock.includes('Private passcode'),
    'Unauthorized note text must never appear in systemContextBlock'
  );
});

// 2. Creative Canvas authorized read + unauthorized linked Messy Space item isolation
test('2. Creative Canvas authorized read excludes linked unauthorized Messy Space items', () => {
  const privateMessyItem = makeCanvasItem({
    id: 'messy_private_link',
    title: 'Forbidden Diary Fragment',
    content: 'Secret motive of Mayor Vance inside Harbor District.',
    buddyAccess: { allowAllBuddies: false },
  });
  const authorisedCanvas = makeCreativeCanvas({
    id: 'cc_map',
    title: 'Harbor District Diagram',
    buddyAccess: { allowAllBuddies: true },
    elements: [
      {
        id: 'el_1',
        kind: 'text_box',
        title: 'Harbor District Node',
        text: 'Mayor Vance oversees the tidal sluice gates.',
        x: 40,
        y: 50,
        width: 200,
        height: 80,
        rotation: 0,
        zIndex: 1,
      },
      {
        id: 'el_linked_ref',
        kind: 'text_box',
        title: 'Linked Card',
        text: 'Harbor District reference card',
        linkedCanvasItemId: 'messy_private_link',
        x: 300,
        y: 50,
        width: 200,
        height: 80,
        rotation: 0,
        zIndex: 2,
      },
    ],
  });
  const unauthCanvas = makeCreativeCanvas({
    id: 'cc_unauth',
    title: 'Harbor District Unauthorised Board',
    buddyAccess: { allowAllBuddies: false },
    elements: [
      {
        id: 'el_u',
        kind: 'text_box',
        title: 'Hidden Plot',
        text: 'Harbor District secret ending',
        x: 10,
        y: 10,
        width: 120,
        height: 60,
        rotation: 0,
        zIndex: 1,
      },
    ],
  });

  const result = retrieveAuthorisedBuddyContext({
    query: 'Harbor District Mayor Vance',
    canvasItems: [privateMessyItem],
    creativeCanvases: [authorisedCanvas, unauthCanvas],
  });

  assertEqual(result.units.length, 1, 'Only authorized Creative Canvas returned');
  assertEqual(result.units[0].ref.sourceId, 'cc_map', 'Authorized canvas matched');
  assert(
    !result.systemContextBlock.includes('Forbidden Diary Fragment') &&
      !result.systemContextBlock.includes('secret ending'),
    'Linked unauthorized Messy item and unauthorized canvas must not leak'
  );
});

// 3. Archive conversation & External Import read + immutability of original metadata/transcript
test('3. External Import archive read preserves original rawMessages, raw_json, and sourceProject', () => {
  const rawJsonOriginal: Record<string, unknown> = {
    id: 'conv_orig',
    gizmo_id: 'g-p-botany',
  };
  const extImport = makeArchiveRecord({
    id: 'arch_ext',
    title: 'Botanical Guild Research',
    sourceProject: {
      sourceProjectId: 'g-p-botany',
      sourceProjectName: 'Greenhouse Saga',
      platform: 'chatgpt',
      detectedFrom: 'gizmo_id',
    },
    raw_json: rawJsonOriginal,
    rawMessages: [
      {
        id: 'm1',
        role: 'user',
        speakerName: 'Creator',
        content: 'Tell me about the Glass Conservatory flora.',
        timestamp: 1000,
      },
      {
        id: 'm2',
        role: 'assistant',
        speakerName: 'ChatGPT',
        content: 'The Glass Conservatory houses luminescent moon-ferns.',
        timestamp: 1100,
      },
    ],
    buddyAccess: {
      allowWholeConversation: true,
      messagePermissions: {},
    },
  });

  const result = retrieveAuthorisedBuddyContext({
    query: 'Glass Conservatory moon-ferns',
    archiveRecords: [extImport],
  });

  assertEqual(result.units.length, 1, 'Authorized external import retrieved');
  assertEqual(
    result.units[0].ref.sourceId,
    'arch_ext',
    'Retrieved source references External Import'
  );
  assert(
    result.systemContextBlock.includes('luminescent moon-ferns'),
    'Transcript content included when authorized'
  );
  assertEqual(
    extImport.raw_json,
    rawJsonOriginal,
    'Original raw_json remains completely untouched'
  );
  assertEqual(
    extImport.sourceProject?.sourceProjectName,
    'Greenhouse Saga',
    'Original sourceProject remains intact'
  );
});

// 4. Default deny & unrelated workspace isolation
test('4. Default deny blocks all items without explicit opt-in permission', () => {
  const note = makeCanvasItem({
    id: 'n_default',
    title: 'Unopted Obsidian Tower',
    content: 'Obsidian Tower stands in the north.',
  });
  const canvas = makeCreativeCanvas({
    id: 'c_default',
    title: 'Obsidian Tower Sketch',
    elements: [
      {
        id: 'e1',
        kind: 'text_box',
        text: 'Obsidian Tower floorplan',
        x: 0,
        y: 0,
        width: 100,
        height: 50,
        rotation: 0,
        zIndex: 1,
      },
    ],
  });
  const archive = makeArchiveRecord({
    id: 'a_default',
    title: 'Obsidian Tower Chat',
    rawMessages: [
      {
        id: 'am1',
        role: 'user',
        content: 'Notes on Obsidian Tower',
        timestamp: 1000,
      },
    ],
  });

  const result = retrieveAuthorisedBuddyContext({
    query: 'Obsidian Tower',
    canvasItems: [note],
    creativeCanvases: [canvas],
    archiveRecords: [archive],
  });

  assertEqual(result.units.length, 0, 'Zero unopted resources may be retrieved');
  assertEqual(result.counts.totalAuthorisedUnits, 0, 'Zero authorized count');
});

// 5. Per-message and per-Buddy granular permissions
test('5. Per-message and per-Buddy permissions isolate buddy_alpha from buddy_beta', () => {
  const alphaNote = makeCanvasItem({
    id: 'n_alpha_only',
    title: 'Cipher Rules',
    content: 'Cipher uses three rotating brass dials.',
    buddyAccess: {
      allowAllBuddies: false,
      buddyPermissions: { buddy_alpha: true, buddy_beta: false },
    },
  });

  const archivePerMsg = makeArchiveRecord({
    id: 'arch_granular',
    title: 'Mixed Secret & Public Lore',
    rawMessages: [
      {
        id: 'msg_public_alpha',
        role: 'user',
        content: 'The Cipher Gate opens at dawn.',
        timestamp: 1000,
      },
      {
        id: 'msg_private_all',
        role: 'assistant',
        content: 'Secret Cipher twist: the king destroyed the gate.',
        timestamp: 1100,
      },
    ],
    buddyAccess: {
      allowWholeConversation: false,
      messagePermissions: {},
      buddyMessagePermissions: {
        buddy_alpha: { msg_public_alpha: true, msg_private_all: false },
        buddy_beta: { msg_public_alpha: false, msg_private_all: false },
      },
    },
  });

  const alphaCtx = retrieveAuthorisedBuddyContext({
    buddyId: 'buddy_alpha',
    query: 'Cipher Gate rotating dials',
    canvasItems: [alphaNote],
    archiveRecords: [archivePerMsg],
  });
  const betaCtx = retrieveAuthorisedBuddyContext({
    buddyId: 'buddy_beta',
    query: 'Cipher Gate rotating dials',
    canvasItems: [alphaNote],
    archiveRecords: [archivePerMsg],
  });

  assertEqual(alphaCtx.units.length, 2, 'buddy_alpha reads both authorized items');
  assert(
    alphaCtx.systemContextBlock.includes('Cipher Gate opens at dawn') &&
      !alphaCtx.systemContextBlock.includes('king destroyed the gate'),
    'buddy_alpha reads only authorized msg_public_alpha, not msg_private_all'
  );
  assertEqual(betaCtx.units.length, 0, 'buddy_beta reads nothing');
  assertEqual(
    isArchiveMessageAuthorisedForBuddy(archivePerMsg, 'msg_public_alpha', 'buddy_alpha'),
    true,
    'Helper confirms msg_public_alpha allowed for buddy_alpha'
  );
  assertEqual(
    isArchiveMessageAuthorisedForBuddy(archivePerMsg, 'msg_public_alpha', 'buddy_beta'),
    false,
    'Helper confirms msg_public_alpha blocked for buddy_beta'
  );
});

// 6. Annotation retrieval alongside authorized parent message distinguishing original vs note
test('6. Annotations attach separately to authorized parent messages without mutating rawMessages', () => {
  const archive = makeArchiveRecord({
    id: 'arch_ann_ok',
    title: 'Chapter 1 Draft',
    rawMessages: [
      {
        id: 'm_ch1',
        role: 'assistant',
        content: 'Miriam arrived in Lisbon on Tuesday.',
        timestamp: 1000,
      },
    ],
    buddyAccess: {
      allowWholeConversation: false,
      messagePermissions: { m_ch1: true },
    },
  });

  const noteAnn: MessageAnnotation = {
    id: 'ann_ctx_1',
    targetKind: 'archive_message',
    containerId: 'arch_ann_ok',
    messageId: 'm_ch1',
    category: 'additional_context',
    content: 'In Lisbon, Miriam stayed at Aunt Clara’s bookstore.',
    contentStatus: 'current',
    visibilityMode: 'inherit',
    createdAt: 2000,
    updatedAt: 2000,
  };

  const result = retrieveAuthorisedBuddyContext({
    query: 'Miriam Lisbon Tuesday bookstore',
    archiveRecords: [archive],
    messageAnnotations: [noteAnn],
  });

  assertEqual(result.units.length, 1, 'Authorized archive unit retrieved');
  assertEqual(result.units[0].ref.matchedAnnotationCount, 1, '1 annotation counted');
  assert(
    result.systemContextBlock.includes('[ORIGINAL MESSAGE') &&
      result.systemContextBlock.includes('[USER ANNOTATION') &&
      result.systemContextBlock.includes('Aunt Clara’s bookstore'),
    'Original message and User Annotation are distinguished cleanly'
  );
  assertEqual(
    archive.rawMessages[0].content,
    'Miriam arrived in Lisbon on Tuesday.',
    'Original rawMessages content never mutated'
  );
});

// 7. Private and unauthorized custom annotations hidden even when parent is authorized; parent-unauth blocks inherit notes
test('7. Private, unauthorized custom, and unauth-parent annotations never leak', () => {
  const archive = makeArchiveRecord({
    id: 'arch_privacy_notes',
    title: 'Character Sheet Discussion',
    rawMessages: [
      {
        id: 'm_auth',
        role: 'user',
        content: 'Elena carries a silver compass.',
        timestamp: 1000,
      },
      {
        id: 'm_unauth',
        role: 'assistant',
        content: 'Unauthorised draft about Elena.',
        timestamp: 1100,
      },
    ],
    buddyAccess: {
      allowWholeConversation: false,
      messagePermissions: { m_auth: true, m_unauth: false },
    },
  });

  const privateAnn: MessageAnnotation = {
    id: 'ann_priv',
    targetKind: 'archive_message',
    containerId: 'arch_privacy_notes',
    messageId: 'm_auth',
    category: 'personal_note',
    content: 'PRIVATE REAL-LIFE DIARY: Never share with AI.',
    visibilityMode: 'private',
    createdAt: 2000,
    updatedAt: 2000,
  };
  const customBetaOnlyAnn: MessageAnnotation = {
    id: 'ann_custom_beta',
    targetKind: 'archive_message',
    containerId: 'arch_privacy_notes',
    messageId: 'm_auth',
    category: 'important',
    content: 'BETA-ONLY SECRET COMPASS LORE',
    visibilityMode: 'custom',
    buddyAccess: {
      allowAllBuddies: false,
      buddyPermissions: { buddy_beta: true, buddy_alpha: false },
    },
    createdAt: 2010,
    updatedAt: 2010,
  };
  const inheritOnUnauthParent: MessageAnnotation = {
    id: 'ann_unauth_parent',
    targetKind: 'archive_message',
    containerId: 'arch_privacy_notes',
    messageId: 'm_unauth',
    category: 'additional_context',
    content: 'SHOULD NOT LEAK BECAUSE PARENT UNAUTHORIZED',
    visibilityMode: 'inherit',
    createdAt: 2020,
    updatedAt: 2020,
  };

  const alphaCtx = retrieveAuthorisedBuddyContext({
    buddyId: 'buddy_alpha',
    query: 'Elena silver compass',
    archiveRecords: [archive],
    messageAnnotations: [privateAnn, customBetaOnlyAnn, inheritOnUnauthParent],
  });

  assert(
    alphaCtx.systemContextBlock.includes('silver compass'),
    'Authorized parent message included'
  );
  assert(
    !alphaCtx.systemContextBlock.includes('PRIVATE REAL-LIFE DIARY') &&
      !alphaCtx.systemContextBlock.includes('BETA-ONLY SECRET COMPASS LORE') &&
      !alphaCtx.systemContextBlock.includes('SHOULD NOT LEAK'),
    'Private, unauthorized custom, and unauth-parent annotations must not leak to buddy_alpha'
  );

  assertEqual(
    isAnnotationAuthorisedForBuddy(privateAnn, true, 'buddy_alpha'),
    false,
    'Private annotation always blocked even if parent authorized'
  );
  assertEqual(
    isAnnotationAuthorisedForBuddy(inheritOnUnauthParent, false, 'buddy_alpha'),
    false,
    'Inherit annotation blocked when parent unauthorized'
  );
  assertEqual(
    isAnnotationAuthorisedForBuddy(customBetaOnlyAnn, true, 'buddy_beta'),
    true,
    'Custom annotation allowed for explicitly listed buddy_beta when parent authorized'
  );
});

// 8 & 9. Outdated / Incorrect annotations & status conflicts in Retrieval + Mock Buddy response
testAsync(
  '8. Outdated/Incorrect scenario ("Florence Anderson is an archaeologist" -> "botanist in Chapter 2")',
  async () => {
    setRuntimeWorkspaceMode('ai');

    const outdatedArchive = makeArchiveRecord({
      id: 'arch_florence_old',
      title: 'Early Character Brainstorm',
      rawMessages: [
        {
          id: 'm_florence_old',
          role: 'assistant',
          content: 'Florence Anderson is an archaeologist exploring desert ruins.',
          timestamp: 1000,
        },
      ],
      buddyAccess: {
        allowWholeConversation: true,
        messagePermissions: {},
      },
    });

    const correctionAnn: MessageAnnotation = {
      id: 'ann_florence_outdated',
      targetKind: 'archive_message',
      containerId: 'arch_florence_old',
      messageId: 'm_florence_old',
      category: 'outdated',
      content: 'Outdated draft: Florence Anderson was changed to a botanist in Chapter 2.',
      contentStatus: 'outdated',
      visibilityMode: 'inherit',
      createdAt: 1500,
      updatedAt: 1500,
    };

    const currentNote = makeCanvasItem({
      id: 'note_florence_current',
      title: 'Florence Anderson Canon Profile',
      content: 'Florence Anderson is a botanist in Chapter 2 researching highland orchids.',
      contentStatus: 'current',
      buddyAccess: { allowAllBuddies: true },
    });

    const ctx = retrieveAuthorisedBuddyContext({
      query: 'What is Florence Anderson occupation?',
      canvasItems: [currentNote],
      archiveRecords: [outdatedArchive],
      messageAnnotations: [correctionAnn],
    });

    assertEqual(ctx.units.length, 2, 'Both authorized sources considered');
    assertEqual(
      ctx.units[0].ref.sourceId,
      'note_florence_current',
      'Current note must rank higher than outdated archive'
    );
    assert(
      ctx.conflictWarnings.length > 0 &&
        ctx.conflictWarnings.some((w) => w.includes('Outdated')),
      'Conflict warning generated for outdated claim'
    );

    const mockReply = await generateBuddyResponse({
      userText: 'Tell me about Florence Anderson profession.',
      attachments: [],
      history: [],
      canvasItems: [currentNote],
      archiveRecords: [outdatedArchive],
      messageAnnotations: [correctionAnn],
      routing: DEFAULT_ROUTING,
      profiles: DEFAULT_PROFILES,
      language: 'en',
    });

    assertEqual(mockReply.responseMode, 'mock', 'Uses Mock Mode without external AI key');
    assert(
      mockReply.content.includes('Status & Conflict Notice') &&
        mockReply.content.includes('botanist in Chapter 2'),
      'Mock Buddy reply explicitly flags outdated note and surfaces current botanist setting'
    );
    assert(
      mockReply.retrievedSources.some((s) => s.sourceId === 'note_florence_current'),
      'Returned retrievedSources records the retrieved workspace references'
    );
  }
);

// 10. Immediate permission revocation blocks retrieval and AI summary sources
test('9. Immediate revocation blocks Buddy retrieval and Summary selection', () => {
  const note = makeCanvasItem({
    id: 'note_revoke_test',
    title: 'Silver Comet Setting',
    content: 'The Silver Comet orbits every seventy years.',
    buddyAccess: { allowAllBuddies: true },
  });
  const canvas = makeCreativeCanvas({
    id: 'cc_revoke_test',
    title: 'Silver Comet Timeline',
    buddyAccess: { allowAllBuddies: true },
    elements: [
      {
        id: 'el_r',
        kind: 'text_box',
        text: 'Silver Comet perihelion event',
        x: 0,
        y: 0,
        width: 100,
        height: 50,
        rotation: 0,
        zIndex: 1,
      },
    ],
  });

  // Before revocation
  const beforeCtx = retrieveAuthorisedBuddyContext({
    query: 'Silver Comet',
    canvasItems: [note],
    creativeCanvases: [canvas],
  });
  const beforeSummary = collectSelectableSummarySources([note], [], [], 'en', {
    creativeCanvases: [canvas],
  });
  assertEqual(beforeCtx.units.length, 2, 'Both items retrievable before revocation');
  assertEqual(
    beforeSummary.filter((s) => s.isAuthorised).length,
    2,
    'Both items selectable in AI Summary before revocation'
  );

  // Revoke immediately
  const revokedNote: CanvasItem = {
    ...note,
    buddyAccess: { allowAllBuddies: false, buddyPermissions: {} },
  };
  const revokedCanvas: CreativeCanvasDoc = {
    ...canvas,
    buddyAccess: { allowAllBuddies: false, buddyPermissions: {} },
  };

  const afterCtx = retrieveAuthorisedBuddyContext({
    query: 'Silver Comet',
    canvasItems: [revokedNote],
    creativeCanvases: [revokedCanvas],
  });
  const afterSummary = collectSelectableSummarySources([revokedNote], [], [], 'en', {
    creativeCanvases: [revokedCanvas],
  });
  assertEqual(afterCtx.units.length, 0, 'Revoked items immediately blocked from Buddy retrieval');
  assertEqual(
    afterSummary.filter((s) => s.isAuthorised).length,
    0,
    'Revoked items immediately blocked from AI Summary'
  );
  assert(
    afterSummary.every((s) => !s.isAuthorised && s.excerptText === ''),
    'Locked AI Summary entries expose zero excerptText after revocation'
  );
  assertEqual(
    revokedNote.content,
    'The Silver Comet orbits every seventy years.',
    'Original note content preserved after revocation'
  );
});

// 11. Anti-AI Mode blocks context retrieval & summary collection while preserving stored metadata
test('10. Anti-AI Mode physically blocks Buddy retrieval and summaries without wiping metadata', () => {
  const note = makeCanvasItem({
    id: 'note_anti_ai',
    title: 'Moonlight Abbey',
    content: 'Moonlight Abbey bells chime underwater.',
    contentStatus: 'needs_review',
    buddyAccess: { allowAllBuddies: true },
  });
  const canvas = makeCreativeCanvas({
    id: 'cc_anti_ai',
    title: 'Abbey Map',
    contentStatus: 'current',
    buddyAccess: { allowAllBuddies: true },
    elements: [
      {
        id: 'e_aa',
        kind: 'text_box',
        text: 'Moonlight Abbey nave',
        x: 0,
        y: 0,
        width: 120,
        height: 60,
        rotation: 0,
        zIndex: 1,
      },
    ],
  });

  setRuntimeWorkspaceMode('anti_ai');

  const blockedCtx = retrieveAuthorisedBuddyContext({
    query: 'Moonlight Abbey',
    canvasItems: [note],
    creativeCanvases: [canvas],
  });
  const blockedSummary = collectSelectableSummarySources([note], [], [], 'en', {
    creativeCanvases: [canvas],
  });
  const countsInAntiAi = getAuthorisedWorkspaceCounts({
    canvasItems: [note],
    creativeCanvases: [canvas],
  });

  assertEqual(blockedCtx.blockedByAntiAiMode, true, 'Context retrieval reports Anti-AI block');
  assertEqual(blockedCtx.units.length, 0, 'Zero units retrieved in Anti-AI mode');
  assertEqual(blockedSummary.length, 0, 'Zero summary sources collected in Anti-AI mode');
  assertEqual(countsInAntiAi.totalAuthorisedUnits, 0, 'Counts zero in Anti-AI mode');
  assertEqual(
    isCanvasItemAuthorisedForBuddy(note, DEFAULT_BUDDY_ID),
    false,
    'Helper returns false under Anti-AI runtime guard'
  );
  assertEqual(
    isCreativeCanvasAuthorisedForBuddy(canvas, DEFAULT_BUDDY_ID),
    false,
    'Creative Canvas helper returns false under Anti-AI runtime guard'
  );

  // Switch back to AI mode -> stored permissions & statuses remain intact
  setRuntimeWorkspaceMode('ai');
  const restoredCtx = retrieveAuthorisedBuddyContext({
    query: 'Moonlight Abbey',
    canvasItems: [note],
    creativeCanvases: [canvas],
  });
  assertEqual(restoredCtx.units.length, 2, 'Stored permissions preserved across Anti-AI toggle');
  assertEqual(note.contentStatus, 'needs_review', 'Stored contentStatus preserved');
});

// 12. Never auto-promotes newer outdated items & collects active thread annotations cleanly
testAsync(
  '11. Never auto-promotes newer items & handles active-thread private vs public annotations',
  async () => {
    setRuntimeWorkspaceMode('ai');
    const thread: ChatThread = {
      id: 'th_active',
      origin: 'user',
      title: 'Chapter Review',
      messages: [
        {
          id: 'tm_1',
          origin: 'user',
          role: 'user',
          content: 'Arthur lives in Old Mill.',
          createdAt: 1000,
        },
      ],
      createdAt: 1000,
      updatedAt: 1000,
    };

    const outdatedActiveAnn: MessageAnnotation = {
      id: 'ann_active_outdated',
      targetKind: 'chat_message',
      containerId: 'th_active',
      messageId: 'tm_1',
      category: 'incorrect',
      content: 'Incorrect: Arthur moved to Windward Keep.',
      contentStatus: 'incorrect',
      visibilityMode: 'inherit',
      createdAt: 5000,
      updatedAt: 5000,
    };

    const privateActiveAnn: MessageAnnotation = {
      id: 'ann_active_priv',
      targetKind: 'chat_message',
      containerId: 'th_active',
      messageId: 'tm_1',
      category: 'personal_note',
      content: 'SECRET PRIVATE REMINDER FOR AUTHOR ONLY',
      visibilityMode: 'private',
      createdAt: 6000,
      updatedAt: 6000,
    };

    const reply = await generateBuddyResponse({
      userText: 'Where does Arthur live?',
      attachments: [],
      history: thread.messages,
      archiveRecords: [],
      chatThreads: [thread],
      messageAnnotations: [outdatedActiveAnn, privateActiveAnn],
      activeThreadId: 'th_active',
      routing: DEFAULT_ROUTING,
      profiles: DEFAULT_PROFILES,
      language: 'en',
    });

    assert(
      reply.content.includes('Windward Keep') &&
        !reply.content.includes('SECRET PRIVATE REMINDER'),
      'Active-thread non-private annotation injected while private annotation blocked'
    );
  }
);

// 13. Structural verification: DB v7 migration + ArchiveDetailPage single unified card
test('12. DB v7 messageAnnotations store & ArchiveDetailPage single unified External Import card', () => {
  const dbSource = fs.readFileSync(
    path.resolve(process.cwd(), 'src/services/db.ts'),
    'utf8'
  );
  assert(
    dbSource.includes('const DB_VERSION = 8;') &&
      dbSource.includes("MESSAGE_ANNOTATIONS: 'messageAnnotations'"),
    'db.ts defines DB_VERSION = 8 and STORES.MESSAGE_ANNOTATIONS'
  );

  const detailSource = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/archive/ArchiveDetailPage.tsx'),
    'utf8'
  );
  assert(
    detailSource.includes('Unified External Import Information & Selective Buddy Access Card') &&
      detailSource.includes('<MessageAnnotationsBlock'),
    'ArchiveDetailPage renders unified External Import card and MessageAnnotationsBlock'
  );
  // Ensure the two old separate card comments are gone
  assert(
    !detailSource.includes('Selective Buddy Access Permissions Panel') &&
      !detailSource.includes('Metadata Header Card (Read Mode)'),
    'Old split Selective Buddy Access & Metadata Header cards were merged cleanly'
  );
});

// 14. Product-version separation: Anti-AI Version hides Buddy Read Permissions in Messy Space & Creative Canvas
test('13. Anti-AI Version hides Buddy Read Permissions UI in Messy Space & Creative Canvas while AI Version keeps them', () => {
  const cardSource = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/space/CanvasItemCard.tsx'),
    'utf8'
  );
  assert(
    cardSource.includes("workspaceMode = 'anti_ai'") &&
      cardSource.includes("{workspaceMode === 'ai' && (() => {"),
    'CanvasItemCard defaults to anti_ai and gates Buddy Read & Content Status footer behind workspaceMode === ai'
  );

  const spaceSource = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/space/MessySpace.tsx'),
    'utf8'
  );
  assert(
    spaceSource.includes("workspaceMode = 'anti_ai'") &&
      spaceSource.includes("workspaceMode === 'ai' && onSendItemsToChat") &&
      spaceSource.includes('workspaceMode={workspaceMode}'),
    'MessySpace defaults to anti_ai, guards Send to Chat, and forwards workspaceMode to CanvasItemCard'
  );

  const canvasSource = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/canvas/CreativeCanvasView.tsx'),
    'utf8'
  );
  assert(
    canvasSource.includes("workspaceMode = 'anti_ai'") &&
      canvasSource.includes("{workspaceMode === 'ai' && (() => {"),
    'CreativeCanvasView defaults to anti_ai and gates Buddy Read & Content Status controls behind workspaceMode === ai'
  );

  const settingsSource = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/settings/SettingsView.tsx'),
    'utf8'
  );
  assert(
    settingsSource.includes("activeSection === 'privacy' && workspaceMode === 'ai'"),
    'SettingsView hides Privacy & Buddy Permissions section in Anti-AI Version'
  );

  const appSource = fs.readFileSync(
    path.resolve(process.cwd(), 'src/App.tsx'),
    'utf8'
  );
  assert(
    appSource.includes('<MessySpace\n              workspaceMode={workspaceMode}') &&
      appSource.includes('<CreativeCanvasView\n              workspaceMode={workspaceMode}') &&
      appSource.includes("if (workspaceMode !== 'ai') return;"),
    'App.tsx passes workspaceMode to MessySpace & CreativeCanvasView and guards handleSendItemsToChat'
  );
});

async function runAll() {
  for (const item of asyncQueue) {
    try {
      setRuntimeWorkspaceMode('ai');
      await item.fn();
      passed++;
      console.log(`PASS: ${item.name}`);
    } catch (err) {
      failed++;
      console.error(`FAIL: ${item.name}`);
      console.error(err instanceof Error ? err.stack ?? err.message : String(err));
    }
  }

  console.log(`\nSummary: ${passed} passed, ${failed} failed.`);
  if (failed > 0) {
    process.exitCode = 1;
  }
}

void runAll();
