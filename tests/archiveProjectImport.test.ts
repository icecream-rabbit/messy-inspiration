import { parseExternalAiImportText } from '../src/services/archiveImporter';
import {
  extractSourceProjectFromRawJson,
  resolveAndAssignArchiveProjects,
} from '../src/services/archiveProjectResolver';
import { buildArchiveSidebarGroups } from '../src/components/archive/archiveGrouping';
import { filterArchiveRecords } from '../src/utils/archiveFilter';
import {
  ArchiveFolder,
  ArchiveProject,
  ArchiveRecord,
} from '../src/types/models';

let passed = 0;
let failed = 0;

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
    fn();
    passed++;
    console.log(`PASS: ${name}`);
  } catch (err) {
    failed++;
    console.error(`FAIL: ${name}`);
    console.error(err instanceof Error ? err.stack ?? err.message : String(err));
  }
}

function makeChatGptNode(
  id: string,
  role: 'user' | 'assistant',
  text: string,
  createTime: number
) {
  return {
    id,
    message: {
      id,
      author: { role },
      create_time: createTime,
      content: { content_type: 'text', parts: [text] },
    },
  };
}

function makeChatGptConv(params: {
  id: string;
  title: string;
  createTime?: number;
  extra?: Record<string, unknown>;
}): Record<string, unknown> {
  const ts = params.createTime ?? 1700000000;
  return {
    id: params.id,
    title: params.title,
    create_time: ts,
    update_time: ts + 60,
    mapping: {
      node_1: makeChatGptNode('node_1', 'user', `Question in ${params.title}`, ts),
      node_2: makeChatGptNode(
        'node_2',
        'assistant',
        `Answer in ${params.title}`,
        ts + 10
      ),
    },
    ...(params.extra ?? {}),
  };
}

function makeTestRecord(
  partial: Omit<
    Partial<ArchiveRecord>,
    'id' | 'title' | 'createdAt' | 'updatedAt' | 'rawMessages'
  > &
    Pick<
      ArchiveRecord,
      'id' | 'title' | 'createdAt' | 'updatedAt' | 'rawMessages'
    >
): ArchiveRecord {
  return {
    schemaVersion: 2,
    isStarred: false,
    sourcePlatform: 'chatgpt',
    originalFormat: 'json',
    providerMeta: {
      category: 'commercial_api',
      providerName: 'ChatGPT',
      modelLabel: 'ChatGPT Export',
    },
    readPermissions: {},
    ...partial,
  };
}

// 1. Multiple Projects in a single ChatGPT conversations.json export (gizmo_type: snorlax, g-p-..., explicit project)
test('1. ChatGPT export with multiple Projects preserves distinct Projects and raw_json', () => {
  const payload = {
    projects: [
      { id: 'g-p-alpha', name: 'Harbor Research', gizmo_type: 'snorlax' },
    ],
    conversations: [
      makeChatGptConv({
        id: 'conv_a1',
        title: 'Harbor Brief',
        extra: { gizmo_id: 'g-p-alpha', gizmo_type: 'snorlax' },
      }),
      makeChatGptConv({
        id: 'conv_b1',
        title: 'Novel Outline',
        extra: {
          gizmo_id: 'g-p-beta',
          gizmo_type: 'project',
          gizmo: { display: { name: 'Sci-Fi Novel' } },
        },
      }),
    ],
  };

  const parsed = parseExternalAiImportText(
    JSON.stringify(payload),
    'conversations.json',
    'chatgpt',
    'en'
  );
  assertEqual(parsed.records.length, 2, 'Should import 2 conversations');

  const resolved = resolveAndAssignArchiveProjects({
    records: parsed.records,
    existingProjects: [],
    language: 'en',
    assignmentMode: 'imported',
  });

  assertEqual(resolved.projects.length, 2, 'Should create 2 ArchiveProjects');
  const names = resolved.projects.map((p) => p.name).sort();
  assertEqual(names[0], 'Harbor Research', 'First project name matches');
  assertEqual(names[1], 'Sci-Fi Novel', 'Second project name matches');

  const recA = resolved.records.find((r) => r.sourceConversationId === 'conv_a1')!;
  const recB = resolved.records.find((r) => r.sourceConversationId === 'conv_b1')!;
  assert(recA.projectId && recB.projectId, 'Both records should have projectId');
  assert(
    recA.projectId !== recB.projectId,
    'Different Projects must receive distinct projectIds'
  );
  assertEqual(
    recA.raw_json?.gizmo_id,
    'g-p-alpha',
    'raw_json snapshot should retain gizmo_id'
  );
  assertEqual(
    recA.sourceProject?.sourceProjectName,
    'Harbor Research',
    'sourceProject metadata should be preserved on record'
  );
});

