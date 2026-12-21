export interface SearchTextSegment {
  text: string;
  isMatch: boolean;
}

export interface ArchiveSearchMatch {
  globalIndex: number;
  turnKey: string;
  role: 'user' | 'assistant' | 'system';
  start: number;
  end: number;
  matchText: string;
}

export interface SearchMatchOptions {
  caseSensitive?: boolean;
}

/**
 * Escapes all regular-expression metacharacters so user search queries
 * like `C++`, `(draft)?`, `[1]`, or `$100` match literally and safely.
 */
export function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Normalizes a search query (trims leading/trailing whitespace while preserving
 * internal spaces for multi-word phrase matching).
 */
export function normalizeSearchQuery(query: string): string {
  return (query ?? '').trim();
}

/**
 * Builds a global regex for literal substring matching.
 * Case-insensitive by default unless `options.caseSensitive` is true.
 * Returns null when the query is empty or whitespace-only.
 */
export function buildSearchRegex(
  query: string,
  options?: SearchMatchOptions
): RegExp | null {
  const cleaned = normalizeSearchQuery(query);
  if (!cleaned) return null;
  const flags = options?.caseSensitive ? 'g' : 'gi';
  return new RegExp(escapeRegExp(cleaned), flags);
}

/**
 * Splits text into alternating plain and matching segments for safe React rendering
 * (zero dangerouslySetInnerHTML).
 */
export function splitTextBySearchQuery(
  text: string,
  query: string,
  options?: SearchMatchOptions
): SearchTextSegment[] {
  if (!text) return [];
  const regex = buildSearchRegex(query, options);
  if (!regex) return [{ text, isMatch: false }];

  const segments: SearchTextSegment[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(text)) !== null) {
    if (match[0].length === 0) {
      regex.lastIndex += 1;
      continue;
    }
    if (match.index > lastIndex) {
      segments.push({ text: text.slice(lastIndex, match.index), isMatch: false });
    }
    segments.push({ text: match[0], isMatch: true });
    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < text.length) {
    segments.push({ text: text.slice(lastIndex), isMatch: false });
  }

  return segments.length > 0 ? segments : [{ text, isMatch: false }];
}

/**
 * Counts literal occurrences of `query` inside `text`.
 * Case-insensitive by default unless `options.caseSensitive` is true.
 */
export function countSearchMatches(
  text: string,
  query: string,
  options?: SearchMatchOptions
): number {
  if (!text) return 0;
  const regex = buildSearchRegex(query, options);
  if (!regex) return 0;
  let count = 0;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    if (match[0].length === 0) {
      regex.lastIndex += 1;
      continue;
    }
    count += 1;
  }
  return count;
}

/**
 * Returns every match across an ordered list of conversation turns (user, assistant, system).
 */
export function findArchiveSearchMatches(
  turns: Array<{
    key: string;
    role: 'user' | 'assistant' | 'system';
    content: string;
  }>,
  query: string,
  options?: SearchMatchOptions
): ArchiveSearchMatch[] {
  const regexTemplate = buildSearchRegex(query, options);
  if (!regexTemplate) return [];

  const matches: ArchiveSearchMatch[] = [];
  for (const turn of turns) {
    const content = turn.content ?? '';
    if (!content) continue;
    const regex = new RegExp(regexTemplate.source, regexTemplate.flags);
    let match: RegExpExecArray | null;
    while ((match = regex.exec(content)) !== null) {
      if (match[0].length === 0) {
        regex.lastIndex += 1;
        continue;
      }
      matches.push({
        globalIndex: matches.length,
        turnKey: turn.key,
        role: turn.role,
        start: match.index,
        end: match.index + match[0].length,
        matchText: match[0],
      });
    }
  }
  return matches;
}

/**
 * Computes wrapped next/previous active match index safely.
 */
export function stepSearchMatchIndex(
  currentIndex: number,
  totalMatches: number,
  direction: 'next' | 'prev'
): number {
  if (totalMatches <= 0) return -1;
  if (currentIndex < 0 || currentIndex >= totalMatches) {
    return direction === 'next' ? 0 : totalMatches - 1;
  }
  return direction === 'next'
    ? (currentIndex + 1) % totalMatches
    : (currentIndex - 1 + totalMatches) % totalMatches;
}
