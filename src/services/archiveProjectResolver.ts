import {
  AppLanguage,
  ArchiveProject,
  ArchiveRecord,
  ArchiveSourceProjectMeta,
  ExternalAiPlatform,
} from '../types/models';
import { getTranslations } from '../i18n/I18nContext';

export interface ArchiveContainerProjectContext {
  defaultProject?: ArchiveSourceProjectMeta;
  projectLookup?: Map<string, { name?: string; gizmoType?: string }>;
}

function asRecord(val: unknown): Record<string, unknown> | undefined {
  return val && typeof val === 'object' && !Array.isArray(val)
    ? (val as Record<string, unknown>)
    : undefined;
}

function firstNonEmptyString(...vals: unknown[]): string | undefined {
  for (const v of vals) {
    if (typeof v === 'string') {
      const trimmed = v.trim();
      if (trimmed) return trimmed;
    }
  }
  return undefined;
}

function isProjectGizmoIdPrefix(id: string | undefined): boolean {
  return Boolean(id && /^g-p-/i.test(id.trim()));
}

function isProjectGizmoType(gizmoType: string | undefined): boolean {
  if (!gizmoType) return false;
  const normalized = gizmoType.trim().toLowerCase();
  return normalized === 'snorlax' || normalized === 'project';
}

function isExplicitNonProjectGizmoType(gizmoType: string | undefined): boolean {
  if (!gizmoType) return false;
  const normalized = gizmoType.trim().toLowerCase();
  return (
    normalized === 'gpt' ||
    normalized === 'custom_gpt' ||
    normalized === 'assistant'
  );
}

function extractProjectFromField(
  rawField: unknown
): { id?: string; name?: string; gizmoType?: string } {
  if (typeof rawField === 'string') {
    const trimmed = rawField.trim();
    if (!trimmed) return {};
    if (isProjectGizmoIdPrefix(trimmed)) {
      return { id: trimmed };
    }
    return { name: trimmed };
  }
  const obj = asRecord(rawField);
  if (!obj) return {};
  return {
    id: firstNonEmptyString(
      obj.id,
      obj.project_id,
      obj.projectId,
      obj.gizmo_id,
      obj.gizmoId
    ),
    name: firstNonEmptyString(
      obj.name,
      obj.title,
      obj.project_name,
      obj.projectName,
      asRecord(obj.display)?.name
    ),
    gizmoType: firstNonEmptyString(obj.gizmo_type, obj.gizmoType),
  };
}

/**
 * Extracts optional container-level project context & lookup maps from a wrapper JSON object
 * (e.g. `{ project: { id, name }, conversations: [...] }`, `{ projects: [...], conversations: [...] }`,
 * or `{ gizmos: { "g-p-...": { display: { name } } }, conversations: [...] }`).
 */