// 2. Multiple conversations belonging to the same Project
test('2. Multiple conversations in the same Project group under one ArchiveProject', () => {
  const payload = [
    makeChatGptConv({
      id: 'conv_s1',
      title: 'Design Notes 1',
      extra: {
        gizmo_id: 'g-p-design',
        gizmo_type: 'snorlax',
        project_name: 'Studio Redesign',
      },
    }),
    makeChatGptConv({
      id: 'conv_s2',
      title: 'Design Notes 2',
      extra: {
        gizmo_id: 'g-p-design',
        gizmo_type: 'snorlax',
      },
    }),
  ];

  const parsed = parseExternalAiImportText(
    JSON.stringify(payload),
    'studio.json',
    'chatgpt',
    'en'
  );
  const resolved = resolveAndAssignArchiveProjects({
    records: parsed.records,
    existingProjects: [],
    language: 'en',
    assignmentMode: 'imported',
  });

  assertEqual(resolved.projects.length, 1, 'Should create only 1 ArchiveProject');
  assertEqual(
    resolved.projects[0].name,
    'Studio Redesign',
    'Project name should match'
  );
  assertEqual(
    resolved.records[0].projectId,
    resolved.records[1].projectId,
    'Both conversations should share the same projectId'
  );
});

// 3. Conversations belonging to different Projects (even if they share identical display names with different sourceProjectId)
test('3. Different Projects with different sourceProjectIds are never combined even with same name', () => {
  const payload = [
    makeChatGptConv({
      id: 'conv_dup_1',
      title: 'Topic 1',
      extra: { project_id: 'g-p-111', project_name: 'Research' },
    }),
    makeChatGptConv({
      id: 'conv_dup_2',
      title: 'Topic 2',
      extra: { project_id: 'g-p-222', project_name: 'Research' },
    }),
  ];

  const parsed = parseExternalAiImportText(
    JSON.stringify(payload),
    'research.json',
    'chatgpt',
    'en'
  );
  const resolved = resolveAndAssignArchiveProjects({
    records: parsed.records,
    existingProjects: [],
    language: 'en',
    assignmentMode: 'imported',
  });

  assertEqual(
    resolved.projects.length,
    2,
    'Two distinct sourceProjectIds must create two separate ArchiveProjects'
  );
  assert(
    resolved.records[0].projectId !== resolved.records[1].projectId,
    'Conversations from different sourceProjectIds must remain separate'
  );
});

// 4. Conversations without Project metadata AND Custom GPT conversations remain Unassigned
test('4. Unassigned conversations and Custom GPT (gizmo_type: gpt) remain Unassigned', () => {
  const payload = [
    makeChatGptConv({
      id: 'conv_plain',
      title: 'Normal Chat',
    }),
    makeChatGptConv({
      id: 'conv_custom_gpt',
      title: 'Code Reviewer GPT Chat',
      extra: {
        gizmo_id: 'g-custom999',
        gizmo_type: 'gpt',
        gizmo: { display: { name: 'Code Reviewer GPT' } },
      },
    }),
    makeChatGptConv({
      id: 'conv_ambiguous_gizmo',
      title: 'Legacy Custom GPT Chat',
      extra: {
        gizmo_id: 'g-legacy456',
      },
    }),
  ];

  const parsed = parseExternalAiImportText(
    JSON.stringify(payload),
    'mixed.json',
    'chatgpt',
    'en'
  );
  const resolved = resolveAndAssignArchiveProjects({
    records: parsed.records,
    existingProjects: [],
    language: 'en',
    assignmentMode: 'imported',
  });

  assertEqual(
    resolved.projects.length,
    0,
    'No ArchiveProjects should be created for unassigned or Custom GPT chats'
  );
  for (const rec of resolved.records) {
    assert(
      !rec.projectId,
      `Record "${rec.title}" should remain unassigned (got ${rec.projectId})`
    );
    assert(
      !rec.sourceProject,
      `Record "${rec.title}" should not carry false sourceProject`
    );
  }
});

