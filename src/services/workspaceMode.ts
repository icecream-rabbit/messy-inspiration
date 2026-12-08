import { WorkspaceMode } from '../types/models';

export const WORKSPACE_MODE_STORAGE_KEY = 'messy_inspiration_workspace_mode';

export interface WorkspaceModeEnvLike {
  VITE_DEFAULT_WORKSPACE_MODE?: string;
  DEV?: boolean;
  PROD?: boolean;
}

/**
 * Determines the deployment default workspace mode when no explicit user choice exists:
 * 1. Explicit `VITE_DEFAULT_WORKSPACE_MODE` build/env config ('ai' | 'anti_ai')
 * 2. Vite development / Google AI Studio testing (`DEV === true`) -> 'ai'
 * 3. Production build (`PROD === true`) -> 'anti_ai'
 */
export function getDeploymentDefaultWorkspaceMode(
  envOverride?: WorkspaceModeEnvLike
): WorkspaceMode {
  const env: WorkspaceModeEnvLike =
    envOverride ??
    ((import.meta as unknown as { env?: WorkspaceModeEnvLike }).env ?? {
      DEV: true,
      PROD: false,
    });

  const explicit = env.VITE_DEFAULT_WORKSPACE_MODE?.trim();
  if (explicit === 'ai' || explicit === 'anti_ai') {
    return explicit;
  }

  if (env.DEV === true) {
    return 'ai';
  }
  if (env.PROD === true) {
    return 'anti_ai';
  }

  return 'ai';
}

export function parseStoredWorkspaceMode(raw: unknown): WorkspaceMode | null {
  return raw === 'ai' || raw === 'anti_ai' ? raw : null;
}

export function readCachedWorkspaceMode(): WorkspaceMode | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    return parseStoredWorkspaceMode(localStorage.getItem(WORKSPACE_MODE_STORAGE_KEY));
  } catch {
    return null;
  }
}

export function writeCachedWorkspaceMode(mode: WorkspaceMode): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(WORKSPACE_MODE_STORAGE_KEY, mode);
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

/**
 * Resolves the active workspace mode on startup.
 * User-saved preference (IndexedDB or localStorage) ALWAYS overrides deployment default.
 * Returns both the resolved mode and whether an explicit user preference was already saved.
 */
export function resolveInitialWorkspaceMode(params?: {
  dbSavedMode?: WorkspaceMode | null;
  cachedSavedMode?: WorkspaceMode | null;
  envOverride?: WorkspaceModeEnvLike;
}): {
  mode: WorkspaceMode;
  hasExplicitUserPreference: boolean;
} {
  const fromDb = parseStoredWorkspaceMode(params?.dbSavedMode);
  if (fromDb) {
    return { mode: fromDb, hasExplicitUserPreference: true };
  }

  const fromCache =
    params?.cachedSavedMode !== undefined
      ? parseStoredWorkspaceMode(params.cachedSavedMode)
      : readCachedWorkspaceMode();
  if (fromCache) {
    return { mode: fromCache, hasExplicitUserPreference: true };
  }

  return {
    mode: getDeploymentDefaultWorkspaceMode(params?.envOverride),
    hasExplicitUserPreference: false,
  };
}

// ---------------------------------------------------------------------------
// Central Runtime Guard — physically blocks AI requests when Anti-AI Mode is active
// ---------------------------------------------------------------------------

let runtimeWorkspaceMode: WorkspaceMode = resolveInitialWorkspaceMode().mode;

export function setRuntimeWorkspaceMode(mode: WorkspaceMode): void {
  runtimeWorkspaceMode = mode;
}

export function getRuntimeWorkspaceMode(): WorkspaceMode {
  return runtimeWorkspaceMode;
}

export function isAiModeRuntimeAllowed(): boolean {
  return runtimeWorkspaceMode === 'ai';
}

export class AiModeBlockedError extends Error {
  constructor(
    message = 'AI functionality is disabled while Anti-AI Mode is active.'
  ) {
    super(message);
    this.name = 'AiModeBlockedError';
  }
}

export function assertAiModeAllowed(): void {
  if (runtimeWorkspaceMode !== 'ai') {
    throw new AiModeBlockedError();
  }
}