export function extractContainerProjectContext(
  rootObj: Record<string, unknown>,
  platform: ExternalAiPlatform
): ArchiveContainerProjectContext {
  const projectLookup = new Map<string, { name?: string; gizmoType?: string }>();

  // Optional `projects` directory array
  if (Array.isArray(rootObj.projects)) {
    for (const entry of rootObj.projects) {
      const parsed = extractProjectFromField(entry);
      if (parsed.id) {
        projectLookup.set(parsed.id, {
          name: parsed.name,
          gizmoType: parsed.gizmoType,
        });
      }
    }
  }

  // Optional `gizmos` directory map or array
  const rawGizmos = rootObj.gizmos;
  if (Array.isArray(rawGizmos)) {
    for (const entry of rawGizmos) {
      const obj = asRecord(entry);
      if (!obj) continue;
      const id = firstNonEmptyString(obj.id, obj.gizmo_id, obj.gizmoId);
      const gizmoType = firstNonEmptyString(obj.gizmo_type, obj.gizmoType);
      const name = firstNonEmptyString(
        asRecord(obj.display)?.name,
        obj.name,
        obj.title
      );
      if (id && (isProjectGizmoIdPrefix(id) || isProjectGizmoType(gizmoType))) {
        projectLookup.set(id, { name, gizmoType });
      }
    }
  } else {
    const gizmosMap = asRecord(rawGizmos);
    if (gizmosMap) {
      for (const [key, val] of Object.entries(gizmosMap)) {
        const obj = asRecord(val);
        if (!obj) continue;
        const id = firstNonEmptyString(obj.id, obj.gizmo_id, key);
        const gizmoType = firstNonEmptyString(obj.gizmo_type, obj.gizmoType);
        const name = firstNonEmptyString(
          asRecord(obj.display)?.name,
          obj.name,
          obj.title
        );
        if (id && (isProjectGizmoIdPrefix(id) || isProjectGizmoType(gizmoType))) {
          projectLookup.set(id, { name, gizmoType });
        }
      }
    }
  }

  // Wrapper-level single project metadata (only present when exporting a specific project container)
  const wrapperProjectField = extractProjectFromField(rootObj.project);
  const wrapperProjectId = firstNonEmptyString(
    rootObj.project_id,
    rootObj.projectId,
    wrapperProjectField.id
  );
  const wrapperProjectName = firstNonEmptyString(
    rootObj.project_name,
    rootObj.projectName,
    rootObj.project_title,
    rootObj.projectTitle,
    wrapperProjectField.name
  );
  const wrapperGizmoObj = asRecord(rootObj.gizmo);
  const wrapperGizmoId = firstNonEmptyString(
    rootObj.gizmo_id,
    wrapperGizmoObj?.id,
    wrapperGizmoObj?.gizmo_id
  );
  const wrapperGizmoType = firstNonEmptyString(
    rootObj.gizmo_type,
    wrapperGizmoObj?.gizmo_type,
    wrapperProjectField.gizmoType
  );
  const wrapperGizmoName = firstNonEmptyString(
    asRecord(wrapperGizmoObj?.display)?.name,
    wrapperGizmoObj?.name,
    wrapperGizmoObj?.title
  );

  let defaultProject: ArchiveSourceProjectMeta | undefined;
  if (wrapperProjectId || wrapperProjectName) {
    defaultProject = {
      platform,
      sourceProjectId: wrapperProjectId,
      sourceProjectName: wrapperProjectName,
      isNameUnidentified: Boolean(wrapperProjectId && !wrapperProjectName),
      gizmoType: wrapperGizmoType,
      detectedFrom: 'container_project',
    };
  } else if (
    wrapperGizmoId &&
    !isExplicitNonProjectGizmoType(wrapperGizmoType) &&
    (isProjectGizmoType(wrapperGizmoType) || isProjectGizmoIdPrefix(wrapperGizmoId))
  ) {
    defaultProject = {
      platform,
      sourceProjectId: wrapperGizmoId,
      sourceProjectName: wrapperGizmoName,
      isNameUnidentified: !wrapperGizmoName,
      gizmoType: wrapperGizmoType,
      detectedFrom: 'container_gizmo',
    };
  }

  return { defaultProject, projectLookup };
}

/**
 * Extracts ChatGPT / external AI Project membership from raw conversation JSON.
 *
 * IMPORTANT: `gizmo_id` in ChatGPT exports is used for BOTH Custom GPTs (`gizmo_type: "gpt"`,
 * `g-...` IDs) and ChatGPT Projects (`gizmo_type: "snorlax"` / `"project"`, or `g-p-...` IDs).
 * This parser explicitly disambiguates them so Custom GPT conversations are NOT treated as Projects.
 */