// 5. Missing Project name preserves sourceProjectId without inventing a fake topic title
test('5. Missing Project name preserves sourceProjectId and marks unidentified; later import upgrades name', () => {
  const firstExport = [
    makeChatGptConv({
      id: 'conv_anon_proj',
      title: 'Quantum Notes',
      extra: {
        gizmo_id: 'g-p-xyz789',
        gizmo_type: 'snorlax',
      },
    }),
  ];

  const parsed1 = parseExternalAiImportText(
    JSON.stringify(firstExport),
    'anon.json',
    'chatgpt',
    'en'
  );
  const res1 = resolveAndAssignArchiveProjects({
    records: parsed1.records,
    existingProjects: [],
    language: 'en',
    assignmentMode: 'imported',
  });

  assertEqual(res1.projects.length, 1, 'Should create 1 project for g-p-xyz789');
  assertEqual(
    res1.projects[0].isSourceNameUnidentified,
    true,
    'Project should be marked unidentified when export omitted name'
  );
  assert(
    res1.projects[0].name.includes('g-p-xyz789'),
    'Fallback label should preserve original sourceProjectId'
  );
  assert(
    !res1.projects[0].name.includes('Quantum Notes'),
    'Must NOT invent a topic title from the conversation title'
  );

  // Later import includes real Project name for the same g-p-xyz789
  const secondExport = [
    makeChatGptConv({
      id: 'conv_named_proj',
      title: 'Physics Followup',
      extra: {
        gizmo_id: 'g-p-xyz789',
        gizmo_type: 'snorlax',
        project_name: 'Physics Lab',
      },
    }),
  ];
  const parsed2 = parseExternalAiImportText(
    JSON.stringify(secondExport),
    'named.json',
    'chatgpt',
    'en'
  );
  const res2 = resolveAndAssignArchiveProjects({
    records: parsed2.records,
    existingProjects: res1.projects,
    language: 'en',
    assignmentMode: 'imported',
  });

  assertEqual(res2.projects.length, 1, 'Must reuse existing project without duplicating');
  assertEqual(res2.projects[0].name, 'Physics Lab', 'Should upgrade unidentified name');
  assertEqual(
    res2.projects[0].isSourceNameUnidentified,
    false,
    'Unidentified flag should clear once real name is known'
  );
});

// 6 & 7. Existing matching ArchiveProject reuse & repeated imports produce zero duplicates
test('6 & 7. Existing Projects are reused and repeated imports create zero duplicates', () => {
  const existingProjects: ArchiveProject[] = [
    {
      id: 'proj_existing_1',
      name: 'Writing Workshop',
      sourcePlatform: 'chatgpt',
      sourceProjectId: 'g-p-writing',
      sourceProjectName: 'Writing Workshop',
      origin: 'imported',
      createdAt: 1000,
      updatedAt: 1000,
    },
  ];

  const payload = {
    project: { id: 'g-p-writing', name: 'Writing Workshop' },
    conversations: [
      makeChatGptConv({ id: 'conv_w1', title: 'Draft 1' }),
      makeChatGptConv({ id: 'conv_w2', title: 'Draft 2' }),
    ],
  };

  const import1 = parseExternalAiImportText(
    JSON.stringify(payload),
    'writing.json',
    'chatgpt',
    'en'
  );
  const res1 = resolveAndAssignArchiveProjects({
    records: import1.records,
    existingProjects,
    language: 'en',
    assignmentMode: 'imported',
  });

  assertEqual(res1.projects.length, 1, 'Should reuse existing ArchiveProject');
  assertEqual(res1.records[0].projectId, 'proj_existing_1', 'Matched existing projectId');
  assertEqual(res1.records[1].projectId, 'proj_existing_1', 'Matched existing projectId');

  // Re-import the exact same export again
  const import2 = parseExternalAiImportText(
    JSON.stringify(payload),
    'writing.json',
    'chatgpt',
    'en'
  );
  const res2 = resolveAndAssignArchiveProjects({
    records: import2.records,
    existingProjects: res1.projects,
    language: 'en',
    assignmentMode: 'imported',
  });

  assertEqual(res2.projects.length, 1, 'Repeated import must not create duplicate project');
  assertEqual(res2.projectsChanged, false, 'Repeated import should not mutate projects');
});

