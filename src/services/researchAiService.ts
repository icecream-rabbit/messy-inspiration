import {
  AiConnectionProfile,
  AiFeatureRouting,
  AppLanguage,
  ResearchAiEvaluation,
  ResearchCopyrightAssessment,
  ResearchCopyrightAssessmentLabel,
  ResearchEvidenceStrength,
  ResearchRecord,
} from '../types/models';
import { assertAiModeAllowed } from './workspaceMode';
import { executeChatCompletionRequest } from './localModelClient';

export const WEB_SEARCH_CAPABILITY_STATUS = {
  available: false,
  reason:
    'No external web search provider is configured. Local Ollama/LM Studio models cannot browse the live internet; import URLs or source documents manually for AI analysis.',
} as const;

const VALID_EVIDENCE: ReadonlySet<ResearchEvidenceStrength> = new Set([
  'strong_supporting',
  'well_supported',
  'tentative',
  'unverified',
  'conflicting',
  'insufficient_information',
]);

const VALID_COPYRIGHT_LABEL: ReadonlySet<ResearchCopyrightAssessmentLabel> = new Set([
  'license_identified',
  'public_domain_needs_verification',
  'permission_or_attribution_required',
  'potential_restrictions',
  'license_unknown',
]);

function resolveResearchProfile(
  routing: AiFeatureRouting[],
  profiles: AiConnectionProfile[]
): AiConnectionProfile | null {
  const preferredSlots = ['archive_context_reading', 'buddy_chat', 'creative_summary'];
  for (const slot of preferredSlots) {
    const route = routing.find((r) => r.slot === slot);
    if (!route?.assignedProfileId) continue;
    const prof = profiles.find((p) => p.id === route.assignedProfileId);
    if (
      prof &&
      prof.status !== 'disabled' &&
      prof.status !== 'prototype_unconnected' &&
      prof.endpointUrl.trim() &&
      prof.modelIdentifier.trim()
    ) {
      return prof;
    }
  }
  return (
    profiles.find(
      (p) =>
        p.status !== 'disabled' &&
        p.status !== 'prototype_unconnected' &&
        p.endpointUrl.trim() &&
        p.modelIdentifier.trim()
    ) ?? null
  );
}