export function extractSourceProjectFromRawJson(
  rawObj: Record<string, unknown> | undefined,
  platform: ExternalAiPlatform = 'chatgpt',
  containerContext?: ArchiveContainerProjectContext
): ArchiveSourceProjectMeta | undefined {
  if (!rawObj || typeof rawObj !== 'object') return undefined;

  const metaObj = asRecord(rawObj.metadata);
  const containerFallbackObj = asRecord(rawObj._container_project);

  // 1. Explicit project metadata on conversation
  const convProjectField = extractProjectFromField(
    rawObj.project ?? metaObj?.project
  );
  const explicitProjectId = firstNonEmptyString(
    rawObj.project_id,
    rawObj.projectId,
    metaObj?.project_id,
    metaObj?.projectId,
    convProjectField.id
  );
  const explicitProjectName = firstNonEmptyString(
    rawObj.project_name,
    rawObj.projectName,
    rawObj.project_title,
    rawObj.projectTitle,
    metaObj?.project_name,
    metaObj?.projectName,
    metaObj?.project_title,
    convProjectField.name
  );

  // 2. Gizmo fields (`gizmo_id`, `gizmo_type`, `gizmo`, `conversation_template_id`)
  const gizmoObj = asRecord(rawObj.gizmo) ?? asRecord(metaObj?.gizmo);
  let rawGizmoId = firstNonEmptyString(
    rawObj.gizmo_id,
    rawObj.gizmoId,
    gizmoObj?.id,
    gizmoObj?.gizmo_id,
    gizmoObj?.gizmoId,
    metaObj?.gizmo_id,
    metaObj?.gizmoId,
    rawObj.conversation_template_id
  );
  let rawGizmoType = firstNonEmptyString(
    rawObj.gizmo_type,
    rawObj.gizmoType,
    gizmoObj?.gizmo_type,
    gizmoObj?.gizmoType,
    metaObj?.gizmo_type,
    metaObj?.gizmoType,
    convProjectField.gizmoType
  );
  let gizmoDisplayName = firstNonEmptyString(
    asRecord(gizmoObj?.display)?.name,
    gizmoObj?.name,
    gizmoObj?.title,
    rawObj.gizmo_name,
    rawObj.gizmoName,
    metaObj?.gizmo_name,
    metaObj?.gizmoName
  );

  // Optional fallback inspection inside mapping message metadata if root omitted gizmo metadata
  if (!rawGizmoId && !explicitProjectId && !explicitProjectName) {
    const mapping = asRecord(rawObj.mapping);
    if (mapping) {
      for (const nodeVal of Object.values(mapping)) {
        const node = asRecord(nodeVal);
        const msg = asRecord(node?.message);
        const msgMeta = asRecord(msg?.metadata);
        if (!msgMeta) continue;
        const msgGizmoId = firstNonEmptyString(
          msgMeta.gizmo_id,
          msgMeta.project_id
        );
        const msgGizmoType = firstNonEmptyString(msgMeta.gizmo_type);
        if (
          msgGizmoId &&
          (isProjectGizmoIdPrefix(msgGizmoId) ||
            isProjectGizmoType(msgGizmoType) ||
            Boolean(msgMeta.project_id))
        ) {
          rawGizmoId = msgGizmoId;
          rawGizmoType = rawGizmoType ?? msgGizmoType;
          gizmoDisplayName =
            gizmoDisplayName ??
            firstNonEmptyString(msgMeta.project_name, msgMeta.gizmo_name);
          break;
        }
      }
    }
  }

  const lookupEntry = rawGizmoId
    ? containerContext?.projectLookup?.get(rawGizmoId)
    : undefined;
  const effectiveGizmoType = rawGizmoType ?? lookupEntry?.gizmoType;
  const effectiveGizmoName = gizmoDisplayName ?? lookupEntry?.name;

  // Case A: Explicit project fields exist
  if (explicitProjectId || explicitProjectName) {
    const resolvedId =
      explicitProjectId ||
      (rawGizmoId &&
      !isExplicitNonProjectGizmoType(effectiveGizmoType) &&
      (isProjectGizmoIdPrefix(rawGizmoId) || isProjectGizmoType(effectiveGizmoType))
        ? rawGizmoId
        : undefined);
    const lookupByResolved = resolvedId
      ? containerContext?.projectLookup?.get(resolvedId)
      : undefined;
    const resolvedName =
      explicitProjectName ||
      lookupByResolved?.name ||
      (resolvedId && resolvedId === rawGizmoId ? effectiveGizmoName : undefined);

    return {
      platform,
      sourceProjectId: resolvedId,
      sourceProjectName: resolvedName,
      isNameUnidentified: Boolean(resolvedId && !resolvedName),
      gizmoType: effectiveGizmoType,
      detectedFrom: explicitProjectId ? 'project_id' : 'project_name',
    };
  }

  // Case B: `gizmo_id` / `gizmo_type` explicitly identifies a ChatGPT Project (`snorlax` / `project` / `g-p-...`)
  if (
    rawGizmoId &&
    !isExplicitNonProjectGizmoType(effectiveGizmoType) &&
    (isProjectGizmoType(effectiveGizmoType) || isProjectGizmoIdPrefix(rawGizmoId))
  ) {
    const containerMatchesId =
      containerContext?.defaultProject?.sourceProjectId === rawGizmoId
        ? containerContext.defaultProject.sourceProjectName
        : undefined;
    const resolvedName = effectiveGizmoName ?? containerMatchesId;
    return {
      platform,
      sourceProjectId: rawGizmoId,
      sourceProjectName: resolvedName,
      isNameUnidentified: !resolvedName,
      gizmoType: effectiveGizmoType,
      detectedFrom: isProjectGizmoType(effectiveGizmoType)
        ? 'gizmo_type'
        : 'gizmo_id_prefix',
    };
  }

  // Case C: Non-project gizmo (`g-...` Custom GPT without snorlax/project/g-p- or explicit project fields)
  if (rawGizmoId) {
    return undefined;
  }

  // Case D: Preserved `_container_project` snapshot or file-level wrapper project fallback
  if (containerFallbackObj) {
    const fallbackId = firstNonEmptyString(containerFallbackObj.sourceProjectId);
    const fallbackName = firstNonEmptyString(
      containerFallbackObj.sourceProjectName
    );
    if (fallbackId || fallbackName) {
      return {
        platform,
        sourceProjectId: fallbackId,
        sourceProjectName: fallbackName,
        isNameUnidentified: Boolean(fallbackId && !fallbackName),
        gizmoType: firstNonEmptyString(containerFallbackObj.gizmoType),
        detectedFrom: 'container_project',
      };
    }
  }

  if (containerContext?.defaultProject) {
    return { ...containerContext.defaultProject };
  }

  return undefined;
}