// 8. Backfill / recovery of previously imported records with raw_json / rawJson / sourceProject (idempotent)
test('8. Migration backfill recovers Projects from raw_json/rawJson idempotently without losing messages', () => {
  const legacyRecords: ArchiveRecord[] = [
    makeTestRecord({
      id: 'rec_legacy_with_raw',
      title: 'Legacy Project Chat',
      createdAt: 1000,
      updatedAt: 1000,
      sourcePlatform: 'chatgpt',
      originalFormat: 'json',
      rawMessages: [
        { id: 'm1', role: 'user', content: 'Keep me intact', timestamp: 1000 },
      ],
      raw_json: {
        gizmo_id: 'g-p-recovered',
        gizmo_type: 'snorlax',
        project_name: 'Recovered Project',
      },
      userNotes: 'Important personal note',
    }),
    Object.assign(
      makeTestRecord({
        id: 'rec_legacy_camel_raw',
        title: 'Legacy CamelCase RawJson Chat',
        createdAt: 1050,
        updatedAt: 1050,
        sourcePlatform: 'chatgpt',
        originalFormat: 'json',
        rawMessages: [
          { id: 'm2', role: 'user', content: 'Camel raw intact', timestamp: 1050 },
        ],
      }),
      {
        rawJson: {
          gizmo_id: 'g-p-recovered',
          gizmo_type: 'snorlax',
        },
      }
    ),
    makeTestRecord({
      id: 'rec_legacy_no_raw',
      title: 'Pre-update No Raw Chat',
      createdAt: 1100,
      updatedAt: 1100,
      sourcePlatform: 'chatgpt',
      originalFormat: 'json',
      rawMessages: [
        { id: 'm3', role: 'user', content: 'No raw metadata', timestamp: 1100 },
      ],
    }),
  ];

  const pass1 = resolveAndAssignArchiveProjects({
    records: legacyRecords,
    existingProjects: [],
    language: 'en',
    assignmentMode: 'migrated',
  });

  assertEqual(pass1.projects.length, 1, 'Should recover 1 project from raw_json');
  assertEqual(pass1.projects[0].name, 'Recovered Project', 'Recovered name matches');
  assertEqual(pass1.changedRecords.length, 2, 'Two recoverable records updated');

  const rec1 = pass1.records.find((r) => r.id === 'rec_legacy_with_raw')!;
  const rec2 = pass1.records.find((r) => r.id === 'rec_legacy_camel_raw')!;
  const rec3 = pass1.records.find((r) => r.id === 'rec_legacy_no_raw')!;

  assertEqual(rec1.projectId, pass1.projects[0].id, 'First record grouped');
  assertEqual(rec2.projectId, pass1.projects[0].id, 'Second record grouped');
  assertEqual(rec1.rawMessages[0].content, 'Keep me intact', 'Messages untouched');
  assertEqual(rec1.userNotes, 'Important personal note', 'User notes untouched');
  assert(!rec3.projectId, 'Record without raw metadata stays unassigned cleanly');

  // Second pass must be completely idempotent (zero writes)
  const pass2 = resolveAndAssignArchiveProjects({
    records: pass1.records,
    existingProjects: pass1.projects,
    language: 'en',
    assignmentMode: 'migrated',
  });
  assertEqual(pass2.projects.length, 1, 'Idempotent pass creates no duplicates');
  assertEqual(pass2.changedRecords.length, 0, 'Idempotent pass produces 0 changed records');
  assertEqual(pass2.projectsChanged, false, 'Idempotent pass sets projectsChanged=false');
});