function tryExtractJsonObject(raw: string): Record<string, unknown> | null {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try {
    const parsed: unknown = JSON.parse(candidate.slice(start, end + 1));
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

function normalizeStringArray(val: unknown): string[] | undefined {
  if (!Array.isArray(val)) return undefined;
  const out = val.map((x) => String(x).trim()).filter(Boolean);
  return out.length > 0 ? out : undefined;
}

/**
 * Generates an AI-assisted source reliability evaluation WITHOUT mutating
 * user-provided fields or automatically promoting verificationStatus to verified.
 * Physically blocked in Anti-AI Mode.
 */
export async function evaluateResearchRecordReliability(params: {
  record: ResearchRecord;
  researchQuestion?: string;
  routing: AiFeatureRouting[];
  profiles: AiConnectionProfile[];
  language?: AppLanguage;
  signal?: AbortSignal;
}): Promise<
  | { ok: true; evaluation: ResearchAiEvaluation }
  | { ok: false; error: string }
> {
  assertAiModeAllowed();
  const profile = resolveResearchProfile(params.routing, params.profiles);
  if (!profile) {
    return {
      ok: false,
      error:
        'No configured AI connection/model is available. Configure a local or remote model in Settings → AI Connections first.',
    };
  }

  const r = params.record;
  const langLabel =
    params.language === 'zh-TW'
      ? 'Traditional Chinese'
      : params.language === 'zh-CN'
        ? 'Simplified Chinese'
        : params.language === 'ja'
          ? 'Japanese'
          : params.language === 'ko'
            ? 'Korean'
            : 'English';

  const systemPrompt = [
    'You are a careful research assistant assessing a user-provided source record.',
    'You do NOT have live internet access. Evaluate ONLY the text and metadata supplied below.',
    'Never invent citations, URLs, publication details, or claim you browsed the web.',
    'Strictly separate: (1) verifiedFacts explicitly stated in the supplied text, (2) aiInterpretations, and (3) unknowns requiring user verification.',
    'Always be cautious. Never guarantee accuracy. Return ONLY valid JSON with keys:',
    '{"reliabilityLabel":"strong_supporting|well_supported|tentative|unverified|conflicting|insufficient_information","sourceNature":"primary|secondary|tertiary|unknown","summary":"...","credibilityNotes":"...","relevanceNotes":"...","conflictsOrCaveats":"...","missingAttribution":"...","verifiedFacts":["..."],"aiInterpretations":["..."],"unknowns":["..."]}',
    `Write human-readable text values in ${langLabel}.`,
  ].join('\n');

  const userPayload = [
    params.researchQuestion?.trim()
      ? `Research Question: ${params.researchQuestion.trim()}`
      : null,
    `Title: ${r.title || '(untitled)'}`,
    `Source URL: ${r.sourceUrl || '(none)'}`,
    `Publisher / Source Name: ${r.sourceName || '(unknown)'}`,
    `Source Type: ${r.sourceType}`,
    `Author / Creator: ${r.authorOrCreator || '(unknown)'}`,
    `Publication Date: ${r.publicationDate || '(unknown)'}`,
    `Period Described: ${r.periodDescribed || '(unspecified)'}`,
    `Region / Geographic Context: ${r.regionContext || '(unspecified)'}`,
    `Subject / Category: ${r.subject || r.category || '(unspecified)'}`,
    `User Notes (separate from original source): ${r.userNotes || '(none)'}`,
    `Original Imported Content / Excerpt:\n${(r.originalContent || '(no body text imported)').slice(0, 8000)}`,
  ]
    .filter(Boolean)
    .join('\n');

  const execRes = await executeChatCompletionRequest({
    endpointUrl: profile.endpointUrl,
    apiKeySecret: profile.apiKeySecret,
    model: profile.modelIdentifier,
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPayload },
    ],
    isLocalModel: profile.category === 'local_model',
    signal: params.signal,
  });

  if (!execRes.ok) {
    return { ok: false, error: execRes.rawDetail };
  }

  const parsed = tryExtractJsonObject(execRes.content);
  const rawLabel = String(parsed?.reliabilityLabel ?? 'unverified') as ResearchEvidenceStrength;
  const label: ResearchEvidenceStrength = VALID_EVIDENCE.has(rawLabel)
    ? rawLabel
    : 'unverified';
  const rawNature = String(parsed?.sourceNature ?? 'unknown');
  const sourceNature: ResearchAiEvaluation['sourceNature'] =
    rawNature === 'primary' || rawNature === 'secondary' || rawNature === 'tertiary'
      ? rawNature
      : 'unknown';

  const evaluation: ResearchAiEvaluation = {
    reliabilityLabel: label,
    sourceNature,
    summary: String(parsed?.summary ?? execRes.content.slice(0, 600)).trim(),
    credibilityNotes: String(parsed?.credibilityNotes ?? '').trim(),
    relevanceNotes: parsed?.relevanceNotes ? String(parsed.relevanceNotes).trim() : undefined,
    conflictsOrCaveats: parsed?.conflictsOrCaveats
      ? String(parsed.conflictsOrCaveats).trim()
      : undefined,
    missingAttribution: parsed?.missingAttribution
      ? String(parsed.missingAttribution).trim()
      : undefined,
    verifiedFacts: normalizeStringArray(parsed?.verifiedFacts),
    aiInterpretations: normalizeStringArray(parsed?.aiInterpretations),
    unknowns: normalizeStringArray(parsed?.unknowns),
    modelLabel: profile.modelIdentifier,
    providerName: profile.displayName,
    evaluatedAt: Date.now(),
    questionUsed: params.researchQuestion?.trim() || undefined,
  };

  return { ok: true, evaluation };
}