/**
 * Builds a compact, safe JSON snapshot preserving original conversation & project metadata
 * (`raw_json`) without duplicating multi-megabyte message mapping trees.
 */
export function buildRawJsonSnapshot(
  conv: Record<string, unknown>,
  containerDefaultProject?: ArchiveSourceProjectMeta
): Record<string, unknown> {
  const snapshot: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(conv)) {
    if (
      key === 'mapping' ||
      key === 'chat_messages' ||
      key === 'messages' ||
      key === 'conversation' ||
      key === 'turns' ||
      key === 'contents'
    ) {
      continue;
    }
    snapshot[key] = val;
  }
  if (containerDefaultProject) {
    snapshot._container_project = {
      sourceProjectId: containerDefaultProject.sourceProjectId,
      sourceProjectName: containerDefaultProject.sourceProjectName,
      gizmoType: containerDefaultProject.gizmoType,
    };
  }
  return snapshot;
}

export function formatUnidentifiedProjectName(
  sourceProjectId: string,
  language: AppLanguage = 'zh-TW'
): string {
  return getTranslations(language).archive.org.unidentifiedProjectLabel(
    sourceProjectId
  );
}

export interface ProjectResolutionResult {
  records: ArchiveRecord[];
  projects: ArchiveProject[];
  changedRecords: ArchiveRecord[];
  projectsChanged: boolean;
}

function findMatchingProject(
  projects: ArchiveProject[],
  meta: ArchiveSourceProjectMeta
): ArchiveProject | undefined {
  if (meta.sourceProjectId) {
    const bySourceId = projects.find(
      (p) =>
        p.sourceProjectId === meta.sourceProjectId &&
        (!p.sourcePlatform || p.sourcePlatform === meta.platform)
    );
    if (bySourceId) return bySourceId;
  }

  if (meta.sourceProjectName) {
    const targetName = meta.sourceProjectName.trim().toLowerCase();
    // Reuse a matching existing project ONLY when it does not carry a conflicting sourceProjectId
    return projects.find((p) => {
      if (
        p.sourceProjectId &&
        meta.sourceProjectId &&
        p.sourceProjectId !== meta.sourceProjectId
      ) {
        return false;
      }
      if (p.sourceProjectId && !meta.sourceProjectId) {
        return false;
      }
      if (p.sourcePlatform && p.sourcePlatform !== meta.platform) {
        return false;
      }
      const existingSourceName = p.sourceProjectName?.trim().toLowerCase();
      const existingDisplayName = p.name.trim().toLowerCase();
      return (
        existingSourceName === targetName || existingDisplayName === targetName
      );
    });
  }

  return undefined;
}

/**
 * Idempotently resolves source project metadata on ArchiveRecords against existing ArchiveProjects.
 * - Reuses matching ArchiveProjects (never creates duplicates).
 * - Preserves manual project assignments (`projectAssignmentOrigin === 'manual'`) and valid existing assignments.
 * - Upgrades unidentified project names if a later import or record supplies the real project name (unless manually renamed).
 */