// 9. Preservation of manual Project assignments, manual unassignment, and sourceProject provenance
test('9. Manual Project assignments and unassignments are preserved across migrations while retaining sourceProject', () => {
  const existingProjects: ArchiveProject[] = [
    {
      id: 'proj_src',
      name: 'Original ChatGPT Project',
      sourcePlatform: 'chatgpt',
      sourceProjectId: 'g-p-orig',
      origin: 'imported',
      createdAt: 1000,
      updatedAt: 1000,
    },
    {
      id: 'proj_manual',
      name: 'My Custom Workspace Project',
      origin: 'user',
      createdAt: 1100,
      updatedAt: 1100,
    },
  ];

  const records: ArchiveRecord[] = [
    makeTestRecord({
      id: 'rec_moved_manually',
      title: 'Manually Reassigned',
      createdAt: 2000,
      updatedAt: 2000,
      sourcePlatform: 'chatgpt',
      originalFormat: 'json',
      projectId: 'proj_manual',
      projectAssignmentOrigin: 'manual',
      sourceProject: {
        platform: 'chatgpt',
        sourceProjectId: 'g-p-orig',
        sourceProjectName: 'Original ChatGPT Project',
        detectedFrom: 'gizmo_id_prefix',
      },
      raw_json: { gizmo_id: 'g-p-orig', gizmo_type: 'snorlax' },
      rawMessages: [],
    }),
    makeTestRecord({
      id: 'rec_unassigned_manually',
      title: 'Manually Unassigned',
      createdAt: 2100,
      updatedAt: 2100,
      sourcePlatform: 'chatgpt',
      originalFormat: 'json',
      projectId: null,
      projectAssignmentOrigin: 'manual',
      sourceProject: {
        platform: 'chatgpt',
        sourceProjectId: 'g-p-orig',
        sourceProjectName: 'Original ChatGPT Project',
        detectedFrom: 'gizmo_id_prefix',
      },
      raw_json: { gizmo_id: 'g-p-orig', gizmo_type: 'snorlax' },
      rawMessages: [],
    }),
  ];

  const migrated = resolveAndAssignArchiveProjects({
    records,
    existingProjects,
    language: 'en',
    assignmentMode: 'migrated',
  });

  assertEqual(migrated.changedRecords.length, 0, 'Manual assignments must never be overwritten');
  assertEqual(migrated.records[0].projectId, 'proj_manual', 'Kept manual project');
  assertEqual(migrated.records[1].projectId, null, 'Kept manual unassigned state');
  assertEqual(
    migrated.records[0].sourceProject?.sourceProjectName,
    'Original ChatGPT Project',
    'Preserved original sourceProject provenance after manual move'
  );
  assertEqual(
    migrated.records[1].sourceProject?.sourceProjectName,
    'Original ChatGPT Project',
    'Preserved original sourceProject provenance after manual unassign'
  );
});