/**
 * Generates a cautious, separate AI-assisted copyright & licensing assessment.
 * Never claims content is copyright-free merely because it is publicly accessible.
 * Physically blocked in Anti-AI Mode.
 */
export async function assessResearchRecordCopyright(params: {
  record: ResearchRecord;
  routing: AiFeatureRouting[];
  profiles: AiConnectionProfile[];
  language?: AppLanguage;
  signal?: AbortSignal;
}): Promise<
  | { ok: true; assessment: ResearchCopyrightAssessment }
  | { ok: false; error: string }
> {
  assertAiModeAllowed();
  const profile = resolveResearchProfile(params.routing, params.profiles);
  if (!profile) {
    return {
      ok: false,
      error:
        'No configured AI connection/model is available. Configure a local or remote model in Settings → AI Connections first.',
    };
  }

  const r = params.record;
  const langLabel =
    params.language === 'zh-TW'
      ? 'Traditional Chinese'
      : params.language === 'zh-CN'
        ? 'Simplified Chinese'
        : params.language === 'ja'
          ? 'Japanese'
          : params.language === 'ko'
            ? 'Korean'
            : 'English';

  const systemPrompt = [
    'You are performing a cautious, informational copyright & licensing metadata review (NOT legal advice).',
    'You do NOT have live web access. Never claim an image or document is copyright-free merely because it is publicly accessible online.',
    'If no explicit license statement appears in the provided data, choose "license_unknown".',
    'If a public domain claim appears without verified supporting evidence, choose "public_domain_needs_verification".',
    'Return ONLY valid JSON with keys:',
    '{"label":"license_identified|public_domain_needs_verification|permission_or_attribution_required|potential_restrictions|license_unknown","summary":"...","explicitLicenseStatement":"...","attributionNotes":"...","restrictionWarnings":"..."}',
    `Write text values in ${langLabel}.`,
  ].join('\n');

  const userPayload = [
    `Title: ${r.title || '(untitled)'}`,
    `Source URL: ${r.sourceUrl || '(none)'}`,
    `Publisher / Source Name: ${r.sourceName || '(unknown)'}`,
    `Author / Creator: ${r.authorOrCreator || '(unknown)'}`,
    `Publication Date: ${r.publicationDate || '(unknown)'}`,
    `User Recorded Copyright Status: ${r.copyrightStatus}`,
    `User Recorded Usage Permission: ${r.usagePermission}`,
    `License Details: ${r.licenseDetails || '(none provided)'}`,
    `Attribution Text: ${r.attributionText || '(none provided)'}`,
    `Original Imported Content Excerpt:\n${(r.originalContent || '(none)').slice(0, 4000)}`,
  ].join('\n');

  const execRes = await executeChatCompletionRequest({
    endpointUrl: profile.endpointUrl,
    apiKeySecret: profile.apiKeySecret,
    model: profile.modelIdentifier,
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPayload },
    ],
    isLocalModel: profile.category === 'local_model',
    signal: params.signal,
  });

  if (!execRes.ok) {
    return { ok: false, error: execRes.rawDetail };
  }

  const parsed = tryExtractJsonObject(execRes.content);
  const rawLabel = String(parsed?.label ?? 'license_unknown') as ResearchCopyrightAssessmentLabel;
  const label: ResearchCopyrightAssessmentLabel = VALID_COPYRIGHT_LABEL.has(rawLabel)
    ? rawLabel
    : 'license_unknown';

  const assessment: ResearchCopyrightAssessment = {
    label,
    summary: String(parsed?.summary ?? execRes.content.slice(0, 500)).trim(),
    explicitLicenseStatement: parsed?.explicitLicenseStatement
      ? String(parsed.explicitLicenseStatement).trim()
      : undefined,
    attributionNotes: parsed?.attributionNotes
      ? String(parsed.attributionNotes).trim()
      : undefined,
    restrictionWarnings: parsed?.restrictionWarnings
      ? String(parsed.restrictionWarnings).trim()
      : undefined,
    modelLabel: profile.modelIdentifier,
    evaluatedAt: Date.now(),
  };

  return { ok: true, assessment };
}