export function resolveAndAssignArchiveProjects(params: {
  records: ArchiveRecord[];
  existingProjects: ArchiveProject[];
  language: AppLanguage;
  assignmentMode: 'imported' | 'migrated';
}): ProjectResolutionResult {
  const { records, existingProjects, language, assignmentMode } = params;
  const projects = existingProjects.map((p) => ({ ...p }));
  const projectIds = new Set(projects.map((p) => p.id));
  const changedRecords: ArchiveRecord[] = [];
  let projectsChanged = false;
  const now = Date.now();

  const updatedRecords = records.map((rec) => {
    // 1. Always preserve explicit manual project assignments
    if (rec.projectAssignmentOrigin === 'manual') {
      return rec;
    }

    // 2. During migration/backfill, never overwrite a valid existing project assignment
    if (
      assignmentMode === 'migrated' &&
      rec.projectId &&
      projectIds.has(rec.projectId)
    ) {
      return rec;
    }

    const legacyRawJson = (
      rec as ArchiveRecord & { rawJson?: Record<string, unknown> }
    ).rawJson;
    const rawJsonObj = rec.raw_json ?? legacyRawJson;
    const sourceMeta =
      rec.sourceProject ??
      extractSourceProjectFromRawJson(
        rawJsonObj,
        rec.sourcePlatform ?? 'other'
      );

    if (!sourceMeta || (!sourceMeta.sourceProjectId && !sourceMeta.sourceProjectName)) {
      return rec;
    }

    let targetProject = findMatchingProject(projects, sourceMeta);

    if (targetProject) {
      let mutated = false;
      if (
        !targetProject.isManuallyRenamed &&
        targetProject.isSourceNameUnidentified &&
        sourceMeta.sourceProjectName
      ) {
        targetProject.name = sourceMeta.sourceProjectName;
        targetProject.sourceProjectName = sourceMeta.sourceProjectName;
        targetProject.isSourceNameUnidentified = false;
        targetProject.updatedAt = now;
        mutated = true;
      }
      if (!targetProject.sourceProjectId && sourceMeta.sourceProjectId) {
        targetProject.sourceProjectId = sourceMeta.sourceProjectId;
        targetProject.sourcePlatform =
          targetProject.sourcePlatform ?? sourceMeta.platform;
        targetProject.sourceProjectName =
          targetProject.sourceProjectName ?? sourceMeta.sourceProjectName;
        targetProject.updatedAt = now;
        mutated = true;
      }
      if (mutated) {
        projectsChanged = true;
      }
    } else {
      const displayName = sourceMeta.sourceProjectName
        ? sourceMeta.sourceProjectName
        : formatUnidentifiedProjectName(
            sourceMeta.sourceProjectId ?? 'unknown',
            language
          );
      targetProject = {
        id: `proj_src_${now}_${projects.length}_${Math.random()
          .toString(36)
          .slice(2, 6)}`,
        name: displayName,
        sourcePlatform: sourceMeta.platform,
        sourceProjectId: sourceMeta.sourceProjectId,
        sourceProjectName: sourceMeta.sourceProjectName,
        isSourceNameUnidentified: !sourceMeta.sourceProjectName,
        origin: 'imported',
        createdAt: now,
        updatedAt: now,
      };
      projects.push(targetProject);
      projectIds.add(targetProject.id);
      projectsChanged = true;
    }

    const nextOrigin = rec.projectAssignmentOrigin ?? assignmentMode;
    const needsRecordUpdate =
      rec.projectId !== targetProject.id ||
      !rec.sourceProject ||
      rec.projectAssignmentOrigin !== nextOrigin;

    if (!needsRecordUpdate) {
      return rec;
    }

    const nextRec: ArchiveRecord = {
      ...rec,
      raw_json: rec.raw_json ?? legacyRawJson,
      projectId: targetProject.id,
      sourceProject: rec.sourceProject ?? sourceMeta,
      projectAssignmentOrigin: nextOrigin,
    };
    changedRecords.push(nextRec);
    return nextRec;
  });

  return {
    records: updatedRecords,
    projects,
    changedRecords,
    projectsChanged,
  };
}