// 10. Sidebar grouping & Folder hierarchy + Filtering compatibility
test('10. Sidebar grouping structures Projects, Folders, and Unassigned cleanly with filters', () => {
  const projects: ArchiveProject[] = [
    { id: 'p1', name: 'Alpha Project', origin: 'imported', createdAt: 1, updatedAt: 1 },
    { id: 'p2', name: 'Manual Project', origin: 'user', createdAt: 2, updatedAt: 2 },
  ];
  const folders: ArchiveFolder[] = [
    { id: 'f1', name: 'Specs', projectId: 'p1', createdAt: 1, updatedAt: 1 },
    { id: 'f2', name: 'General Folder', projectId: null, createdAt: 2, updatedAt: 2 },
  ];
  const records: ArchiveRecord[] = [
    makeTestRecord({
      id: 'r1',
      title: 'Alpha Spec Chat',
      createdAt: 3000,
      updatedAt: 3000,
      sourcePlatform: 'chatgpt',
      projectId: 'p1',
      folderId: 'f1',
      tagIds: ['t_imp'],
      rawMessages: [{ id: 'm1', role: 'user', content: 'spec details', timestamp: 3000 }],
    }),
    makeTestRecord({
      id: 'r2',
      title: 'Alpha Direct Chat',
      createdAt: 2000,
      updatedAt: 2000,
      sourcePlatform: 'chatgpt',
      projectId: 'p1',
      folderId: null,
      rawMessages: [{ id: 'm2', role: 'user', content: 'direct note', timestamp: 2000 }],
    }),
    makeTestRecord({
      id: 'r3',
      title: 'Manual Chat',
      createdAt: 4000,
      updatedAt: 4000,
      sourcePlatform: 'claude',
      projectId: 'p2',
      folderId: null,
      rawMessages: [{ id: 'm3', role: 'user', content: 'claude chat', timestamp: 4000 }],
    }),
    makeTestRecord({
      id: 'r4',
      title: 'Unassigned Foldered',
      createdAt: 1000,
      updatedAt: 1000,
      sourcePlatform: 'chatgpt',
      projectId: null,
      folderId: 'f2',
      rawMessages: [{ id: 'm4', role: 'user', content: 'misc', timestamp: 1000 }],
    }),
    makeTestRecord({
      id: 'r5',
      title: 'Unassigned Plain',
      createdAt: 500,
      updatedAt: 500,
      sourcePlatform: 'chatgpt',
      projectId: null,
      folderId: null,
      rawMessages: [{ id: 'm5', role: 'user', content: 'loose', timestamp: 500 }],
    }),
  ];

  const groups = buildArchiveSidebarGroups({ records, projects, folders });
  assertEqual(groups.length, 3, 'Should produce 2 Project sections + 1 Unassigned section');
  assertEqual(groups[0].project?.id, 'p2', 'Most recent active Project ordered first');
  assertEqual(groups[1].project?.id, 'p1', 'Alpha Project ordered second');
  assertEqual(groups[2].project, null, 'Unassigned ordered last');

  const alphaGroup = groups[1];
  assertEqual(alphaGroup.totalCount, 2, 'Alpha Project contains 2 conversations');
  assertEqual(alphaGroup.folderGroups.length, 1, 'Alpha Project has 1 folder subgroup');
  assertEqual(alphaGroup.folderGroups[0].folder?.name, 'Specs', 'Folder name matches');
  assertEqual(alphaGroup.directRecords.length, 1, 'Alpha Project has 1 direct conversation');

  const unassignedGroup = groups[2];
  assertEqual(unassignedGroup.folderGroups.length, 1, 'Unassigned preserves top-level folder');
  assertEqual(unassignedGroup.directRecords.length, 1, 'Unassigned has 1 unfiled conversation');

  // Verify filterArchiveRecords + buildArchiveSidebarGroups compose cleanly
  const filtered = filterArchiveRecords(records, {
    searchQuery: '',
    statusMode: 'all',
    projectFilter: 'p1',
    folderFilter: 'all',
    tagIds: ['t_imp'],
  });
  const filteredGroups = buildArchiveSidebarGroups({
    records: filtered,
    projects,
    folders,
  });
  assertEqual(filteredGroups.length, 1, 'Filtered view keeps only matching project');
  assertEqual(filteredGroups[0].totalCount, 1, 'Tag filter narrows project count cleanly');
});

// 11. Direct extractor sanity check on message-level metadata fallback
test('11. Extractor handles nested mapping message metadata fallback & rejects Custom GPTs', () => {
  const withMsgMeta = extractSourceProjectFromRawJson(
    {
      mapping: {
        a: {
          message: {
            metadata: {
              gizmo_id: 'g-p-nested',
              gizmo_type: 'snorlax',
              project_name: 'Nested Project',
            },
          },
        },
      },
    },
    'chatgpt'
  );
  assertEqual(withMsgMeta?.sourceProjectId, 'g-p-nested', 'Detects nested g-p- id');
  assertEqual(withMsgMeta?.sourceProjectName, 'Nested Project', 'Detects nested project name');

  const withCustomGpt = extractSourceProjectFromRawJson(
    {
      gizmo_id: 'g-helperbot',
      gizmo_type: 'gpt',
      gizmo: { display: { name: 'Helper Bot' } },
    },
    'chatgpt'
  );
  assertEqual(withCustomGpt, undefined, 'Custom GPT must not be extracted as a Project');
});

console.log(`\nSummary: ${passed} passed, ${failed} failed.`);
if (failed > 0) {
  process.exit(1);
}
